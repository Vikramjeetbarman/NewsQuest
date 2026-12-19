import { config } from '../config.js';
import { analyzeArticle, corpusAdd, corpusReset } from '../nlp/analyze.js';
import { detectLang } from '../nlp/text.js';
import { generateFor, saveQuestions } from '../quiz/engine.js';
import { HttpError } from '../util.js';
import { aiEnabled, aiEnhance } from './ai.js';
import { SOURCES } from './feeds.js';
import { feedState, fetchAllFeeds, fetchFullText } from './fetcher.js';
import { broadcast } from './live.js';
import {
  filterFreshItems,
  findInDateBundles,
  getArticle,
  getArticles,
  getLiveCounts,
  getQuestionsForArticle,
  pruneArticles,
  putArticles,
  removeEngineQuestionsForArticle,
  updateArticle,
  updateDateBundleArticle,
} from './newsStore.js';

export const scheduler = { running: false, lastRun: null, nextRun: null, lastAdded: 0, lastError: null, cycles: 0 };

const corpusText = (a) => `${a.title} ${a.description} ${a.content || ''}`;

export function rebuildCorpus() {
  corpusReset();
  for (const a of getArticles().slice(0, 300)) corpusAdd(corpusText(a), a.id);
}

export function ingest(items, { isDemo = false } = {}) {
  if (!items.length) return [];
  const fresh = filterFreshItems(items, isDemo);
  if (!fresh.length) return [];
  fresh.forEach((it) => corpusAdd(corpusText(it), it.id));
  const now = Date.now();
  const records = fresh.map((it) => {
    const an = analyzeArticle(it);
    return {
      id: it.id,
      source: it.source,
      section: it.section,
      feedId: it.feedId || null,
      title: it.title,
      titleKey: it.titleKey,
      link: it.link,
      description: it.description,
      content: it.content || '',
      image: it.image || null,
      author: it.author || null,
      lang: it.lang || detectLang(`${it.title} ${it.description}`),
      publishedAt: it.publishedAt,
      fetchedAt: now,
      summary: an.summary,
      keywords: an.keywords,
      entities: an.entities,
      isDemo: Boolean(isDemo),
      deep: false,
      ai: false,
    };
  });
  putArticles(records);
  generateFor(
    records.map((r) => r.id),
    { isDemo },
  );
  return fresh;
}

export const liveCount = () => getLiveCounts().articles;

export function publicStatus() {
  const feeds = { ok: 0, blocked: 0, error: 0, offline: 0, pending: 0 };
  for (const f of feedState.values()) feeds[f.status] = (feeds[f.status] || 0) + 1;
  const live = liveCount();
  return {
    running: scheduler.running,
    lastRun: scheduler.lastRun,
    nextRun: scheduler.nextRun,
    lastAdded: scheduler.lastAdded,
    lastError: scheduler.lastError,
    intervalMinutes: config.fetchIntervalMinutes,
    liveCount: live,
    mode: live > 0 ? 'live' : 'empty',
    feeds,
  };
}

const VALID_SOURCES = new Set(Object.keys(SOURCES));

function prune() {
  const cutoff = Date.now() - config.maxArticleAgeDays * 86_400_000;
  return pruneArticles((a) => !a.isDemo && (a.publishedAt < cutoff || !VALID_SOURCES.has(a.source))).length;
}

export async function runCycle() {
  if (scheduler.running) return { skipped: true };
  scheduler.running = true;
  broadcast('status', publicStatus());
  let added = [];
  try {
    const items = await fetchAllFeeds();
    added = ingest(items, { isDemo: false });
    prune();
    scheduler.lastError = null;
  } catch (err) {
    scheduler.lastError = String(err.message || err);
    console.error('[scheduler]', err);
  } finally {
    scheduler.running = false;
    scheduler.lastRun = Date.now();
    scheduler.lastAdded = added.length;
    scheduler.cycles++;
  }
  if (added.length) {
    broadcast('news', {
      added: added.length,
      headlines: added.slice(0, 3).map((a) => ({ id: a.id, title: a.title, section: a.section })),
    });
    if (config.fullTextMode === 'background') {
      deepenInBackground(added.filter((a) => a.source === 'pib').slice(0, 15).map((a) => a.id));
    }
    if (config.ai.autoEnhance && aiEnabled()) {
      (async () => {
        for (const a of added.slice(0, 3)) {
          await enhanceWithAI(a.id).catch(() => ({}));
          await new Promise((r) => setTimeout(r, 800));
        }
      })();
    }
  }
  broadcast('status', publicStatus());
  return { added: added.length };
}

export function startScheduler() {
  rebuildCorpus();
  const loop = async () => {
    await runCycle();
    scheduler.nextRun = Date.now() + config.fetchIntervalMinutes * 60_000;
    setTimeout(loop, config.fetchIntervalMinutes * 60_000).unref();
  };
  loop();
}

const inflight = new Map();

export function deepenArticle(id) {
  if (inflight.has(id)) return inflight.get(id);
  const p = (async () => {
    const a = getArticle(id);
    if (!a) throw new HttpError(404, 'Article not found');
    if (a.source !== 'pib') throw new HttpError(400, 'Full story opens in your device browser for this source');
    if (a.deep) return a;
    if (config.fullTextMode === 'off') throw new HttpError(400, 'Full-text reading is disabled on this server');
    const text = await fetchFullText(a.link);
    const enriched = { ...a, content: text };
    corpusAdd(corpusText(enriched), enriched.id);
    const an = analyzeArticle(enriched);
    const updated = updateArticle(id, {
      content: text,
      summary: an.summary,
      keywords: an.keywords,
      entities: an.entities,
      deep: true,
    });
    removeEngineQuestionsForArticle(id);
    generateFor([id], { isDemo: false });
    return updated;
  })().finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

async function deepenInBackground(ids) {
  for (const id of ids) {
    try {
      await deepenArticle(id);
    } catch {}
  }
}

const inflightAi = new Map();

export async function enhanceWithAI(id) {
  if (inflightAi.has(id)) {
    return inflightAi.get(id);
  }
  const job = (async () => {
    const liveArt = getArticle(id);
    const dateMatch = !liveArt ? findInDateBundles(id) : null;
    const a = liveArt || dateMatch?.article;
    if (!a) throw new HttpError(404, 'Article not found');
    if (!aiEnabled()) throw new HttpError(400, 'AI enhancement is not configured on this server');

    const currentQs = liveArt ? getQuestionsForArticle(id) : dateMatch.questions;
    if (a.ai && currentQs.some((q) => q.origin === 'ai')) {
      return { added: 0, article: a, questions: currentQs, cached: true };
    }

    const peers = liveArt ? getArticles({ isDemo: false }) : dateMatch.bundle.articles;
    const out = await aiEnhance(a, peers);
    const patch = {};
    if (out.deepenedText) {
      patch.content = out.deepenedText;
      patch.deep = true;
    }
    if (out.tldr) {
      patch.summary = {
        ...a.summary,
        tldr: out.tldr,
        points: out.points.length ? out.points : a.summary.points,
        ai: true,
      };
      patch.ai = true;
    }

    if (liveArt) {
      const current = Object.keys(patch).length ? updateArticle(id, patch) || a : a;
      const added = saveQuestions(out.questions, 'ai');
      return { added, article: current, questions: getQuestionsForArticle(current.id) };
    }

    const updated = updateDateBundleArticle(id, patch, out.questions);
    return {
      added: updated?.added || 0,
      article: updated?.article || a,
      questions: updated?.questions || currentQs,
    };
  })();

  inflightAi.set(id, job);
  try {
    return await job;
  } finally {
    inflightAi.delete(id);
  }
}
