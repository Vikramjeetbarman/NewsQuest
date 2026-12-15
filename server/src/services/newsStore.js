import { config } from '../config.js';
import { corpusRemove } from '../nlp/analyze.js';

const articlesById = new Map();
const titleKeysByScope = { 0: new Set(), 1: new Set() };
const questionsById = new Map();
const questionsByArticle = new Map();

let storeVersion = 1;
const touch = () => {
  storeVersion++;
};

export const getStoreVersion = () => storeVersion;

function removeArticleInternal(id) {
  const art = articlesById.get(id);
  if (!art) return false;
  articlesById.delete(id);
  titleKeysByScope[art.isDemo ? 1 : 0].delete(art.titleKey);
  const qMap = questionsByArticle.get(id);
  if (qMap) {
    for (const qid of qMap.keys()) questionsById.delete(qid);
    questionsByArticle.delete(id);
  }
  corpusRemove(id);
  return true;
}

function enforceLiveCap() {
  const live = [];
  for (const a of articlesById.values()) {
    if (!a.isDemo) live.push(a);
  }
  if (live.length <= config.maxLiveArticles) return 0;
  live.sort((a, b) => a.publishedAt - b.publishedAt);
  const excess = live.length - config.maxLiveArticles;
  let removed = 0;
  for (let i = 0; i < excess; i++) {
    if (removeArticleInternal(live[i].id)) removed++;
  }
  return removed;
}

export function getArticle(id) {
  return articlesById.get(id) || null;
}

export function getArticles({ isDemo = null } = {}) {
  const out = [];
  for (const a of articlesById.values()) {
    if (isDemo === null || Boolean(a.isDemo) === Boolean(isDemo)) out.push(a);
  }
  out.sort((a, b) => b.publishedAt - a.publishedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return out;
}

export function filterFreshItems(items, isDemo) {
  const scope = isDemo ? 1 : 0;
  const knownTitles = titleKeysByScope[scope];
  return items.filter((it) => !articlesById.has(it.id) && !knownTitles.has(it.titleKey));
}

export function putArticles(items) {
  if (!items.length) return 0;
  let added = 0;
  for (const a of items) {
    if (articlesById.has(a.id)) continue;
    articlesById.set(a.id, a);
    titleKeysByScope[a.isDemo ? 1 : 0].add(a.titleKey);
    added++;
  }
  enforceLiveCap();
  if (added) touch();
  return added;
}

export function updateArticle(id, patch) {
  const existing = articlesById.get(id);
  if (!existing) return null;
  const updated = { ...existing, ...patch };
  articlesById.set(id, updated);
  touch();
  return updated;
}

export function pruneArticles(predicate) {
  const removedIds = [];
  for (const a of [...articlesById.values()]) {
    if (predicate(a) && removeArticleInternal(a.id)) {
      removedIds.push(a.id);
    }
  }
  if (removedIds.length) touch();
  return removedIds;
}

export function getQuestion(id) {
  return questionsById.get(id) || null;
}

export function getQuestionsByIds(ids) {
  const out = [];
  for (const id of ids) {
    const q = questionsById.get(id);
    if (q) out.push(q);
  }
  return out;
}

export function getQuestionsForArticle(articleId) {
  const qMap = questionsByArticle.get(articleId);
  return qMap ? [...qMap.values()] : [];
}

export function getQuestionsForScope(isDemo) {
  const wantDemo = Boolean(isDemo);
  const out = [];
  for (const q of questionsById.values()) {
    const art = articlesById.get(q.articleId);
    if (art && Boolean(art.isDemo) === wantDemo) out.push(q);
  }
  return out;
}

export function putQuestions(qs, origin = 'engine') {
  if (!qs.length) return 0;
  let added = 0;
  for (const raw of qs) {
    if (!raw?.id || questionsById.has(raw.id)) continue;
    if (!articlesById.has(raw.articleId)) continue;
    const q = { ...raw, origin: raw.origin || origin };
    questionsById.set(q.id, q);
    let qMap = questionsByArticle.get(q.articleId);
    if (!qMap) {
      qMap = new Map();
      questionsByArticle.set(q.articleId, qMap);
    }
    qMap.set(q.id, q);
    added++;
  }
  if (added) touch();
  return added;
}

export function removeEngineQuestionsForArticle(articleId) {
  const qMap = questionsByArticle.get(articleId);
  if (!qMap) return 0;
  let removed = 0;
  for (const [qid, q] of [...qMap.entries()]) {
    if (q.origin === 'engine' && q.type !== 'match') {
      qMap.delete(qid);
      questionsById.delete(qid);
      removed++;
    }
  }
  if (removed) touch();
  return removed;
}

export function getLiveCounts() {
  let articles = 0;
  let questions = 0;
  for (const a of articlesById.values()) {
    if (!a.isDemo) {
      articles++;
      questions += questionsByArticle.get(a.id)?.size || 0;
    }
  }
  return { articles, questions };
}

const MAX_DATE_BUNDLES = 12;
const dateBundles = new Map();

export function getDateBundle(day) {
  const b = dateBundles.get(day);
  if (!b) return null;
  dateBundles.delete(day);
  dateBundles.set(day, b);
  return b;
}

export function setDateBundle(day, bundle) {
  dateBundles.delete(day);
  dateBundles.set(day, bundle);
  while (dateBundles.size > MAX_DATE_BUNDLES) {
    const oldest = dateBundles.keys().next().value;
    dateBundles.delete(oldest);
  }
  return bundle;
}

export function findInDateBundles(articleId) {
  for (const b of dateBundles.values()) {
    const article = b.articles.find((a) => a.id === articleId);
    if (article) {
      const questions = b.questions.filter((q) => q.articleId === articleId);
      return { article, questions, bundle: b };
    }
  }
  return null;
}

export function findQuestionInDateBundles(questionId) {
  for (const b of dateBundles.values()) {
    const q = b.questions.find((x) => x.id === questionId);
    if (q) return q;
  }
  return null;
}

export function updateDateBundleArticle(articleId, patch, extraQuestions = []) {
  for (const b of dateBundles.values()) {
    const idx = b.articles.findIndex((a) => a.id === articleId);
    if (idx === -1) continue;
    const updated = { ...b.articles[idx], ...patch };
    b.articles[idx] = updated;
    if (extraQuestions.length) {
      const seen = new Set(b.questions.map((q) => q.id));
      let added = 0;
      for (const q of extraQuestions) {
        if (q?.id && !seen.has(q.id)) {
          b.questions.push({ ...q, origin: q.origin || 'ai' });
          seen.add(q.id);
          added++;
        }
      }
      return { article: updated, added, questions: b.questions.filter((q) => q.articleId === articleId) };
    }
    return { article: updated, added: 0, questions: b.questions.filter((q) => q.articleId === articleId) };
  }
  return null;
}
