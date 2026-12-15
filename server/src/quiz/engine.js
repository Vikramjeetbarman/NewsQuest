import { analyzeArticle } from '../nlp/analyze.js';
import { HONORIFICS, ROLE_POOL } from '../nlp/gazetteer.js';
import { normKey } from '../nlp/text.js';
import { getArticle, getArticles, putQuestions } from '../services/newsStore.js';
import { generateArticleQuestions, generateMatchQuestion } from './generators.js';

export { QUESTION_TYPES, DIFFICULTIES } from './generators.js';

export function publicQuestion(q) {
  const { context, statements, pairs, ask } = q.extra || {};
  return {
    id: q.id,
    section: q.section,
    type: q.type,
    difficulty: q.difficulty,
    prompt: q.prompt,
    options: q.options,
    context: context || null,
    statements: statements || null,
    pairs: pairs || null,
    ask: ask || null,
    origin: q.origin || 'engine',
  };
}

export function revealQuestion(q) {
  return { ...publicQuestion(q), answer: q.answer, explanation: q.explanation, source: q.extra?.source || null, articleId: q.articleId };
}

export function buildPools(articles) {
  const global = new Map();
  const bySection = new Map();
  const byArticle = new Map();
  const keywordsBySection = new Map();
  const roles = new Set(ROLE_POOL);
  const add = (map, type, name) => {
    if (!map.has(type)) map.set(type, new Set());
    map.get(type).add(name);
  };
  for (const a of articles) {
    if (!bySection.has(a.section)) bySection.set(a.section, new Map());
    const sec = bySection.get(a.section);
    const keys = new Set();
    for (const e of a.entities || []) {
      if (e.type === 'MISC') continue;
      add(global, e.type, e.text);
      add(sec, e.type, e.text);
      keys.add(normKey(e.text));
      if (e.canonical) keys.add(normKey(e.canonical));
      if (e.role && !HONORIFICS.has(e.role)) roles.add(e.role);
    }
    byArticle.set(a.id, keys);
    if (!keywordsBySection.has(a.section)) keywordsBySection.set(a.section, []);
    keywordsBySection.get(a.section).push(...(a.keywords || []).slice(0, 5).map((k) => k.text));
  }
  const freeze = (m) => new Map([...m].map(([k, v]) => [k, [...v]]));
  return {
    global: freeze(global),
    bySection: new Map([...bySection].map(([k, v]) => [k, freeze(v)])),
    byArticle,
    keywordsBySection,
    roles: [...roles],
  };
}

export function saveQuestions(qs, origin = 'engine') {
  return putQuestions(qs, origin);
}

export function invalidateEngineCache() {}

export function generateFor(articleIds, { isDemo = null } = {}) {
  const targets = articleIds
    .map((id) => getArticle(id))
    .filter((a) => a && (isDemo === null || Boolean(a.isDemo) === Boolean(isDemo)));
  if (!targets.length) return 0;

  const articles = getArticles({ isDemo }).slice(0, 120);
  const pools = buildPools(articles);
  const qs = [];
  for (const a of targets) qs.push(...generateArticleQuestions(a, pools));

  const touched = new Set(targets.map((a) => a.section));
  for (const section of touched) {
    const secArticles = articles
      .filter((a) => a.section === section)
      .sort((x, y) => y.publishedAt - x.publishedAt)
      .slice(0, 24);
    for (let i = 0; i < 3; i++) {
      const m = generateMatchQuestion(section, secArticles, `${secArticles[0]?.id || ''}:${i}`);
      if (m) qs.push(m);
    }
  }
  return saveQuestions(qs, 'engine');
}

export function buildDateBundle(rawItems) {
  if (!rawItems?.length) return { articles: [], questions: [] };
  const now = Date.now();
  const articles = rawItems.map((it) => {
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
      isDemo: false,
      deep: false,
      ai: false,
    };
  });

  const pools = buildPools([...articles, ...getArticles().slice(0, 60)]);
  const qMap = new Map();
  const addQ = (q) => {
    if (q && q.answer >= 0 && !qMap.has(q.id)) qMap.set(q.id, { ...q, origin: q.origin || 'engine' });
  };

  for (const a of articles) {
    for (const q of generateArticleQuestions(a, pools)) addQ(q);
  }

  const touched = new Set(articles.map((a) => a.section));
  for (const section of touched) {
    const secArticles = articles
      .filter((a) => a.section === section)
      .sort((x, y) => y.publishedAt - x.publishedAt)
      .slice(0, 24);
    for (let i = 0; i < 3; i++) {
      addQ(generateMatchQuestion(section, secArticles, `date:${secArticles[0]?.id || ''}:${i}`));
    }
  }

  return { articles, questions: [...qMap.values()] };
}
