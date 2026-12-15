import { config } from '../config.js';
import { DEMO_ARTICLES } from '../data/demo.js';
import { analyzeArticle, corpusAdd, corpusReset } from '../nlp/analyze.js';
import { normKey } from '../nlp/text.js';
import { generateFor, saveQuestions } from '../quiz/engine.js';
import { HttpError, hash, seededRandom, shuffle } from '../util.js';
import { aiEnabled, aiEnhance } from './ai.js';
import { SOURCES } from './feeds.js';
import { feedState, fetchAllFeeds, fetchFullText } from './fetcher.js';
import { broadcast } from './live.js';
import {
  filterFreshItems,
  getArticle,
  getArticles,
  getLiveCounts,
  getQuestionsForArticle,
  pruneArticles,
  putArticles,
  removeEngineQuestionsForArticle,
  updateArticle,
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

export function seedDemo() {
  const now = Date.now();
  const order = shuffle(
    DEMO_ARTICLES.map((_, i) => i),
    seededRandom('demo-order'),
  );
  const items = DEMO_ARTICLES.map((d, i) => ({
    id: hash(`demo:${d.key}`),
    source: 'archive',
    section: d.section,
    feedId: 'demo',
    title: d.title,
    titleKey: normKey(d.title).slice(0, 120),
    link: '',
    description: d.description,
    content: d.content,
    image: null,
    author: null,
    publishedAt: now - 15 * 60_000 - Math.round((order.indexOf(i) / DEMO_ARTICLES.length) * 46 * 3_600_000),
  }));
  const added = ingest(items, { isDemo: true });
  return added.length;
}

export const liveCount = () => getLiveCounts().articles;

export const demoScope = () => (getLiveCounts().questions >= 10 || !config.demoFallback ? 0 : 1);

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
    mode: demoScope() === 0 ? 'live' : config.demoFallback ? 'demo' : 'empty',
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
        for (const a of added.slice(0, 5)) await enhanceWithAI(a.id).catch(() => ({}));
      })();
    }
  }
  broadcast('status', publicStatus());
  return { added: added.length };
}

export function startScheduler() {
  if (config.demoFallback) {
    const n = seedDemo();
    if (n) console.log(`[demo] seeded ${n} archive stories in memory`);
  }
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
    if (a.isDemo) throw new HttpError(400, 'Archive stories already include their full text');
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
    const a = getArticle(id);
    if (!a) throw new HttpError(404, 'Article not found');
    if (!aiEnabled()) throw new HttpError(400, 'AI enhancement is not configured on this server');

    if (a.ai) {
      const existingAi = getQuestionsForArticle(id).some((q) => q.origin === 'ai');
      if (existingAi) return { added: 0, article: a, cached: true };
    }

    const out = await aiEnhance(a);
    let current = a;
    if (out.tldr) {
      const summary = { ...a.summary, tldr: out.tldr, points: out.points.length ? out.points : a.summary.points, ai: true };
      current = updateArticle(id, { summary, ai: true }) || a;
    }
    const added = saveQuestions(out.questions, 'ai');
    return { added, article: current };
  })();

  inflightAi.set(id, job);
  try {
    return await job;
  } finally {
    inflightAi.delete(id);
  }
}
