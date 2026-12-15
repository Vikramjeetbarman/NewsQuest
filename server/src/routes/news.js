import { Router } from 'express';
import { config } from '../config.js';
import { buildDigest } from '../nlp/analyze.js';
import { truncate } from '../nlp/text.js';
import { QUESTION_TYPES, buildDateBundle } from '../quiz/engine.js';
import { aiEnabled } from '../services/ai.js';
import { SECTIONS, SOURCES } from '../services/feeds.js';
import { feedState, fetchStoriesForDate } from '../services/fetcher.js';
import { sseHandler } from '../services/live.js';
import {
  findInDateBundles,
  getArticle,
  getArticles,
  getDateBundle,
  getQuestionsForArticle,
  getQuestionsForScope,
  getStoreVersion,
  setDateBundle,
} from '../services/newsStore.js';
import { deepenArticle, demoScope, enhanceWithAI, publicStatus, runCycle } from '../services/pipeline.js';
import { HttpError, asyncH, dayKey, rateLimit, vEnum, vInt, vStr } from '../util.js';

export const newsRouter = Router();

const SECTION_KEYS = Object.keys(SECTIONS);
const SOURCE_KEYS = Object.keys(SOURCES);
const ID = /^[a-f0-9]{16}$/;
let trendingCache = null;
const relatedCache = new Map();
let metaCache = null;
let tickerCache = null;
const digestCache = new Map();

export function invalidateNewsCaches() {
  trendingCache = null;
  metaCache = null;
  tickerCache = null;
  relatedCache.clear();
  digestCache.clear();
}

function card(a) {
  return {
    id: a.id,
    source: a.source,
    section: a.section,
    title: a.title,
    description: truncate(a.description, 320),
    image: a.image,
    link: a.link || null,
    publishedAt: a.publishedAt,
    tldr: a.summary?.tldr || '',
    readingTime: a.summary?.readingTime || 1,
    keywords: (a.keywords || []).slice(0, 4).map((k) => k.text),
    questionCount: getQuestionsForArticle(a.id).length,
    isDemo: a.isDemo,
    deep: a.deep,
    ai: a.ai,
  };
}

function sectionCounts(isDemo) {
  const articles = getArticles({ isDemo });
  const questions = getQuestionsForScope(isDemo);
  const art = new Map();
  for (const a of articles) {
    const cur = art.get(a.section) || { n: 0, latest: null };
    cur.n++;
    if (cur.latest === null || a.publishedAt > cur.latest) cur.latest = a.publishedAt;
    art.set(a.section, cur);
  }
  const qn = new Map();
  for (const q of questions) {
    qn.set(q.section, (qn.get(q.section) || 0) + 1);
  }
  return SECTION_KEYS.map((key) => ({
    key,
    ...SECTIONS[key],
    articles: art.get(key)?.n || 0,
    latest: art.get(key)?.latest || null,
    questions: qn.get(key) || 0,
  }));
}

newsRouter.get(
  '/meta',
  asyncH(async (_req, res) => {
    const scope = demoScope();
    const version = getStoreVersion();
    const now = Date.now();
    if (metaCache && metaCache.scope === scope && metaCache.version === version && now - metaCache.at < 60_000) {
      return res.json(metaCache.data);
    }
    const data = {
      sections: sectionCounts(scope === 1),
      sources: SOURCES,
      status: publicStatus(),
      questionTypes: QUESTION_TYPES,
      aiEnabled: aiEnabled(),
      fullTextMode: config.fullTextMode,
      demo: scope === 1,
      timezone: config.timezone,
    };
    metaCache = { scope, version, at: now, data };
    res.json(data);
  }),
);

newsRouter.get(
  '/bundle',
  asyncH(async (_req, res) => {
    const scope = demoScope();
    const isDemo = scope === 1;
    const version = getStoreVersion();
    const feeds = [...feedState.values()].map(({ etag: _e, lastModified: _l, ...f }) => ({
      ...f,
      sourceName: SOURCES[f.source]?.name,
    }));
    res.json({
      version,
      generatedAt: Date.now(),
      demo: isDemo,
      status: publicStatus(),
      aiEnabled: aiEnabled(),
      fullTextMode: config.fullTextMode,
      feeds,
      articles: isDemo ? [] : getArticles({ isDemo: false }),
      questions: isDemo ? [] : getQuestionsForScope(false),
    });
  }),
);

newsRouter.get(
  '/news',
  asyncH(async (req, res) => {
    const section = vEnum(req.query.section, SECTION_KEYS, null);
    const source = vEnum(req.query.source, SOURCE_KEYS, null);
    const q = vStr(req.query.q, { name: 'Search', max: 80, optional: true });
    const limit = vInt(req.query.limit, { min: 1, max: 60, def: 24 });
    const offset = vInt(req.query.offset, { min: 0, max: 5000, def: 0 });
    const isDemo = demoScope() === 1;
    const needle = q ? q.toLowerCase() : null;

    const filtered = getArticles({ isDemo }).filter((a) => {
      if (section && a.section !== section) return false;
      if (source && a.source !== source) return false;
      if (needle && !a.title.toLowerCase().includes(needle) && !a.description.toLowerCase().includes(needle)) return false;
      return true;
    });

    const page = filtered.slice(offset, offset + limit);
    res.json({ items: page.map(card), total: filtered.length });
  }),
);

const byDateLimiter = rateLimit({ windowMs: 60_000, max: 18, key: 'by-date' });
const dateInFlight = new Map();

function validateHistoricalDay(raw) {
  const day = String(raw || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new HttpError(400, 'Invalid date format (expected YYYY-MM-DD)');
  const [y, m, d] = day.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() + 1 !== m || parsed.getUTCDate() !== d) {
    throw new HttpError(400, 'Invalid calendar date');
  }
  const today = dayKey();
  if (day > today) throw new HttpError(400, 'Future dates are not available');
  const ageDays = (Date.parse(`${today}T00:00:00Z`) - parsed.getTime()) / 86_400_000;
  if (ageDays > 366) throw new HttpError(400, 'Please pick a date within the last 12 months');
  return day;
}

newsRouter.get(
  '/news/by-date',
  byDateLimiter,
  asyncH(async (req, res) => {
    const day = validateHistoricalDay(req.query.day);
    const cached = getDateBundle(day);
    if (cached && (cached.articles.length > 0 || Date.now() - cached.fetchedAt < 120_000)) {
      return res.json({ day, articles: cached.articles, questions: cached.questions, cached: true });
    }
    let pending = dateInFlight.get(day);
    if (!pending) {
      pending = (async () => {
        try {
          const rawItems = await fetchStoriesForDate(day);
          const built = buildDateBundle(rawItems);
          return setDateBundle(day, { day, ...built, fetchedAt: Date.now() });
        } finally {
          dateInFlight.delete(day);
        }
      })();
      dateInFlight.set(day, pending);
    }
    const bundle = await pending;
    res.json({ day, articles: bundle.articles, questions: bundle.questions, cached: false });
  }),
);

newsRouter.get(
  '/news/ticker',
  asyncH(async (_req, res) => {
    const scope = demoScope();
    const version = getStoreVersion();
    const now = Date.now();
    if (tickerCache && tickerCache.scope === scope && tickerCache.version === version && now - tickerCache.at < 60_000) {
      return res.json(tickerCache.data);
    }
    const rows = getArticles({ isDemo: scope === 1 }).slice(0, 15);
    const data = { items: rows.map((r) => ({ id: r.id, title: r.title, section: r.section, source: r.source, publishedAt: r.publishedAt })) };
    tickerCache = { scope, version, at: now, data };
    res.json(data);
  }),
);

newsRouter.get(
  '/news/trending',
  asyncH(async (_req, res) => {
    const scope = demoScope();
    const version = getStoreVersion();
    const key = `${scope}:${version}`;
    if (trendingCache?.key === key && Date.now() - trendingCache.createdAt < 5 * 60_000) {
      return res.json(trendingCache.data);
    }
    const rows = getArticles({ isDemo: scope === 1 }).slice(0, 150);
    const topics = new Map();
    for (const a of rows) {
      for (const e of a.entities || []) {
        if (['MISC', 'TERM'].includes(e.type) && e.text !== 'India') {
          const k = e.text.toLowerCase();
          const t = topics.get(k) || { term: e.text, type: e.type, count: 0, mentions: 0, articleIds: [] };
          if (t.articleIds[t.articleIds.length - 1] !== a.id) {
            t.count++;
            t.articleIds.push(a.id);
          }
          t.mentions += e.count;
          topics.set(k, t);
        }
      }
    }
    const list = [...topics.values()]
      .sort((x, y) => y.count - x.count || y.mentions - x.mentions)
      .slice(0, 16)
      .map((t) => ({ ...t, articleIds: t.articleIds.slice(0, 6) }));
    const hot = new Set(list.slice(0, 8).flatMap((t) => t.articleIds));
    const stories = rows.filter((a) => hot.has(a.id)).slice(0, 6);
    const data = { topics: list, stories: stories.map(card) };
    trendingCache = { key, createdAt: Date.now(), data };
    res.json(data);
  }),
);

newsRouter.get(
  '/sections/:section/digest',
  asyncH(async (req, res) => {
    const section = req.params.section === 'all' ? 'all' : vEnum(req.params.section, SECTION_KEYS, null);
    if (!section) throw new HttpError(404, 'Unknown section');
    const scope = demoScope();
    const version = getStoreVersion();
    const key = `${section}:${scope}:${version}`;
    if (!digestCache.has(key)) {
      const allInScope = getArticles({ isDemo: scope === 1 });
      const rows = section === 'all' ? allInScope.slice(0, 80) : allInScope.filter((a) => a.section === section).slice(0, 60);
      if (digestCache.size > 50) digestCache.clear();
      digestCache.set(key, { section, generatedAt: Date.now(), ...buildDigest(rows) });
    }
    res.json(digestCache.get(key));
  }),
);

function cardWithCount(a, count) {
  return {
    id: a.id,
    source: a.source,
    section: a.section,
    title: a.title,
    description: truncate(a.description, 320),
    image: a.image,
    link: a.link || null,
    publishedAt: a.publishedAt,
    tldr: a.summary?.tldr || '',
    readingTime: a.summary?.readingTime || 1,
    keywords: (a.keywords || []).slice(0, 4).map((k) => k.text),
    questionCount: count,
    isDemo: a.isDemo,
    deep: a.deep,
    ai: a.ai,
  };
}

function loadArticle(id) {
  if (!ID.test(id)) throw new HttpError(404, 'Article not found');
  const a = getArticle(id);
  if (a) return { a, fromDate: null };
  const dateMatch = findInDateBundles(id);
  if (dateMatch) return { a: dateMatch.article, fromDate: dateMatch };
  throw new HttpError(404, 'Article not found');
}

newsRouter.get(
  '/articles/:id',
  asyncH(async (req, res) => {
    const { a, fromDate } = loadArticle(req.params.id);
    const artQs = fromDate ? fromDate.questions : getQuestionsForArticle(a.id);
    const breakdownMap = new Map();
    for (const q of artQs) {
      const k = `${q.type}:${q.difficulty}`;
      const cur = breakdownMap.get(k) || { type: q.type, difficulty: q.difficulty, n: 0 };
      cur.n++;
      breakdownMap.set(k, cur);
    }
    const qs = [...breakdownMap.values()];

    const version = getStoreVersion();
    let relatedCards = [];
    const cached = !fromDate ? relatedCache.get(a.id) : null;
    if (cached && cached.version === version && Date.now() - cached.at < 10 * 60_000) {
      relatedCards = cached.cards;
    } else {
      const keyEnts = (x) => (x.entities || []).filter((e) => !['MISC', 'TERM'].includes(e.type) && e.text !== 'India');
      const ents = new Set(keyEnts(a).slice(0, 6).map((e) => e.text.toLowerCase()));
      const pool = fromDate ? fromDate.bundle.articles : getArticles({ isDemo: a.isDemo });
      const dateQCounts = fromDate
        ? fromDate.bundle.questions.reduce((m, q) => m.set(q.articleId, (m.get(q.articleId) || 0) + 1), new Map())
        : null;
      const related = pool
        .filter((o) => o.id !== a.id)
        .slice(0, 40)
        .map((o) => {
          const shared = new Set(keyEnts(o).filter((e) => ents.has(e.text.toLowerCase())).map((e) => e.text.toLowerCase())).size;
          const same = o.section === a.section;
          return { o, shared, score: shared * 2 + (same ? 1 : 0) };
        })
        .filter((x) => x.shared >= 2 || (x.shared === 1 && x.o.section === a.section))
        .sort((x, y) => y.score - x.score)
        .slice(0, 4)
        .map((x) => x.o);

      relatedCards = related.map((o) => (dateQCounts ? cardWithCount(o, dateQCounts.get(o.id) || 0) : card(o)));
      if (!fromDate) {
        if (relatedCache.size > 200) relatedCache.clear();
        relatedCache.set(a.id, { at: Date.now(), version, cards: relatedCards });
      }
    }

    const main = fromDate ? cardWithCount(a, artQs.length) : card(a);
    const isHistorical = String(a.feedId || '').startsWith('hist-');
    res.json({
      article: { ...main, content: a.content || a.description, summary: a.summary, keywords: a.keywords, entities: a.entities, author: a.author },
      questions: { total: artQs.length, breakdown: qs },
      related: relatedCards,
      read: false,
      canDeepRead: a.source === 'pib' && !a.isDemo && !a.deep && !isHistorical && config.fullTextMode !== 'off',
      canAi: aiEnabled() && !isHistorical,
    });
  }),
);

const deepLimiter = rateLimit({ windowMs: 60_000, max: 6, key: 'deep' });
newsRouter.post(
  '/articles/:id/deep',
  deepLimiter,
  asyncH(async (req, res) => {
    loadArticle(req.params.id);
    const updated = await deepenArticle(req.params.id);
    invalidateNewsCaches();
    res.json({ ok: true, article: updated, questions: getQuestionsForArticle(updated.id) });
  }),
);

const aiLimiter = rateLimit({ windowMs: 60_000, max: 4, key: 'ai' });
newsRouter.post(
  '/articles/:id/ai',
  aiLimiter,
  asyncH(async (req, res) => {
    loadArticle(req.params.id);
    const out = await enhanceWithAI(req.params.id);
    invalidateNewsCaches();
    res.json({ ok: true, added: out.added, article: out.article, questions: getQuestionsForArticle(out.article.id) });
  }),
);

newsRouter.get('/sources', (_req, res) => {
  const feeds = [...feedState.values()].map(({ etag: _e, lastModified: _l, ...f }) => ({ ...f, sourceName: SOURCES[f.source]?.name }));
  res.json({ feeds, status: publicStatus() });
});

const refreshLimiter = rateLimit({ windowMs: 60_000, max: 2, key: 'refresh' });
newsRouter.post(
  '/admin/refresh',
  refreshLimiter,
  asyncH(async (_req, res) => {
    const r = await runCycle();
    invalidateNewsCaches();
    res.json({ ...r, status: publicStatus() });
  }),
);

newsRouter.get('/stream', sseHandler);
