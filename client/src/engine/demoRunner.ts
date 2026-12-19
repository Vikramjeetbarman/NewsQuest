import { buildDigest } from './nlp/analyze.js';
import { detectLang } from './nlp/text.js';
import { DIFFICULTIES, QUESTION_TYPES } from './quiz/generators.js';
import { SECTIONS, SOURCES } from './services/feeds.js';
import type { ArticleLang, Difficulty, SectionKey, SourceKey } from '../lib/types';

export { DIFFICULTIES, QUESTION_TYPES, SECTIONS, SOURCES, buildDigest, detectLang };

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
  lang?: ArticleLang;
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
