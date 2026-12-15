import { DEMO_ARTICLES } from './data/demo.js';
import { analyzeArticle, buildDigest, corpusAdd, corpusReset } from './nlp/analyze.js';
import { normKey } from './nlp/text.js';
import { DIFFICULTIES, QUESTION_TYPES, generateArticleQuestions, generateMatchQuestion } from './quiz/generators.js';
import { SECTIONS, SOURCES } from './services/feeds.js';
import { hash, seededRandom, shuffle } from './util.js';
import type { Difficulty, SectionKey, SourceKey } from '../lib/types';

export { DIFFICULTIES, QUESTION_TYPES, SECTIONS, SOURCES, buildDigest };

export interface EngineArticle {
  id: string;
  source: SourceKey;
  section: SectionKey;
  feedId: string | null;
  title: string;
  titleKey: string;
  link: string;
  description: string;
  content: string;
  image: string | null;
  author: string | null;
  publishedAt: number;
  fetchedAt: number;
  summary: { tldr: string; points: string[]; readingTime: number; ai?: boolean };
  keywords: { text: string; score: number }[];
  entities: { text: string; type: string; count: number; inTitle?: boolean; role?: string | null; canonical?: string }[];
  isDemo: boolean;
  deep: boolean;
  ai: boolean;
}

export interface EngineQuestion {
  id: string;
  articleId: string;
  section: SectionKey;
  type: string;
  difficulty: Difficulty;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
  origin: string;
  extra: {
    context?: string | null;
    statements?: string[] | null;
    pairs?: { left: string[]; right: string[] } | null;
    ask?: string | null;
    source?: { headline: string; link: string | null; source: SourceKey } | null;
  };
}

let cachedDemo: { articles: EngineArticle[]; questions: EngineQuestion[] } | null = null;

function buildPools(articles: EngineArticle[]) {
  const global = new Map<string, Set<string>>();
  const bySection = new Map<string, Map<string, Set<string>>>();
  const byArticle = new Map<string, Set<string>>();
  const keywordsBySection = new Map<string, string[]>();
  const roles = new Set<string>(['Prime Minister', 'Minister', 'Chief Minister', 'Governor', 'Chairman', 'Secretary', 'President', 'Director']);

  const add = (map: Map<string, Set<string>>, type: string, name: string) => {
    let set = map.get(type);
    if (!set) {
      set = new Set();
      map.set(type, set);
    }
    set.add(name);
  };

  for (const a of articles) {
    let sec = bySection.get(a.section);
    if (!sec) {
      sec = new Map();
      bySection.set(a.section, sec);
    }
    const keys = new Set<string>();
    for (const e of a.entities || []) {
      if (e.type === 'MISC') continue;
      add(global, e.type, e.text);
      add(sec, e.type, e.text);
      keys.add(normKey(e.text));
      if (e.canonical) keys.add(normKey(e.canonical));
      if (e.role) roles.add(e.role);
    }
    byArticle.set(a.id, keys);
    if (!keywordsBySection.has(a.section)) keywordsBySection.set(a.section, []);
    keywordsBySection.get(a.section)!.push(...(a.keywords || []).slice(0, 5).map((k) => k.text));
  }

  const freeze = (m: Map<string, Set<string>>) => new Map([...m].map(([k, v]) => [k, [...v]]));
  return {
    global: freeze(global),
    bySection: new Map([...bySection].map(([k, v]) => [k, freeze(v)])),
    byArticle,
    keywordsBySection,
    roles: [...roles],
  };
}

export function getDemoBundle(): { articles: EngineArticle[]; questions: EngineQuestion[] } {
  if (cachedDemo) return cachedDemo;

  corpusReset();
  const now = Date.now();
  const order = shuffle(
    DEMO_ARTICLES.map((_, i) => i),
    seededRandom('demo-order'),
  );

  const rawItems = DEMO_ARTICLES.map((d, i) => ({
    id: hash(`demo:${d.key}`),
    source: 'archive' as SourceKey,
    section: d.section as SectionKey,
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

  for (const it of rawItems) {
    corpusAdd(`${it.title} ${it.description} ${it.content}`, it.id);
  }

  const articles: EngineArticle[] = rawItems.map((it) => {
    const an = analyzeArticle(it);
    return {
      ...it,
      fetchedAt: now,
      summary: an.summary,
      keywords: an.keywords,
      entities: an.entities,
      isDemo: true,
      deep: false,
      ai: false,
    };
  });

  const pools = buildPools(articles);
  const qMap = new Map<string, EngineQuestion>();
  for (const a of articles) {
    for (const q of generateArticleQuestions(a, pools) as EngineQuestion[]) {
      if (!qMap.has(q.id)) qMap.set(q.id, q);
    }
  }

  const sections = [...new Set(articles.map((a) => a.section))];
  for (const section of sections) {
    const secArticles = articles
      .filter((a) => a.section === section)
      .sort((x, y) => y.publishedAt - x.publishedAt)
      .slice(0, 24);
    for (let i = 0; i < 3; i++) {
      const m = generateMatchQuestion(section, secArticles, `${secArticles[0]?.id || ''}:${i}`) as EngineQuestion | null;
      if (m && !qMap.has(m.id)) qMap.set(m.id, m);
    }
  }

  cachedDemo = { articles, questions: [...qMap.values()] };
  return cachedDemo;
}
