import {
  DIFFICULTIES,
  QUESTION_TYPES,
  SECTIONS,
  SOURCES,
  buildDigest,
  detectLang,
  type EngineArticle,
  type EngineQuestion,
} from '../engine/demoRunner';
import { seededRandom, shuffle } from '../engine/util.js';
import {
  addAchievement,
  addAnswer,
  addRead,
  deleteAccountData,
  deleteAttempt,
  deleteStarredNewsRow,
  deleteVaultRow,
  ensureLocalDb,
  exportAccountBackup,
  findAccountByUsername,
  getAccount,
  getAchievements,
  getAnswers,
  getAttempts,
  getDaily,
  getReads,
  getSetting,
  getStarredNewsRows,
  getVaultRows,
  importAccountBackup,
  listAccounts,
  loadLiveCache,
  replaceLiveCache,
  saveAccount,
  saveAttempt,
  saveDaily,
  setSetting,
  upsertStarredNewsRow,
  upsertVaultRow,
  type AccountBackupPayload,
  type LocalAccount,
  type LocalStarredNewsRow,
  type LocalVaultRow,
} from '../storage/localDb';
import { buildStarredNewsPdfBase64, buildVaultPdfBase64 } from './briefExport';
import { exportBinaryFile, exportTextFile, hapticTap, isNativeApp } from './native';
import type {
  Achievement,
  AnswerResult,
  ArticleCard,
  ArticleLang,
  ArticleResponse,
  Catalog,
  DailyStatus,
  Difficulty,
  Digest,
  ExamPreset,
  FeedInfo,
  LanguageFilter,
  LevelInfo,
  Meta,
  ModeInfo,
  ModeKey,
  PipelineStatus,
  Powerup,
  PowerupKey,
  PowerupResult,
  Profile,
  PublicQuestion,
  QuizSummary,
  QuizView,
  RevealedQuestion,
  SectionKey,
  SourceKey,
  StarredNewsItem,
  Trending,
  User,
  UserStats,
  VaultItem,
} from './types';

export const AVATARS = ['🦉', '🦅', '🐼', '🐯', '🦚', '🐘', '🐆', '🐬', '🧠', '⚡', '🏆', '🎯', '👑', '🥇'];

const LEVEL_TITLES = [
  'Rookie Reader',
  'Headline Scout',
  'Current Affairs Cadet',
  'News Navigator',
  'Policy Pundit',
  'Editorial Expert',
  'Prelims Pro',
  'Mains Maestro',
  'Interview Ace',
  'Civil Services Sage',
  'Oracle of Affairs',
];

const xpForLevel = (L: number) => 50 * L * (L - 1);

export function levelInfo(xp: number): LevelInfo {
  let L = 1;
  while (xpForLevel(L + 1) <= xp) L++;
  const base = xpForLevel(L);
  const next = xpForLevel(L + 1);
  return {
    level: L,
    title: LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.floor((L - 1) / 2))],
    xpInLevel: xp - base,
    xpIntoLevel: xp - base,
    xpForNext: next - base,
    progress: (xp - base) / (next - base),
  };
}

const BASE_XP: Record<Difficulty, number> = { easy: 10, medium: 15, hard: 25, expert: 40 };
const MODE_MULT: Record<ModeKey, number> = { classic: 1, blitz: 1, survival: 1.2, mock: 1.35, daily: 1.5, practice: 0.5, article: 1 };
const EXAM_PRESETS: Record<ExamPreset, { label: string; pos: number; neg: number }> = {
  upsc: { label: 'UPSC (+2 / -0.66)', pos: 2, neg: 2 / 3 },
  ssc: { label: 'SSC / Banking (+1 / -0.25)', pos: 1, neg: 0.25 },
  none: { label: 'No negative marking (+1 / 0)', pos: 1, neg: 0 },
};
const POWERUPS: Record<PowerupKey, Powerup> = {
  fifty: { cost: 15, label: '50:50' },
  time: { cost: 10, label: '+15 seconds' },
  skip: { cost: 12, label: 'Skip' },
};

const MODES: Record<ModeKey, ModeInfo> = {
  classic: { label: 'Classic', perQuestionMs: 30_000, desc: 'Pick sections & difficulty. 30s per question.' },
  blitz: { label: 'Blitz', totalMs: 90_000, desc: 'Answer as many as you can in 90 seconds.' },
  survival: { label: 'Survival', perQuestionMs: 20_000, lives: 3, desc: 'Three lives. How far can you go?' },
  mock: { label: 'Exam Mock', totalMs: 0, desc: 'Timed paper with real negative marking.' },
  daily: { label: 'Daily Challenge', perQuestionMs: 25_000, count: 10, desc: '10 hand-picked questions. Once a day. 1.5x XP.' },
  practice: { label: 'Vault Practice', perQuestionMs: 0, desc: 'Revise saved questions at your own pace.' },
  article: { label: 'Article Quiz', perQuestionMs: 30_000, desc: 'Test yourself on one story.' },
};

const SECTION_BADGES: Record<string, [string, string]> = {
  national: ['Polity Pro', 'Landmark'],
  world: ['Globe Trotter', 'Globe2'],
  business: ['Market Mind', 'TrendingUp'],
  scitech: ['Rocket Scientist', 'Rocket'],
  environment: ['Green Guardian', 'Leaf'],
  health: ['Health Hero', 'HeartPulse'],
  sports: ['Sports Buff', 'Trophy'],
  education: ['Scholar', 'GraduationCap'],
  entertainment: ['Culture Vulture', 'Clapperboard'],
};

interface AchDef extends Achievement {
  test: (c: {
    u: LocalAccount;
    s: UserStats;
    level: number;
    saved: number;
    mastered: number;
    reads: number;
  }) => boolean;
}

const REWARDS = {
  bronze: { xp: 25, coins: 10 },
  silver: { xp: 60, coins: 25 },
  gold: { xp: 150, coins: 60 },
  platinum: { xp: 400, coins: 150 },
} as const;

const A = (
  id: string,
  name: string,
  desc: string,
  icon: string,
  tier: 'bronze' | 'silver' | 'gold' | 'platinum',
  test: AchDef['test'],
): AchDef => ({
  id,
  name,
  desc,
  icon,
  tier,
  reward: REWARDS[tier],
  test,
});

const ACHIEVEMENTS: AchDef[] = [
  A('first_quiz', 'First Steps', 'Complete your first quiz', 'Footprints', 'bronze', (c) => c.s.quizzes >= 1),
  A('quiz_10', 'Regular Reader', 'Complete 10 quizzes', 'BookOpen', 'silver', (c) => c.s.quizzes >= 10),
  A('quiz_50', 'Quiz Machine', 'Complete 50 quizzes', 'Cpu', 'gold', (c) => c.s.quizzes >= 50),
  A('correct_100', 'Century', 'Answer 100 questions correctly', 'Target', 'silver', (c) => c.s.correct >= 100),
  A('correct_500', 'Knowledge Bank', 'Answer 500 questions correctly', 'Landmark', 'gold', (c) => c.s.correct >= 500),
  A('correct_2000', 'Encyclopedia', 'Answer 2,000 questions correctly', 'Library', 'platinum', (c) => c.s.correct >= 2000),
  A('combo_5', 'On Fire', 'Reach a 5x combo', 'Flame', 'bronze', (c) => c.s.maxCombo >= 5),
  A('combo_10', 'Unstoppable', 'Reach a 10x combo', 'Zap', 'silver', (c) => c.s.maxCombo >= 10),
  A('combo_20', 'Legendary Run', 'Reach a 20x combo', 'Crown', 'gold', (c) => c.s.maxCombo >= 20),
  A('perfect_1', 'Flawless', 'Finish a quiz of 5+ questions with no mistakes', 'Sparkles', 'silver', (c) => c.s.perfects >= 1),
  A('perfect_10', 'Perfectionist', 'Finish 10 perfect quizzes', 'Gem', 'gold', (c) => c.s.perfects >= 10),
  A('speed_10', 'Speed Demon', 'Answer 10 questions correctly in under 3 seconds', 'Gauge', 'silver', (c) => c.s.fast >= 10),
  A('streak_3', 'Habit Forming', 'Keep a 3-day streak', 'CalendarCheck', 'bronze', (c) => c.u.bestStreak >= 3),
  A('streak_7', 'Week Warrior', 'Keep a 7-day streak', 'CalendarRange', 'silver', (c) => c.u.bestStreak >= 7),
  A('streak_30', 'Monthly Master', 'Keep a 30-day streak', 'CalendarHeart', 'platinum', (c) => c.u.bestStreak >= 30),
  A('daily_1', 'Daily Dose', 'Complete a Daily Challenge', 'Sun', 'bronze', (c) => c.s.dailies >= 1),
  A('daily_10', 'Committed', 'Complete 10 Daily Challenges', 'SunMedium', 'gold', (c) => c.s.dailies >= 10),
  A('vault_1', 'Collector', 'Save a question to your Vault', 'Bookmark', 'bronze', (c) => c.saved >= 1),
  A('vault_25', 'Archivist', 'Save 25 questions to your Vault', 'Archive', 'silver', (c) => c.saved >= 25),
  A('mastered_10', 'Revision Hero', 'Master 10 Vault questions', 'BadgeCheck', 'gold', (c) => c.mastered >= 10),
  A('read_10', 'Well Read', 'Read 10 articles', 'Newspaper', 'bronze', (c) => c.reads >= 10),
  A('read_50', 'Bookworm', 'Read 50 articles', 'BookMarked', 'silver', (c) => c.reads >= 50),
  ...Object.entries(SECTION_BADGES).map(([sec, [name, icon]]) =>
    A(
      `section_${sec}`,
      name,
      `Answer 25 ${sec === 'scitech' ? 'Science & Tech' : sec} questions correctly`,
      icon,
      'silver',
      (c) => (c.s.sectionCorrect[sec as SectionKey] || 0) >= 25,
    ),
  ),
  A('polymath', 'Polymath', 'Answer 10 questions correctly in every section', 'Brain', 'gold', (c) =>
    Object.keys(SECTION_BADGES).every((s) => (c.s.sectionCorrect[s as SectionKey] || 0) >= 10),
  ),
  A('expert_25', 'Expert Ace', 'Answer 25 expert questions correctly', 'Medal', 'gold', (c) => c.s.expertCorrect >= 25),
  A('survivor_15', 'Survivor', 'Score 15 in a single Survival run', 'Shield', 'gold', (c) => c.s.survivalBest >= 15),
  A('blitz_15', 'Lightning', 'Score 15 in a single Blitz', 'Timer', 'silver', (c) => c.s.blitzBest >= 15),
  A('night_owl', 'Night Owl', 'Finish a quiz between 11 pm and 4 am', 'Moon', 'bronze', (c) => (c.s.nightOwl || 0) >= 1),
  A('early_bird', 'Early Bird', 'Finish a quiz between 5 am and 7 am', 'Sunrise', 'bronze', (c) => (c.s.earlyBird || 0) >= 1),
  A('powerup_10', 'Strategist', 'Use 10 power-ups', 'Wand2', 'bronze', (c) => c.s.powerups >= 10),
  A('deep_5', 'Deep Diver', 'Use Deep Read on 5 articles', 'Waves', 'silver', (c) => c.s.deepReads >= 5),
  A('level_5', 'Rising Star', 'Reach level 5', 'Star', 'silver', (c) => c.level >= 5),
  A('level_10', 'Elite Aspirant', 'Reach level 10', 'Award', 'gold', (c) => c.level >= 10),
  A('level_20', 'Grandmaster', 'Reach level 20', 'Crown', 'platinum', (c) => c.level >= 20),
];

function defaultStats(): UserStats {
  return {
    quizzes: 0,
    answered: 0,
    correct: 0,
    perfects: 0,
    maxCombo: 0,
    fast: 0,
    dailies: 0,
    expertCorrect: 0,
    survivalBest: 0,
    blitzBest: 0,
    nightOwl: 0,
    earlyBird: 0,
    deepReads: 0,
    powerups: 0,
    reads: 0,
    sectionCorrect: {},
    sectionStats: {},
    typeStats: {},
    diffStats: {},
  };
}

function getStats(u: LocalAccount): UserStats {
  return { ...defaultStats(), ...u.stats };
}

const TIMEZONE = 'Asia/Kolkata';
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TIMEZONE, hour: '2-digit', hourCycle: 'h23' });
const dayKey = (ts = Date.now()) => dayFmt.format(ts);
const hourOf = (ts = Date.now()) => Number(hourFmt.format(ts));
const prevDayKey = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

function effectiveStreak(u: LocalAccount): number {
  const today = dayKey();
  return u.lastActiveDay === today || u.lastActiveDay === prevDayKey(today) ? u.streak : 0;
}

function toPublicUser(u: LocalAccount): User {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    avatar: u.avatar,
    xp: u.xp,
    coins: u.coins,
    streak: effectiveStreak(u),
    bestStreak: u.bestStreak,
    lastActiveDay: u.lastActiveDay,
    activeToday: u.lastActiveDay === dayKey(),
    createdAt: u.createdAt,
    level: levelInfo(u.xp),
    stats: getStats(u),
  };
}

function genId(bytes = 9) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return btoa(String.fromCharCode(...arr)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hashPin(pin: string, salt?: string): Promise<string> {
  const s = salt || genId(8);
  const data = new TextEncoder().encode(`${s}:${pin}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${s}$${hex}`;
}

async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [salt] = stored.split('$');
  if (!salt) return false;
  return (await hashPin(pin, salt)) === stored;
}

// ---------- In-memory runtime cache backed strictly by real cached/live news (zero demo fallback) ----------
let liveArticles: EngineArticle[] = [];
let liveQuestions: EngineQuestion[] = [];
const MAX_DATE_ARCHIVE_CACHE = 10;
const dateArchiveCache = new Map<string, { articles: EngineArticle[]; questions: EngineQuestion[]; fetchedAt: number }>();
const dateArchiveInFlight = new Map<string, Promise<{ day: string; count: number; error?: string }>>();
let serverStatus: PipelineStatus = {
  running: false,
  lastRun: null,
  nextRun: null,
  lastAdded: 0,
  lastError: null,
  intervalMinutes: 15,
  liveCount: 0,
  mode: 'empty',
  feeds: { ok: 0, blocked: 0, error: 0, offline: 1, pending: 0 },
};
let serverFeeds: FeedInfo[] = [
  {
    id: 'pib-releases',
    source: 'pib',
    sourceName: SOURCES.pib.name,
    section: 'auto',
    url: 'https://pib.gov.in',
    status: 'pending',
    message: 'Press Information Bureau (official public portal)',
    items: 0,
    lastAttempt: null,
    lastOk: null,
    ms: null,
  },
  {
    id: 'hindu-national',
    source: 'hindu',
    sourceName: SOURCES.hindu.name,
    section: 'auto',
    url: 'https://www.thehindu.com',
    status: 'pending',
    message: 'The Hindu public RSS feed',
    items: 0,
    lastAttempt: null,
    lastOk: null,
    ms: null,
  },
  {
    id: 'toi-top',
    source: 'toi',
    sourceName: SOURCES.toi.name,
    section: 'auto',
    url: 'https://timesofindia.indiatimes.com',
    status: 'pending',
    message: 'The Times of India public RSS feed',
    items: 0,
    lastAttempt: null,
    lastOk: null,
    ms: null,
  },
];
let serverAiEnabled = true;
let serverFullTextMode = 'ondemand';
let customApiUrl: string | null = null;
let autoSaveWrongPref = true;
let initialized = false;
let initPromise: Promise<void> | null = null;

export function getAutoSaveWrong(): boolean {
  return autoSaveWrongPref;
}

export async function setAutoSaveWrong(enabled: boolean): Promise<boolean> {
  autoSaveWrongPref = enabled;
  await setSetting('autoSaveWrong', enabled ? '1' : '0');
  return enabled;
}

const ENV_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function getConfiguredApiBase(): string | null {
  if (customApiUrl !== null) return customApiUrl || null;
  if (!isNativeApp()) return '';
  return ENV_API_BASE || null;
}

export async function setConfiguredApiBase(url: string | null): Promise<void> {
  const cleaned = url ? url.trim().replace(/\/+$/, '') : '';
  if (cleaned && !/^https?:\/\/.+/i.test(cleaned)) {
    throw new Error('Server URL must start with https:// or http://');
  }
  customApiUrl = cleaned || null;
  await setSetting('apiBaseUrl', cleaned || null);
}

export async function ensureInstantLocalProfile(): Promise<User> {
  await ensureLocalDb();
  const existing = await listAccounts();
  const target =
    existing.find((a) => !a.pinHash) ||
    existing.find((a) => a.username === 'reader') ||
    null;
  if (target) {
    await setSetting('signedOutExplicitly', null);
    await setSetting('activeUserId', target.id);
    return toPublicUser(target);
  }
  const suffix = existing.some((a) => a.username === 'reader') ? `_${genId(2).toLowerCase()}` : '';
  const account: LocalAccount = {
    id: genId(),
    username: `reader${suffix}`,
    displayName: 'Aspirant',
    pinHash: null,
    avatar: AVATARS[0],
    xp: 0,
    coins: 50,
    streak: 0,
    bestStreak: 0,
    lastActiveDay: null,
    stats: defaultStats(),
    createdAt: Date.now(),
  };
  await saveAccount(account);
  await setSetting('signedOutExplicitly', null);
  await setSetting('activeUserId', account.id);
  return toPublicUser(account);
}

const REVIEW_ACCOUNT_EMAIL = 'googlereview@newsquest.app';
const REVIEW_ACCOUNT_PIN_HASH = 'nqrev26a1b2c3d4e$44e7e9f32a68cea1bbe6e64a1416103e3e4dd66f622d18f686f43ddadd71c9f4';

async function ensureReviewAccount(): Promise<void> {
  if (await findAccountByUsername(REVIEW_ACCOUNT_EMAIL)) return;
  const account: LocalAccount = {
    id: 'nq-google-review',
    username: REVIEW_ACCOUNT_EMAIL,
    displayName: 'Google Reviewer',
    pinHash: REVIEW_ACCOUNT_PIN_HASH,
    avatar: AVATARS[0],
    xp: 0,
    coins: 50,
    streak: 0,
    bestStreak: 0,
    lastActiveDay: null,
    stats: defaultStats(),
    createdAt: Date.now(),
  };
  await saveAccount(account);
}

export async function initLocalApp(): Promise<void> {
  if (initialized) return;
  if (initPromise) return initPromise;
  initPromise = (async () => {
    await ensureLocalDb();
    const savedUrl = await getSetting('apiBaseUrl');
    if (savedUrl) customApiUrl = savedUrl;
    const savedAutoWrong = await getSetting('autoSaveWrong');
    if (savedAutoWrong !== null) autoSaveWrongPref = savedAutoWrong !== '0';

    await ensureReviewAccount();

    try {
      const [cached, savedFeeds] = await Promise.all([loadLiveCache(), getSetting('cachedFeeds')]);
      liveArticles = cached.articles;
      liveQuestions = cached.questions;
      if (savedFeeds) {
        const parsed = JSON.parse(savedFeeds) as FeedInfo[];
        if (Array.isArray(parsed) && parsed.length > 0) serverFeeds = parsed;
      }
      if (liveArticles.length) {
        serverStatus = { ...serverStatus, liveCount: liveArticles.length, mode: 'live' };
      }
    } catch {}

    initialized = true;
  })();
  return initPromise;
}

const LANG_STORAGE_KEY = 'nq.language';

function readStoredLanguage(): LanguageFilter {
  try {
    const v = typeof window !== 'undefined' ? window.localStorage.getItem(LANG_STORAGE_KEY) : null;
    if (v === 'en' || v === 'hi' || v === 'all') return v;
  } catch {}
  return 'en';
}

let activeLanguage: LanguageFilter = readStoredLanguage();

export function getActiveLanguage(): LanguageFilter {
  return activeLanguage;
}

export function setActiveLanguage(lang: LanguageFilter): void {
  activeLanguage = lang;
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {}
}

export function articleLang(a: Pick<EngineArticle, 'lang' | 'title' | 'description'>): ArticleLang {
  if (a.lang === 'en' || a.lang === 'hi') return a.lang;
  return detectLang(`${a.title} ${a.description}`) as ArticleLang;
}

function matchesLanguage(a: Pick<EngineArticle, 'lang' | 'title' | 'description'>): boolean {
  if (activeLanguage === 'all') return true;
  return articleLang(a) === activeLanguage;
}

function activeScope(): { isDemo: boolean; articles: EngineArticle[]; questions: EngineQuestion[] } {
  if (activeLanguage === 'all') {
    return { isDemo: false, articles: liveArticles, questions: liveQuestions };
  }
  const articles = liveArticles.filter(matchesLanguage);
  const ids = new Set(articles.map((a) => a.id));
  const questions = liveQuestions.filter((q) => ids.has(q.articleId));
  return { isDemo: false, articles, questions };
}

function toCard(a: EngineArticle, qCounts: Map<string, number>): ArticleCard {
  const desc = a.description.length > 320 ? `${a.description.slice(0, 317)}...` : a.description;
  return {
    id: a.id,
    source: a.source,
    section: a.section,
    title: a.title,
    description: desc,
    image: a.image,
    link: a.link || null,
    publishedAt: a.publishedAt,
    tldr: a.summary?.tldr || '',
    readingTime: a.summary?.readingTime || 1,
    keywords: (a.keywords || []).slice(0, 4).map((k) => k.text),
    questionCount: qCounts.get(a.id) || 0,
    lang: articleLang(a),
    isDemo: a.isDemo,
    deep: a.deep,
    ai: a.ai,
  };
}

function questionCountsMap(questions: EngineQuestion[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const q of questions) m.set(q.articleId, (m.get(q.articleId) || 0) + 1);
  return m;
}

export async function syncWithServer(forceRefresh = false): Promise<{ synced: boolean; added: number; status: PipelineStatus }> {
  await initLocalApp();
  const base = getConfiguredApiBase();
  if (base === null) {
    return { synced: false, added: 0, status: serverStatus };
  }

  let added = 0;
  if (forceRefresh) {
    const r = await fetch(`${base}/api/admin/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(55_000),
    });
    if (!r.ok) {
      const err = (await r.json().catch(() => null)) as { error?: string } | null;
      throw new Error(err?.error || `Refresh failed (${r.status})`);
    }
    const rData = (await r.json()) as { added?: number };
    added = rData.added || 0;
  }

  const res = await fetch(`${base}/api/bundle`, { signal: AbortSignal.timeout(55_000) });
  if (!res.ok) throw new Error(`Server responded with HTTP ${res.status}`);
  const bundle = (await res.json()) as {
    demo: boolean;
    status: PipelineStatus;
    aiEnabled: boolean;
    fullTextMode: string;
    feeds: FeedInfo[];
    articles: EngineArticle[];
    questions: EngineQuestion[];
  };

  serverStatus = bundle.status;
  serverAiEnabled = bundle.aiEnabled !== false;
  serverFullTextMode = bundle.fullTextMode || 'ondemand';
  if (Array.isArray(bundle.feeds) && bundle.feeds.length > 0) {
    serverFeeds = bundle.feeds;
    void setSetting('cachedFeeds', JSON.stringify(serverFeeds)).catch(() => {});
  }

  if (Array.isArray(bundle.articles) && bundle.articles.length > 0) {
    liveArticles = bundle.articles;
    liveQuestions = bundle.questions || [];
    await replaceLiveCache(liveArticles, liveQuestions);
  }

  return { synced: true, added, status: { ...serverStatus, mode: liveArticles.length > 0 ? 'live' : 'empty', liveCount: liveArticles.length } };
}

// ---------- News & Meta Queries ----------
export async function getMeta(): Promise<Meta> {
  await initLocalApp();
  const { articles, questions } = activeScope();
  const artMap = new Map<SectionKey, { n: number; latest: number | null }>();
  for (const a of articles) {
    const cur = artMap.get(a.section) || { n: 0, latest: null };
    cur.n++;
    if (cur.latest === null || a.publishedAt > cur.latest) cur.latest = a.publishedAt;
    artMap.set(a.section, cur);
  }
  const qMap = new Map<SectionKey, number>();
  for (const q of questions) qMap.set(q.section, (qMap.get(q.section) || 0) + 1);

  return {
    sections: (Object.keys(SECTIONS) as SectionKey[]).map((key) => ({
      key,
      ...SECTIONS[key],
      articles: artMap.get(key)?.n || 0,
      latest: artMap.get(key)?.latest || null,
      questions: qMap.get(key) || 0,
    })),
    sources: SOURCES,
    status: { ...serverStatus, mode: articles.length > 0 ? 'live' : 'empty', liveCount: liveArticles.length },
    questionTypes: QUESTION_TYPES,
    aiEnabled: serverAiEnabled && getConfiguredApiBase() !== null,
    fullTextMode: serverFullTextMode,
    demo: false,
    timezone: TIMEZONE,
  };
}

function setCachedDateArchive(day: string, articles: EngineArticle[], questions: EngineQuestion[]) {
  dateArchiveCache.delete(day);
  dateArchiveCache.set(day, { articles, questions, fetchedAt: Date.now() });
  while (dateArchiveCache.size > MAX_DATE_ARCHIVE_CACHE) {
    const oldest = dateArchiveCache.keys().next().value;
    if (oldest) dateArchiveCache.delete(oldest);
    else break;
  }
}

function mergedScopeForDay(day?: string): { articles: EngineArticle[]; questions: EngineQuestion[] } {
  const base = activeScope();
  if (!day) return base;
  const cached = dateArchiveCache.get(day);
  if (!cached || !cached.articles.length) return base;
  const artMap = new Map<string, EngineArticle>();
  const titleKeys = new Set<string>();
  // Put live non-demo items for that day first, then server relevance-ranked historical stories (deduped by titleKey)
  for (const a of base.articles) {
    if (!a.isDemo && dayKey(a.publishedAt) === day) {
      artMap.set(a.id, a);
      titleKeys.add(a.titleKey);
    }
  }
  for (const a of cached.articles) {
    if (!matchesLanguage(a) || artMap.has(a.id) || titleKeys.has(a.titleKey)) continue;
    artMap.set(a.id, a);
    titleKeys.add(a.titleKey);
  }
  const qMap = new Map<string, EngineQuestion>();
  for (const q of cached.questions) if (artMap.has(q.articleId)) qMap.set(q.id, q);
  for (const q of base.questions) if (artMap.has(q.articleId) && !qMap.has(q.id)) qMap.set(q.id, q);
  return {
    articles: [...artMap.values()],
    questions: [...qMap.values()],
  };
}

export function hasFetchedDateArchive(day: string): boolean {
  const cached = dateArchiveCache.get(day);
  if (!cached) return false;
  return cached.articles.length > 0 || Date.now() - cached.fetchedAt < 60_000;
}

export async function fetchNewsByDate(day: string): Promise<{ day: string; count: number; error?: string }> {
  await initLocalApp();
  const cached = dateArchiveCache.get(day);
  if (cached && (cached.articles.length > 0 || Date.now() - cached.fetchedAt < 60_000)) {
    return { day, count: cached.articles.length };
  }
  const existing = dateArchiveInFlight.get(day);
  if (existing) return existing;

  const base = getConfiguredApiBase();
  if (base === null) {
    return { day, count: 0, error: 'offline' };
  }

  const p = (async () => {
    try {
      const res = await fetch(`${base}/api/news/by-date?day=${encodeURIComponent(day)}`, {
        signal: AbortSignal.timeout(25_000),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        articles?: EngineArticle[];
        questions?: EngineQuestion[];
      } | null;
      if (!res.ok || !data) {
        return { day, count: 0, error: data?.error || 'Could not search news sources for this date' };
      }
      const arts = Array.isArray(data.articles) ? data.articles : [];
      const qs = Array.isArray(data.questions) ? data.questions : [];
      setCachedDateArchive(day, arts, qs);
      return { day, count: arts.length };
    } catch {
      return { day, count: 0, error: 'Could not reach news sources right now' };
    } finally {
      dateArchiveInFlight.delete(day);
    }
  })();
  dateArchiveInFlight.set(day, p);
  return p;
}

export async function getAvailableNewsDates(section?: SectionKey): Promise<{ day: string; count: number }[]> {
  await initLocalApp();
  const { articles } = activeScope();
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  const seenKeys = new Set<string>();
  const addAll = (list: EngineArticle[]) => {
    for (const a of list) {
      const tk = `${dayKey(a.publishedAt)}:${a.titleKey}`;
      if (!matchesLanguage(a) || seen.has(a.id) || seenKeys.has(tk)) continue;
      seen.add(a.id);
      seenKeys.add(tk);
      if (section && a.section !== section) continue;
      const d = dayKey(a.publishedAt);
      counts.set(d, (counts.get(d) || 0) + 1);
    }
  };
  addAll(articles);
  for (const b of dateArchiveCache.values()) addAll(b.articles);
  return [...counts.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
    .map(([day, count]) => ({ day, count }));
}

export async function getNews(o: { section?: SectionKey; source?: SourceKey; q?: string; day?: string; limit?: number; offset?: number } = {}) {
  await initLocalApp();
  const { articles, questions } = mergedScopeForDay(o.day);
  const counts = questionCountsMap(questions);
  const needle = o.q ? o.q.toLowerCase() : null;
  const filtered = articles.filter((a) => {
    if (o.section && a.section !== o.section) return false;
    if (o.source && a.source !== o.source) return false;
    if (o.day && dayKey(a.publishedAt) !== o.day) return false;
    if (needle && !a.title.toLowerCase().includes(needle) && !a.description.toLowerCase().includes(needle)) return false;
    return true;
  });
  const limit = o.limit ?? Math.max(filtered.length, 1);
  const offset = o.offset ?? 0;
  return {
    items: filtered.slice(offset, offset + limit).map((a) => toCard(a, counts)),
    total: filtered.length,
  };
}

export async function getTicker() {
  await initLocalApp();
  const { articles } = activeScope();
  return {
    items: articles.slice(0, 15).map((r) => ({
      id: r.id,
      title: r.title,
      section: r.section,
      source: r.source,
      publishedAt: r.publishedAt,
    })),
  };
}

export async function getTrending(): Promise<Trending> {
  await initLocalApp();
  const { articles, questions } = activeScope();
  const counts = questionCountsMap(questions);
  const rows = articles.slice(0, 150);
  const topics = new Map<string, { term: string; type: string; count: number; mentions: number; articleIds: string[] }>();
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
  return { topics: list, stories: stories.map((a) => toCard(a, counts)) };
}

export async function getDigest(section: SectionKey | 'all', day?: string): Promise<Digest> {
  await initLocalApp();
  const { articles } = mergedScopeForDay(day);
  const base = day ? articles.filter((a) => dayKey(a.publishedAt) === day) : articles;
  const rows = section === 'all' ? base.slice(0, 200) : base.filter((a) => a.section === section).slice(0, 120);
  return { section, generatedAt: Date.now(), ...(buildDigest(rows) as Omit<Digest, 'section' | 'generatedAt'>) };
}

function findDateArchiveForArticle(id: string) {
  for (const b of dateArchiveCache.values()) {
    const a = b.articles.find((x) => x.id === id);
    if (a) return { article: a, bundle: b };
  }
  return null;
}

function findArticleAny(id: string): EngineArticle | null {
  const live = liveArticles.find((a) => a.id === id);
  if (live) return live;
  const hist = findDateArchiveForArticle(id);
  return hist ? hist.article : null;
}

export async function getArticleDetail(id: string): Promise<ArticleResponse> {
  await initLocalApp();
  const user = await getActiveAccount();
  const live = liveArticles.find((a) => a.id === id);
  const hist = !live ? findDateArchiveForArticle(id) : null;
  let a = live || hist?.article || null;
  if (!a && user) {
    const starredRow = (await getStarredNewsRows(user.id)).find((r) => r.articleId === id);
    if (starredRow) {
      try {
        const parsed = JSON.parse(starredRow.snapshot) as { article?: EngineArticle };
        if (parsed.article?.id) a = parsed.article;
      } catch {}
    }
  }
  if (!a) throw new Error('Article not found');

  const poolArticles = hist ? hist.bundle.articles : activeScope().articles;
  const poolQuestions = hist ? hist.bundle.questions : liveQuestions;
  const counts = questionCountsMap(poolQuestions);
  const artQs = poolQuestions.filter((q) => q.articleId === a.id);

  const bMap = new Map<string, { type: string; difficulty: Difficulty; n: number }>();
  for (const q of artQs) {
    const k = `${q.type}:${q.difficulty}`;
    const cur = bMap.get(k) || { type: q.type, difficulty: q.difficulty, n: 0 };
    cur.n++;
    bMap.set(k, cur);
  }

  const keyEnts = (x: EngineArticle) => (x.entities || []).filter((e) => !['MISC', 'TERM'].includes(e.type) && e.text !== 'India');
  const ents = new Set(keyEnts(a).slice(0, 6).map((e) => e.text.toLowerCase()));
  const related = poolArticles
    .filter((o) => o.id !== a.id && matchesLanguage(o))
    .slice(0, 40)
    .map((o) => {
      const shared = new Set(keyEnts(o).filter((e) => ents.has(e.text.toLowerCase())).map((e) => e.text.toLowerCase())).size;
      const same = o.section === a.section;
      return { o, shared, score: shared * 2 + (same ? 1 : 0) };
    })
    .filter((x) => x.shared >= 2 || (x.shared === 1 && x.o.section === a.section))
    .sort((x, y) => y.score - x.score)
    .slice(0, 4)
    .map((x) => toCard(x.o, counts));

  const read = user ? (await getReads(user.id)).some((r) => r.articleId === a.id) : false;
  const main = toCard(a, counts);
  const isHistorical = String(a.feedId || '').startsWith('hist-');

  return {
    article: { ...main, content: a.content || a.description, summary: a.summary, keywords: a.keywords, entities: a.entities, author: a.author },
    questions: { total: artQs.length, breakdown: [...bMap.values()] },
    related,
    read,
    canDeepRead: a.source === 'pib' && !a.deep && !isHistorical && serverFullTextMode !== 'off' && getConfiguredApiBase() !== null,
    canAi: serverAiEnabled && getConfiguredApiBase() !== null,
  };
}

export async function markArticleRead(articleId: string): Promise<{ ok: true; achievements: Achievement[] }> {
  const u = await getActiveAccount();
  if (!u) return { ok: true, achievements: [] };
  const added = await addRead({ userId: u.id, articleId, readAt: Date.now() });
  if (added) {
    const st = getStats(u);
    st.reads = (st.reads || 0) + 1;
    u.stats = st;
    await saveAccount(u);
  }
  return { ok: true, achievements: await evaluateAchievements(u.id) };
}

export async function deepReadArticle(articleId: string): Promise<{ ok: true; achievements: Achievement[] }> {
  const base = getConfiguredApiBase();
  if (base === null) throw new Error('Please check your internet connection to use Deep Read.');
  const res = await fetch(`${base}/api/articles/${encodeURIComponent(articleId)}/deep`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await res.json().catch(() => null)) as { error?: string; article?: EngineArticle; questions?: EngineQuestion[] } | null;
  if (!res.ok || !data?.article) throw new Error(data?.error || `Deep read failed (${res.status})`);

  liveArticles = liveArticles.map((a) => (a.id === articleId ? data.article! : a));
  if (Array.isArray(data.questions)) {
    liveQuestions = [...liveQuestions.filter((q) => q.articleId !== articleId), ...data.questions];
  }
  await replaceLiveCache(liveArticles, liveQuestions);

  const u = await getActiveAccount();
  let achievements: Achievement[] = [];
  if (u) {
    const st = getStats(u);
    st.deepReads++;
    u.stats = st;
    await saveAccount(u);
    achievements = await evaluateAchievements(u.id);
  }
  return { ok: true, achievements };
}

export async function aiEnhanceArticle(articleId: string): Promise<{ ok: true; added: number }> {
  const base = getConfiguredApiBase();
  if (base === null) throw new Error('Please check your internet connection to generate AI questions.');
  const res = await fetch(`${base}/api/articles/${encodeURIComponent(articleId)}/ai`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(65_000),
  });
  const data = (await res.json().catch(() => null)) as {
    error?: string;
    added?: number;
    article?: EngineArticle;
    questions?: EngineQuestion[];
  } | null;
  if (!res.ok) throw new Error(data?.error || `AI enhance failed (${res.status})`);

  if (data?.article) {
    const inLive = liveArticles.some((a) => a.id === articleId);
    if (inLive) {
      liveArticles = liveArticles.map((a) => (a.id === articleId ? data.article! : a));
      if (Array.isArray(data?.questions)) {
        liveQuestions = [...liveQuestions.filter((q) => q.articleId !== articleId), ...data.questions];
      }
      await replaceLiveCache(liveArticles, liveQuestions);
    } else {
      for (const b of dateArchiveCache.values()) {
        const idx = b.articles.findIndex((a) => a.id === articleId);
        if (idx !== -1) {
          b.articles[idx] = data.article;
          if (Array.isArray(data?.questions)) {
            b.questions = [...b.questions.filter((q) => q.articleId !== articleId), ...data.questions];
          }
          break;
        }
      }
    }
  }
  return { ok: true, added: data?.added || 0 };
}

export async function getSourcesInfo(): Promise<{ feeds: FeedInfo[]; status: PipelineStatus; apiBaseUrl: string | null }> {
  await initLocalApp();
  return {
    feeds: serverFeeds,
    status: { ...serverStatus, mode: liveArticles.length > 0 ? 'live' : 'empty', liveCount: liveArticles.length },
    apiBaseUrl: getConfiguredApiBase(),
  };
}

// ---------- Local Accounts ----------
export interface LocalAccountSummary {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  xp: number;
  level: LevelInfo;
  hasPin: boolean;
  createdAt: number;
}

async function getActiveAccount(): Promise<LocalAccount | null> {
  await initLocalApp();
  const id = await getSetting('activeUserId');
  if (!id) return null;
  return getAccount(id);
}

export async function getCurrentUser(): Promise<User | null> {
  const acc = await getActiveAccount();
  return acc ? toPublicUser(acc) : null;
}

export async function getAccountProfiles(): Promise<LocalAccountSummary[]> {
  await initLocalApp();
  const rows = await listAccounts();
  return rows.map((a) => ({
    id: a.id,
    username: a.username,
    displayName: a.displayName,
    avatar: a.avatar,
    xp: a.xp,
    level: levelInfo(a.xp),
    hasPin: Boolean(a.pinHash),
    createdAt: a.createdAt,
  }));
}

export async function registerLocalAccount(username: string, pinOrPassword?: string, displayName?: string): Promise<User> {
  await initLocalApp();
  const cleanUser = username.trim();
  if (!/^[a-zA-Z0-9_.@+-]{3,64}$/.test(cleanUser)) {
    throw new Error('Username or email must be 3-64 characters: letters, numbers, _ . @ + -');
  }
  if (pinOrPassword && pinOrPassword.length > 0 && pinOrPassword.length < 4) {
    throw new Error('PIN/password must be at least 4 characters (or leave empty for quick switch)');
  }
  if (await findAccountByUsername(cleanUser)) {
    throw new Error('That username already exists on this device');
  }
  const account: LocalAccount = {
    id: genId(),
    username: cleanUser,
    displayName: (displayName || cleanUser).trim().slice(0, 32),
    pinHash: pinOrPassword && pinOrPassword.length > 0 ? await hashPin(pinOrPassword) : null,
    avatar: AVATARS[Math.floor(Math.random() * 8)],
    xp: 0,
    coins: 50,
    streak: 0,
    bestStreak: 0,
    lastActiveDay: null,
    stats: defaultStats(),
    createdAt: Date.now(),
  };
  await saveAccount(account);
  await setSetting('signedOutExplicitly', null);
  await setSetting('activeUserId', account.id);
  return toPublicUser(account);
}

export async function loginLocalAccount(username: string, pinOrPassword = ''): Promise<User> {
  await initLocalApp();
  const acc = await findAccountByUsername(username);
  if (!acc) throw new Error('Account not found on this device');
  if (acc.pinHash) {
    if (!pinOrPassword || !(await verifyPin(pinOrPassword, acc.pinHash))) {
      throw new Error('Invalid PIN / password');
    }
  }
  await setSetting('signedOutExplicitly', null);
  await setSetting('activeUserId', acc.id);
  return toPublicUser(acc);
}

export async function switchLocalAccount(accountId: string, pinOrPassword = ''): Promise<User> {
  await initLocalApp();
  const acc = await getAccount(accountId);
  if (!acc) throw new Error('Account not found');
  if (acc.pinHash) {
    if (!pinOrPassword || !(await verifyPin(pinOrPassword, acc.pinHash))) {
      throw new Error('Enter the PIN / password for this profile');
    }
  }
  await setSetting('signedOutExplicitly', null);
  await setSetting('activeUserId', acc.id);
  return toPublicUser(acc);
}

export async function logoutLocalAccount(): Promise<void> {
  await initLocalApp();
  await setSetting('signedOutExplicitly', '1');
  await setSetting('activeUserId', null);
}

export async function deleteLocalAccount(accountId?: string): Promise<void> {
  await initLocalApp();
  const targetId = accountId || (await getSetting('activeUserId'));
  if (!targetId) return;
  await deleteAccountData(targetId);
  const current = await getSetting('activeUserId');
  if (current === targetId) await setSetting('activeUserId', null);
}

export async function updateLocalProfile(patch: { displayName?: string; avatar?: string }): Promise<User> {
  const acc = await getActiveAccount();
  if (!acc) throw new Error('Please sign in first');
  if (patch.displayName !== undefined) {
    const trimmed = patch.displayName.trim();
    if (!trimmed || trimmed.length > 32) throw new Error('Display name must be 1-32 characters');
    acc.displayName = trimmed;
  }
  if (patch.avatar !== undefined) {
    if (!AVATARS.includes(patch.avatar)) throw new Error('Pick one of the available avatars');
    acc.avatar = patch.avatar;
  }
  await saveAccount(acc);
  return toPublicUser(acc);
}

export async function exportCurrentBackup(): Promise<void> {
  const acc = await getActiveAccount();
  if (!acc) throw new Error('Sign in to an account first');
  const payload = await exportAccountBackup(acc.id);
  const filename = `newsquest-backup-${acc.username}-${dayKey()}.json`;
  await exportTextFile(filename, JSON.stringify(payload, null, 2), 'application/json');
}

export async function importBackupJson(jsonText: string): Promise<User> {
  const parsed = JSON.parse(jsonText) as AccountBackupPayload;
  const acc = await importAccountBackup(parsed);
  await setSetting('activeUserId', acc.id);
  return toPublicUser(acc);
}

// ---------- Achievements ----------
async function evaluateAchievements(userId: string): Promise<Achievement[]> {
  const have = new Set((await getAchievements(userId)).map((r) => r.achievementId));
  const unlocked: Achievement[] = [];

  for (let pass = 0; pass < 3; pass++) {
    const u = await getAccount(userId);
    if (!u) break;
    const [vaultRows, readRows] = await Promise.all([getVaultRows(userId), getReads(userId)]);
    const s = getStats(u);
    const saved = vaultRows.length;
    const mastered = vaultRows.filter((v) => v.mastered === 1).length;
    const reads = Math.max(s.reads || 0, readRows.length);
    const level = levelInfo(u.xp).level;
    const fresh = ACHIEVEMENTS.filter((a) => !have.has(a.id) && a.test({ u, s, level, saved, mastered, reads }));
    if (!fresh.length) break;

    const now = Date.now();
    for (const a of fresh) {
      have.add(a.id);
      const inserted = await addAchievement({ userId, achievementId: a.id, unlockedAt: now });
      if (inserted) {
        u.xp += a.reward.xp;
        u.coins += a.reward.coins;
        await saveAccount(u);
        unlocked.push({ id: a.id, name: a.name, desc: a.desc, icon: a.icon, tier: a.tier, reward: a.reward });
      }
    }
  }
  return unlocked;
}

// ---------- Quiz Engine (100% on-device) ----------
interface ActiveQuizSession {
  id: string;
  attemptId: string;
  userId: string | null;
  anonymous: boolean;
  anonCoins: number;
  mode: ModeKey;
  label: string;
  questions: EngineQuestion[];
  index: number;
  phase: 'question' | 'reveal';
  startedAt: number;
  questionStartedAt: number;
  deadline: number | null;
  perQuestionMs: number;
  extraMs: number;
  lives: number | null;
  combo: number;
  maxCombo: number;
  correct: number;
  answered: number;
  xp: number;
  coins: number;
  log: { questionId: string; choice: number | null; correct: boolean | null; timeMs: number; timedOut?: boolean; skipped?: boolean }[];
  removed: number[];
  finished: boolean;
  summary: QuizSummary | null;
  examPreset?: ExamPreset;
  skippedCount: number;
  wrongCount: number;
}

const quizSessions = new Map<string, ActiveQuizSession>();

function publicQ(q: EngineQuestion): PublicQuestion {
  return {
    id: q.id,
    section: q.section,
    type: q.type,
    difficulty: q.difficulty,
    prompt: q.prompt,
    options: q.options,
    context: q.extra?.context || null,
    statements: q.extra?.statements || null,
    pairs: q.extra?.pairs || null,
    ask: q.extra?.ask || null,
    origin: q.origin || 'engine',
  };
}

function revealQ(q: EngineQuestion): RevealedQuestion {
  return {
    ...publicQ(q),
    answer: q.answer,
    explanation: q.explanation,
    source: q.extra?.source || null,
    articleId: q.articleId,
  };
}

export async function getCatalog(): Promise<Catalog> {
  await initLocalApp();
  const { questions } = activeScope();
  const matrixMap = new Map<string, { section: SectionKey; type: string; difficulty: Difficulty; count: number }>();
  const bySection: Partial<Record<SectionKey, number>> = {};
  const byType: Record<string, number> = {};
  const byDifficulty: Partial<Record<Difficulty, number>> = {};

  for (const q of questions) {
    bySection[q.section] = (bySection[q.section] || 0) + 1;
    byType[q.type] = (byType[q.type] || 0) + 1;
    byDifficulty[q.difficulty] = (byDifficulty[q.difficulty] || 0) + 1;
    const mk = `${q.section}:${q.type}:${q.difficulty}`;
    const m = matrixMap.get(mk) || { section: q.section, type: q.type, difficulty: q.difficulty, count: 0 };
    m.count++;
    matrixMap.set(mk, m);
  }

  return {
    total: questions.length,
    bySection,
    byType,
    byDifficulty,
    matrix: [...matrixMap.values()],
    modes: MODES,
    types: QUESTION_TYPES,
    difficulties: DIFFICULTIES as Difficulty[],
    powerups: POWERUPS,
    daily: await getDailyStatus(),
  };
}

export async function getDailyStatus(): Promise<DailyStatus> {
  const user = await getActiveAccount();
  const day = dayKey();
  const row = user ? await getDaily(user.id, day) : null;
  const owner = user?.id || null;
  const active = [...quizSessions.values()].find((s) => s.userId === owner && s.mode === 'daily' && !s.finished) || null;
  return {
    day,
    done: Boolean(row) && !active,
    inProgress: Boolean(active),
    result: row ? { correct: row.correct, total: row.total } : null,
    sessionId: active?.id || null,
  };
}

async function pickQuizQuestions(
  userId: string | null,
  filters: { sections?: SectionKey[]; difficulties?: Difficulty[]; types?: string[]; articleId?: string; day?: string },
  count: number,
  perArticle = 2,
): Promise<EngineQuestion[]> {
  let { articles, questions } = mergedScopeForDay(filters.day);
  if (filters.articleId) {
    articles = [...liveArticles];
    questions = [...liveQuestions];
    const hist = findDateArchiveForArticle(filters.articleId);
    if (hist) {
      articles = [...hist.bundle.articles, ...articles];
      questions = [...hist.bundle.questions, ...questions];
    }
  }
  const pubMap = new Map(articles.map((a) => [a.id, a.publishedAt]));
  const secSet = filters.sections?.length ? new Set(filters.sections) : null;
  const diffSet = filters.difficulties?.length ? new Set(filters.difficulties) : null;
  const typeSet = filters.types?.length ? new Set(filters.types) : null;
  const seenSet = userId ? new Set((await getAnswers(userId)).map((a) => a.questionId)) : new Set<string>();

  const candidates = questions
    .filter((q) => {
      if (filters.articleId && q.articleId !== filters.articleId) return false;
      if (filters.day) {
        const pub = pubMap.get(q.articleId);
        if (!pub || dayKey(pub) !== filters.day) return false;
      }
      if (secSet && !secSet.has(q.section)) return false;
      if (diffSet && !diffSet.has(q.difficulty)) return false;
      if (typeSet && !typeSet.has(q.type)) return false;
      return true;
    })
    .sort((a, b) => (pubMap.get(b.articleId) || 0) - (pubMap.get(a.articleId) || 0))
    .slice(0, 600);

  const fresh = shuffle(candidates.filter((q) => !seenSet.has(q.id))) as EngineQuestion[];
  const old = shuffle(candidates.filter((q) => seenSet.has(q.id))) as EngineQuestion[];
  const pool = [...fresh, ...old];
  const out: EngineQuestion[] = [];
  const picked = new Set<string>();
  const perArt = new Map<string, number>();
  const perType = new Map<string, number>();
  const typeCap = Math.max(2, Math.ceil(count / 4));

  for (const pass of [0, 1]) {
    for (const q of pool) {
      if (out.length >= count) break;
      if (picked.has(q.id)) continue;
      const n = perArt.get(q.articleId) || 0;
      const t = perType.get(q.type) || 0;
      if (pass === 0 && (n >= perArticle || t >= typeCap)) continue;
      out.push(q);
      picked.add(q.id);
      perArt.set(q.articleId, n + 1);
      perType.set(q.type, t + 1);
    }
  }
  return out;
}

function pickDailyQuestions(): EngineQuestion[] {
  const { articles, questions } = activeScope();
  const day = dayKey();
  const rand = seededRandom(`daily:${day}`);
  const pubMap = new Map(articles.map((a) => [a.id, a.publishedAt]));
  const sorted = [...questions].sort((a, b) => (pubMap.get(b.articleId) || 0) - (pubMap.get(a.articleId) || 0)).slice(0, 250);
  const candidates = shuffle(sorted, rand) as EngineQuestion[];
  const plan: Difficulty[] = ['easy', 'easy', 'easy', 'medium', 'medium', 'medium', 'hard', 'hard', 'expert', 'expert'];
  const out: EngineQuestion[] = [];
  const picked = new Set<string>();
  const usedArt = new Set<string>();
  const usedType = new Map<string, number>();

  for (const diff of plan) {
    const q =
      candidates.find((x) => x.difficulty === diff && !picked.has(x.id) && !usedArt.has(x.articleId) && (usedType.get(x.type) || 0) < 2) ||
      candidates.find((x) => !picked.has(x.id) && !usedArt.has(x.articleId)) ||
      candidates.find((x) => !picked.has(x.id));
    if (!q) break;
    out.push(q);
    picked.add(q.id);
    usedArt.add(q.articleId);
    usedType.set(q.type, (usedType.get(q.type) || 0) + 1);
  }
  const order: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2, expert: 3 };
  return out.sort((a, b) => order[a.difficulty] - order[b.difficulty]);
}

function snapshotToEngineQuestion(s: RevealedQuestion | null): EngineQuestion | null {
  if (!s?.id || !Array.isArray(s.options)) return null;
  return {
    id: s.id,
    articleId: s.articleId,
    section: s.section,
    type: s.type,
    difficulty: s.difficulty,
    prompt: s.prompt,
    options: s.options,
    answer: s.answer,
    explanation: s.explanation,
    origin: s.origin || 'engine',
    extra: { context: s.context, statements: s.statements, pairs: s.pairs, ask: s.ask, source: s.source },
  };
}

const timeLimit = (s: ActiveQuizSession) => (s.perQuestionMs ? s.perQuestionMs + s.extraMs : 0);
const isOver = (s: ActiveQuizSession) =>
  s.index >= s.questions.length || (s.lives !== null && s.lives <= 0) || (s.deadline !== null && Date.now() > s.deadline);

function sessionView(s: ActiveQuizSession): QuizView {
  const q = s.questions[s.index];
  const total = s.mode === 'blitz' || s.mode === 'survival' ? null : s.questions.length;
  return {
    sessionId: s.id,
    mode: s.mode,
    label: s.label,
    index: s.index,
    total,
    phase: s.phase,
    question: q && !s.finished ? publicQ(q) : null,
    removed: s.removed,
    timeLimitMs: timeLimit(s),
    elapsedMs: s.phase === 'question' ? Date.now() - s.questionStartedAt : 0,
    deadline: s.deadline,
    serverNow: Date.now(),
    lives: s.lives,
    combo: s.combo,
    correct: s.correct,
    answered: s.answered,
    xp: s.xp,
    coins: s.coins,
    finished: s.finished,
    powerups: POWERUPS,
    examPreset: s.examPreset,
    skippedCount: s.skippedCount,
    wrongCount: s.wrongCount,
  };
}

export async function startLocalQuiz(o: {
  mode: ModeKey;
  sections?: SectionKey[];
  difficulties?: Difficulty[];
  types?: string[];
  count?: number;
  articleId?: string;
  day?: string;
  questionIds?: string[];
  examPreset?: ExamPreset;
}): Promise<QuizView> {
  await initLocalApp();
  const user = await getActiveAccount();
  const cfg = MODES[o.mode];
  let questions: EngineQuestion[] = [];
  let label = cfg.label;
  const preset: ExamPreset | undefined = o.mode === 'mock' ? o.examPreset || 'upsc' : undefined;

  if (o.mode === 'daily') {
    const st = await getDailyStatus();
    if (st.inProgress && st.sessionId) return sessionView(quizSessions.get(st.sessionId)!);
    if (st.done) throw new Error('You have already played today’s Daily Challenge. Come back tomorrow!');
    questions = pickDailyQuestions();
  } else if (o.mode === 'practice') {
    if (!user) throw new Error('Sign in or create a local profile to practice your Vault');
    const vaultRows = await getVaultRows(user.id);
    const chosen = o.questionIds?.length
      ? vaultRows.filter((r) => o.questionIds!.includes(r.questionId))
      : vaultRows
          .filter((r) => !r.mastered)
          .sort((a, b) => (a.nextReviewAt ?? a.savedAt) - (b.nextReviewAt ?? b.savedAt))
          .slice(0, 25);
    questions = shuffle(
      chosen.map((r) => snapshotToEngineQuestion(JSON.parse(r.snapshot) as RevealedQuestion)).filter(Boolean),
    ) as EngineQuestion[];
    label = 'Vault Practice';
  } else if (o.mode === 'article') {
    if (!o.articleId) throw new Error('articleId is required');
    questions = await pickQuizQuestions(user?.id || null, { articleId: o.articleId }, 10, 99);
    const art = findArticleAny(o.articleId);
    label = art ? `Quiz: ${art.title}` : label;
  } else {
    const count = o.mode === 'blitz' ? 60 : o.mode === 'survival' ? 80 : o.mode === 'mock' ? o.count || 25 : o.count || 10;
    questions = await pickQuizQuestions(user?.id || null, o, count);
    if (o.mode === 'mock' && preset) {
      label = `Exam Mock · ${EXAM_PRESETS[preset].label.split(' (')[0]}`;
    } else if (o.day && o.sections?.length === 1) {
      label = `${SECTIONS[o.sections[0]]?.label || o.sections[0]} · ${o.day}`;
    } else if (o.day) {
      label = `News Quiz · ${o.day}`;
    } else if (o.sections?.length === 1) {
      label = `${cfg.label} · ${SECTIONS[o.sections[0]]?.label || o.sections[0]}`;
    }
  }

  if (!questions.length) throw new Error('No questions match those filters yet - try widening your selection.');

  const now = Date.now();
  const mockDeadline = o.mode === 'mock' ? now + Math.max(10, questions.length) * 45_000 : null;
  const s: ActiveQuizSession = {
    id: genId(12),
    attemptId: genId(),
    userId: user?.id || null,
    anonymous: !user,
    anonCoins: 50,
    mode: o.mode,
    label,
    questions,
    index: 0,
    phase: 'question',
    startedAt: now,
    questionStartedAt: now,
    deadline: mockDeadline ?? (cfg.totalMs ? now + cfg.totalMs : null),
    perQuestionMs: o.mode === 'mock' ? 0 : cfg.perQuestionMs || 0,
    extraMs: 0,
    lives: cfg.lives || null,
    combo: 0,
    maxCombo: 0,
    correct: 0,
    answered: 0,
    xp: 0,
    coins: 0,
    log: [],
    removed: [],
    finished: false,
    summary: null,
    examPreset: preset,
    skippedCount: 0,
    wrongCount: 0,
  };

  quizSessions.set(s.id, s);

  if (user) {
    await saveAttempt({
      id: s.attemptId,
      userId: user.id,
      mode: o.mode,
      label,
      total: 0,
      correct: 0,
      xp: 0,
      coins: 0,
      maxCombo: 0,
      durationMs: 0,
      day: dayKey(),
      createdAt: now,
    });
    if (o.mode === 'daily') {
      await saveDaily({ userId: user.id, day: dayKey(), correct: 0, total: questions.length });
    }
  }

  return sessionView(s);
}

function getQuizSession(sid: string): ActiveQuizSession {
  const s = quizSessions.get(sid);
  if (!s) throw new Error('Quiz session not found or expired');
  return s;
}

export async function answerLocalQuestion(sid: string, questionId: string, choice: number): Promise<AnswerResult> {
  const s = getQuizSession(sid);
  if (s.finished) throw new Error('This quiz is already finished');
  if (s.phase !== 'question') throw new Error('Already answered - continue to the next question');
  const q = s.questions[s.index];
  if (!q || q.id !== questionId) throw new Error('That is not the current question');

  const now = Date.now();
  const timeMs = now - s.questionStartedAt;
  const limit = timeLimit(s);
  const manualSkip = s.mode === 'mock' && choice === -2;
  const timedOut = !manualSkip && (choice === -1 || (limit > 0 && timeMs > limit + 2500) || (s.deadline !== null && now > s.deadline + 2500));
  const correct = !manualSkip && !timedOut && choice === q.answer;

  if (manualSkip) {
    void hapticTap('light');
    s.phase = 'reveal';
    s.combo = 0;
    s.skippedCount++;
    s.log.push({ questionId: q.id, choice: null, correct: null, timeMs, skipped: true });
    return {
      correct: false,
      timedOut: false,
      skipped: true,
      answer: q.answer,
      explanation: q.explanation,
      source: q.extra?.source || null,
      xpGained: 0,
      coinsGained: 0,
      combo: 0,
      lives: s.lives,
      correctCount: s.correct,
      answered: s.answered,
      over: isOver({ ...s, index: s.index + 1 }),
      levelUp: null,
      streak: 0,
    };
  }

  void hapticTap(correct ? 'success' : 'error');

  s.answered++;
  s.phase = 'reveal';
  let xp = 0;
  let coins = 0;
  if (correct) {
    s.correct++;
    s.combo++;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    const base = BASE_XP[q.difficulty] || 10;
    const comboMult = 1 + Math.min(Math.max(s.combo - 1, 0), 10) * 0.1;
    const speed = timeMs < 5000 ? 5 : timeMs < 10000 ? 2 : 0;
    xp = Math.round((base * comboMult + speed) * (MODE_MULT[s.mode] || 1));
    coins = q.difficulty === 'hard' || q.difficulty === 'expert' ? 2 : 1;
  } else {
    s.wrongCount++;
    s.combo = 0;
    if (s.lives !== null) s.lives--;
  }
  s.xp += xp;
  s.coins += coins;
  s.log.push({ questionId: q.id, choice, correct, timeMs, timedOut });

  if (!s.userId) {
    s.anonCoins += coins;
    return {
      correct,
      timedOut,
      answer: q.answer,
      explanation: q.explanation,
      source: q.extra?.source || null,
      xpGained: xp,
      coinsGained: coins,
      combo: s.combo,
      lives: s.lives,
      correctCount: s.correct,
      answered: s.answered,
      over: isOver({ ...s, index: s.index + 1 }),
      levelUp: null,
      streak: 0,
    };
  }

  const u = await getAccount(s.userId);
  if (!u) throw new Error('Account not found');
  const before = levelInfo(u.xp);
  const today = dayKey();

  await addAnswer({
    id: genId(),
    userId: u.id,
    questionId: q.id,
    section: q.section,
    difficulty: q.difficulty,
    type: q.type,
    correct: correct ? 1 : 0,
    timeMs,
    day: today,
    createdAt: now,
  });

  u.xp += xp;
  u.coins += coins;
  if (u.lastActiveDay !== today) {
    u.streak = u.lastActiveDay === prevDayKey(today) ? u.streak + 1 : 1;
    u.bestStreak = Math.max(u.bestStreak, u.streak);
    u.lastActiveDay = today;
  }

  const st = getStats(u);
  st.answered++;
  st.sectionStats ||= {};
  st.typeStats ||= {};
  st.diffStats ||= {};
  const secCur = st.sectionStats[q.section] || { total: 0, correct: 0 };
  secCur.total++;
  if (correct) secCur.correct++;
  st.sectionStats[q.section] = secCur;

  const typeCur = st.typeStats[q.type] || { total: 0, correct: 0 };
  typeCur.total++;
  if (correct) typeCur.correct++;
  st.typeStats[q.type] = typeCur;

  const diffCur = st.diffStats[q.difficulty] || { total: 0, correct: 0 };
  diffCur.total++;
  if (correct) diffCur.correct++;
  st.diffStats[q.difficulty] = diffCur;

  if (correct) {
    st.correct++;
    st.sectionCorrect[q.section] = (st.sectionCorrect[q.section] || 0) + 1;
    if (q.difficulty === 'expert') st.expertCorrect++;
    if (timeMs < 3000) st.fast++;
  }
  st.maxCombo = Math.max(st.maxCombo, s.combo);
  u.stats = st;
  await saveAccount(u);

  await saveAttempt({
    id: s.attemptId,
    userId: u.id,
    mode: s.mode,
    label: s.label,
    total: s.answered,
    correct: s.correct,
    xp: s.xp,
    coins: s.coins,
    maxCombo: s.maxCombo,
    durationMs: now - s.startedAt,
    day: today,
    createdAt: s.startedAt,
  });

  if (s.mode === 'daily') {
    await saveDaily({ userId: u.id, day: today, correct: s.correct, total: s.questions.length });
  }

  let autoSaved = false;
  if (s.mode === 'practice') {
    const vRows = await getVaultRows(u.id);
    const vr = vRows.find((r) => r.questionId === q.id);
    if (vr) {
      vr.attempts += 1;
      if (correct) {
        vr.correct += 1;
        const intervalDays = vr.correct === 1 ? 1 : vr.correct === 2 ? 3 : 7;
        vr.nextReviewAt = now + intervalDays * 86_400_000;
        if (vr.correct >= 3) vr.mastered = 1;
      } else {
        vr.correct = Math.max(0, vr.correct - 1);
        vr.mastered = 0;
        vr.nextReviewAt = now + 4 * 3_600_000;
      }
      await upsertVaultRow(vr);
    }
  } else if (!correct && autoSaveWrongPref) {
    const vRows = await getVaultRows(u.id);
    if (!vRows.some((r) => r.questionId === q.id)) {
      await upsertVaultRow({
        userId: u.id,
        questionId: q.id,
        snapshot: JSON.stringify(revealQ(q)),
        section: q.section,
        difficulty: q.difficulty,
        type: q.type,
        note: '',
        mastered: 0,
        attempts: 1,
        correct: 0,
        savedAt: now,
        nextReviewAt: now,
      });
      autoSaved = true;
    }
  }

  const after = levelInfo(u.xp);
  return {
    correct,
    timedOut,
    answer: q.answer,
    explanation: q.explanation,
    source: q.extra?.source || null,
    xpGained: xp,
    coinsGained: coins,
    combo: s.combo,
    lives: s.lives,
    correctCount: s.correct,
    answered: s.answered,
    over: isOver({ ...s, index: s.index + 1 }),
    levelUp: after.level > before.level ? after : null,
    streak: u.streak,
    autoSaved,
  };
}

export async function nextLocalQuestion(sid: string): Promise<QuizView> {
  const s = getQuizSession(sid);
  if (s.finished) return sessionView(s);
  if (s.phase === 'reveal') {
    s.index++;
    s.phase = 'question';
    s.removed = [];
    s.extraMs = 0;
    s.questionStartedAt = Date.now();
  }
  if (isOver(s)) return { ...sessionView(s), over: true, question: null };
  return sessionView(s);
}

export async function applyLocalPowerup(sid: string, type: PowerupKey): Promise<PowerupResult> {
  const s = getQuizSession(sid);
  const p = POWERUPS[type];
  if (!p) throw new Error('Unknown power-up');
  if (s.finished || s.phase !== 'question') throw new Error('Power-ups can only be used on an open question');
  const q = s.questions[s.index];
  if (type === 'fifty' && (q.options.length < 4 || s.removed.length)) throw new Error('50:50 is not available for this question');
  if (type === 'time' && !s.perQuestionMs && !s.deadline) throw new Error('This mode has no timer');

  let coinsLeft = 0;
  if (!s.userId) {
    if (s.anonCoins < p.cost) throw new Error(`You need ${p.cost} coins for ${p.label}`);
    s.anonCoins -= p.cost;
    coinsLeft = s.anonCoins;
  } else {
    const u = await getAccount(s.userId);
    if (!u || u.coins < p.cost) throw new Error(`You need ${p.cost} coins for ${p.label}`);
    u.coins -= p.cost;
    const st = getStats(u);
    st.powerups++;
    u.stats = st;
    await saveAccount(u);
    coinsLeft = u.coins;
  }

  const out: PowerupResult = { type, cost: p.cost, coins: coinsLeft };
  if (type === 'fifty') {
    const wrong = shuffle(
      q.options.map((_, i) => i).filter((i) => i !== q.answer),
      Math.random,
    ).slice(0, 2) as number[];
    s.removed = wrong.sort();
    out.removed = s.removed;
  } else if (type === 'time') {
    if (s.deadline) s.deadline += 15_000;
    else s.extraMs += 15_000;
    out.timeLimitMs = timeLimit(s);
    out.deadline = s.deadline;
  } else if (type === 'skip') {
    s.log.push({ questionId: q.id, choice: null, correct: null, skipped: true, timeMs: Date.now() - s.questionStartedAt });
    s.phase = 'reveal';
    out.skipped = true;
  }
  return out;
}

export async function finishLocalQuiz(sid: string): Promise<QuizSummary> {
  const s = getQuizSession(sid);
  if (s.finished && s.summary) return s.summary;
  s.finished = true;
  const now = Date.now();
  const perfect = s.answered >= 5 && s.correct === s.answered && s.mode !== 'practice';
  let bonusCoins = s.answered > 0 ? 5 : 0;
  if (perfect) bonusCoins += 10;
  const byId = new Map(s.questions.map((q) => [q.id, q]));
  const presetInfo = s.examPreset ? EXAM_PRESETS[s.examPreset] : null;
  const mockMetrics = presetInfo
    ? {
        examPreset: s.examPreset,
        skippedCount: s.skippedCount,
        wrongCount: s.wrongCount,
        maxScore: +(s.questions.length * presetInfo.pos).toFixed(2),
        negativeLost: +(s.wrongCount * presetInfo.neg).toFixed(2),
        netScore: +(s.correct * presetInfo.pos - s.wrongCount * presetInfo.neg).toFixed(2),
      }
    : {};

  if (!s.userId) {
    s.anonCoins += bonusCoins;
    s.summary = {
      sessionId: s.id,
      mode: s.mode,
      label: s.label,
      answered: s.answered,
      correct: s.correct,
      accuracy: s.answered ? s.correct / s.answered : 0,
      xp: s.xp,
      coins: s.coins + bonusCoins,
      bonusCoins,
      perfect,
      maxCombo: s.maxCombo,
      durationMs: now - s.startedAt,
      streak: 0,
      level: levelInfo(s.xp),
      leveledUp: false,
      totals: { xp: s.xp, coins: s.anonCoins },
      achievements: [],
      anonymous: true,
      ...mockMetrics,
      review: s.log.map((l) => ({ ...l, question: revealQ(byId.get(l.questionId)!) })),
    };
    return s.summary;
  }

  const u = await getAccount(s.userId);
  if (!u) throw new Error('Account not found');
  const before = levelInfo(u.xp);

  if (s.answered > 0) {
    u.coins += bonusCoins;
    const h = hourOf();
    const st = getStats(u);
    st.quizzes++;
    if (perfect) st.perfects++;
    if (s.mode === 'daily') st.dailies++;
    if (s.mode === 'survival') st.survivalBest = Math.max(st.survivalBest, s.correct);
    if (s.mode === 'blitz') st.blitzBest = Math.max(st.blitzBest, s.correct);
    if (h >= 23 || h < 4) st.nightOwl = (st.nightOwl || 0) + 1;
    if (h >= 5 && h < 7) st.earlyBird = (st.earlyBird || 0) + 1;
    u.stats = st;
    await saveAccount(u);

    await saveAttempt({
      id: s.attemptId,
      userId: u.id,
      mode: s.mode,
      label: s.label,
      total: s.answered,
      correct: s.correct,
      xp: s.xp,
      coins: s.coins + bonusCoins,
      maxCombo: s.maxCombo,
      durationMs: now - s.startedAt,
      day: dayKey(),
      createdAt: s.startedAt,
    });
  } else {
    await deleteAttempt(s.attemptId);
  }

  const achievements = s.answered > 0 ? await evaluateAchievements(u.id) : [];
  const fresh = (await getAccount(u.id)) || u;
  const after = levelInfo(fresh.xp);

  s.summary = {
    sessionId: s.id,
    mode: s.mode,
    label: s.label,
    answered: s.answered,
    correct: s.correct,
    accuracy: s.answered ? s.correct / s.answered : 0,
    xp: s.xp,
    coins: s.coins + bonusCoins,
    bonusCoins,
    perfect,
    maxCombo: s.maxCombo,
    durationMs: now - s.startedAt,
    streak: effectiveStreak(fresh),
    level: after,
    leveledUp: after.level > before.level,
    totals: { xp: fresh.xp, coins: fresh.coins },
    achievements,
    anonymous: false,
    ...mockMetrics,
    review: s.log.map((l) => ({ ...l, question: revealQ(byId.get(l.questionId)!) })),
  };
  return s.summary;
}

// ---------- Vault (Starred Questions on Phone) ----------
function toVaultItem(r: LocalVaultRow): VaultItem {
  let q: RevealedQuestion | null = null;
  try {
    q = JSON.parse(r.snapshot) as RevealedQuestion;
  } catch {
    q = null;
  }
  return {
    questionId: r.questionId,
    question: q,
    section: r.section,
    difficulty: r.difficulty,
    type: r.type,
    note: r.note,
    mastered: Boolean(r.mastered),
    attempts: r.attempts,
    correct: r.correct,
    savedAt: r.savedAt,
    nextReviewAt: r.nextReviewAt ?? r.savedAt,
  };
}

export async function listVault(
  o: { section?: SectionKey; difficulty?: Difficulty; type?: string; mastered?: '0' | '1' | 'due'; limit?: number; offset?: number } = {},
) {
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in or create a local profile to use Vault');
  const allRows = await getVaultRows(u.id);
  const now = Date.now();
  const isDue = (r: LocalVaultRow) => r.mastered === 0 && (r.nextReviewAt ?? r.savedAt) <= now;
  const filtered = allRows
    .filter((r) => {
      if (o.section && r.section !== o.section) return false;
      if (o.difficulty && r.difficulty !== o.difficulty) return false;
      if (o.type && r.type !== o.type) return false;
      if (o.mastered === 'due' && !isDue(r)) return false;
      if (o.mastered === '1' && r.mastered !== 1) return false;
      if (o.mastered === '0' && r.mastered !== 0) return false;
      return true;
    })
    .sort((a, b) => (o.mastered === 'due' ? (a.nextReviewAt ?? a.savedAt) - (b.nextReviewAt ?? b.savedAt) : b.savedAt - a.savedAt));
  const limit = o.limit ?? 50;
  const offset = o.offset ?? 0;
  return {
    items: filtered.slice(offset, offset + limit).map(toVaultItem),
    total: allRows.length,
    mastered: allRows.filter((r) => r.mastered === 1).length,
    due: allRows.filter(isDue).length,
  };
}

function findQuestionAnywhere(qid: string): EngineQuestion | null {
  for (const s of quizSessions.values()) {
    const found = s.questions.find((q) => q.id === qid);
    if (found) return found;
  }
  const live = liveQuestions.find((q) => q.id === qid);
  if (live) return live;
  for (const b of dateArchiveCache.values()) {
    const found = b.questions.find((q) => q.id === qid);
    if (found) return found;
  }
  return null;
}

export async function saveToVault(questionId: string, note = ''): Promise<{ ok: true; achievements: Achievement[] }> {
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in or create a local profile to save questions');
  for (const s of quizSessions.values()) {
    if (s.userId === u.id && !s.finished) {
      const cur = s.questions[s.index];
      if ((s.phase === 'question' && cur?.id === questionId) || s.questions.slice(s.index + 1).some((x) => x.id === questionId)) {
        throw new Error('Answer the question first, then save it to your Vault');
      }
    }
  }
  const q = findQuestionAnywhere(questionId);
  if (!q) throw new Error('Question not found');

  const existing = await getVaultRows(u.id);
  if (existing.some((x) => x.questionId === q.id)) {
    return { ok: true, achievements: [] };
  }
  await upsertVaultRow({
    userId: u.id,
    questionId: q.id,
    snapshot: JSON.stringify(revealQ(q)),
    section: q.section,
    difficulty: q.difficulty,
    type: q.type,
    note: note.slice(0, 500),
    mastered: 0,
    attempts: 0,
    correct: 0,
    savedAt: Date.now(),
    nextReviewAt: Date.now(),
  });
  return { ok: true, achievements: await evaluateAchievements(u.id) };
}

export async function saveArticleQuestionsToVault(articleId: string): Promise<{ ok: true; added: number; achievements: Achievement[] }> {
  await initLocalApp();
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in or create a local profile to save questions');

  const artQsMap = new Map<string, EngineQuestion>();
  for (const q of liveQuestions) {
    if (q.articleId === articleId) artQsMap.set(q.id, q);
  }
  const hist = findDateArchiveForArticle(articleId);
  if (hist) {
    for (const q of hist.bundle.questions) {
      if (q.articleId === articleId) artQsMap.set(q.id, q);
    }
  }
  const qs = [...artQsMap.values()].slice(0, 15);
  if (!qs.length) throw new Error('No quiz questions available for this story yet');

  const existing = new Set((await getVaultRows(u.id)).map((r) => r.questionId));
  const now = Date.now();
  let added = 0;
  for (const q of qs) {
    if (existing.has(q.id)) continue;
    await upsertVaultRow({
      userId: u.id,
      questionId: q.id,
      snapshot: JSON.stringify(revealQ(q)),
      section: q.section,
      difficulty: q.difficulty,
      type: q.type,
      note: '',
      mastered: 0,
      attempts: 0,
      correct: 0,
      savedAt: now,
      nextReviewAt: now,
    });
    added++;
  }
  const achievements = added > 0 ? await evaluateAchievements(u.id) : [];
  return { ok: true, added, achievements };
}

export async function updateVault(qid: string, patch: { note?: string; mastered?: boolean }): Promise<{ ok: true; achievements: Achievement[] }> {
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in required');
  const rows = await getVaultRows(u.id);
  const row = rows.find((r) => r.questionId === qid);
  if (!row) throw new Error('Not in your Vault');
  if (patch.note !== undefined) row.note = patch.note.slice(0, 500);
  if (patch.mastered !== undefined) row.mastered = patch.mastered ? 1 : 0;
  await upsertVaultRow(row);
  return { ok: true, achievements: await evaluateAchievements(u.id) };
}

export async function removeFromVault(qid: string): Promise<{ ok: true }> {
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in required');
  await deleteVaultRow(u.id, qid);
  return { ok: true };
}

function toStarredNewsItem(r: LocalStarredNewsRow): StarredNewsItem | null {
  try {
    const parsed = JSON.parse(r.snapshot) as { article?: EngineArticle; questionCount?: number };
    const a = parsed.article;
    if (!a?.id) return null;
    return {
      articleId: r.articleId,
      section: r.section,
      source: r.source,
      title: a.title,
      tldr: a.summary?.tldr || '',
      description: a.description || '',
      bullets: a.summary?.points || [],
      keywords: (a.keywords || []).slice(0, 6).map((k) => k.text),
      link: a.link || null,
      publishedAt: a.publishedAt,
      questionCount: Number(parsed.questionCount || 0),
      note: r.note,
      savedAt: r.savedAt,
    };
  } catch {
    return null;
  }
}

export async function listStarredNewsIds(): Promise<string[]> {
  await initLocalApp();
  const u = await getActiveAccount();
  if (!u) return [];
  const rows = await getStarredNewsRows(u.id);
  return rows.map((r) => r.articleId);
}

export async function listStarredNews(o: { section?: SectionKey; q?: string } = {}): Promise<{ items: StarredNewsItem[]; total: number }> {
  await initLocalApp();
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in or create a local profile to view starred news');
  const rows = await getStarredNewsRows(u.id);
  const items = rows.map(toStarredNewsItem).filter((x): x is StarredNewsItem => Boolean(x));
  const needle = o.q?.trim().toLowerCase() || '';
  const filtered = items.filter((item) => {
    if (o.section && item.section !== o.section) return false;
    if (needle && !`${item.title} ${item.tldr} ${item.description} ${item.note} ${item.keywords.join(' ')}`.toLowerCase().includes(needle)) {
      return false;
    }
    return true;
  });
  return { items: filtered, total: items.length };
}

export async function starNewsToVault(articleId: string, note = ''): Promise<{ ok: true; starred: true; achievements: Achievement[] }> {
  await initLocalApp();
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in or create a local profile to star news');
  const live = liveArticles.find((x) => x.id === articleId);
  const hist = !live ? findDateArchiveForArticle(articleId) : null;
  const article = live || hist?.article || null;
  if (!article) throw new Error('Story not found');
  const poolQuestions = hist ? hist.bundle.questions : liveQuestions;
  const questionCount = poolQuestions.filter((q) => q.articleId === article.id).length;

  const existing = (await getStarredNewsRows(u.id)).find((r) => r.articleId === articleId);
  if (existing) {
    return { ok: true, starred: true, achievements: [] };
  }
  await upsertStarredNewsRow({
    userId: u.id,
    articleId: article.id,
    snapshot: JSON.stringify({ article, questionCount }),
    section: article.section,
    source: article.source,
    note: note.slice(0, 500),
    savedAt: Date.now(),
  });
  return { ok: true, starred: true, achievements: await evaluateAchievements(u.id) };
}

export async function unstarNewsFromVault(articleId: string): Promise<{ ok: true; starred: false }> {
  await initLocalApp();
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in required');
  await deleteStarredNewsRow(u.id, articleId);
  return { ok: true, starred: false };
}

export async function toggleStarNewsToVault(
  articleId: string,
): Promise<{ ok: true; starred: boolean; achievements: Achievement[] }> {
  await initLocalApp();
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in or create a local profile to star news');
  const rows = await getStarredNewsRows(u.id);
  if (rows.some((r) => r.articleId === articleId)) {
    await deleteStarredNewsRow(u.id, articleId);
    return { ok: true, starred: false, achievements: [] };
  }
  return starNewsToVault(articleId);
}

export async function updateStarredNews(articleId: string, patch: { note?: string }): Promise<{ ok: true }> {
  await initLocalApp();
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in required');
  const rows = await getStarredNewsRows(u.id);
  const row = rows.find((r) => r.articleId === articleId);
  if (!row) throw new Error('Starred story not found in Vault');
  if (patch.note !== undefined) row.note = patch.note.slice(0, 500);
  await upsertStarredNewsRow(row);
  return { ok: true };
}

export async function exportStarredNewsFile(format: 'pdf' | 'json'): Promise<void> {
  await initLocalApp();
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in required');
  const { items } = await listStarredNews();
  const stamp = dayKey();
  if (format === 'pdf') {
    const b64 = buildStarredNewsPdfBase64(items);
    await exportBinaryFile(`newsquest-starred-news-${stamp}.pdf`, b64, 'application/pdf');
    return;
  }
  await exportTextFile(
    `newsquest-starred-news-${stamp}.json`,
    JSON.stringify({ exportedAt: new Date().toISOString(), items }, null, 2),
    'application/json',
  );
}

const csvCell = (v: unknown) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export async function exportVaultFile(format: 'csv' | 'json' | 'pdf'): Promise<void> {
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in required');
  const items = (await getVaultRows(u.id)).map(toVaultItem);
  const stamp = dayKey();
  if (format === 'pdf') {
    const b64 = buildVaultPdfBase64(items, QUESTION_TYPES);
    await exportBinaryFile(`newsquest-vault-${stamp}.pdf`, b64, 'application/pdf');
    return;
  }
  if (format === 'json') {
    await exportTextFile(`newsquest-vault-${stamp}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), items }, null, 2), 'application/json');
    return;
  }
  const header = ['Section', 'Type', 'Difficulty', 'Question', 'Statements', 'Option A', 'Option B', 'Option C', 'Option D', 'Answer', 'Explanation', 'Source', 'Note', 'Mastered'];
  const lines = [header.map(csvCell).join(',')];
  for (const it of items) {
    const q = it.question;
    const opts = q?.options || [];
    lines.push(
      [
        SECTIONS[it.section]?.label || it.section,
        (QUESTION_TYPES as Record<string, string>)[it.type] || it.type,
        it.difficulty,
        q?.prompt,
        (q?.statements || []).map((s, i) => `${i + 1}. ${s}`).join(' | '),
        opts[0],
        opts[1],
        opts[2],
        opts[3],
        q ? opts[q.answer] : '',
        q?.explanation,
        q?.source?.headline,
        it.note,
        it.mastered ? 'yes' : 'no',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  await exportTextFile(`newsquest-vault-${stamp}.csv`, `\uFEFF${lines.join('\r\n')}`, 'text/csv;charset=utf-8');
}

// ---------- Profile ----------
export async function getLocalProfile(): Promise<Profile> {
  const u = await getActiveAccount();
  if (!u) throw new Error('Sign in required');
  const [answers, attempts, unlockedRows, vaultRows, starredRows, readRows] = await Promise.all([
    getAnswers(u.id),
    getAttempts(u.id),
    getAchievements(u.id),
    getVaultRows(u.id),
    getStarredNewsRows(u.id),
    getReads(u.id),
  ]);

  const st = getStats(u);
  const bySection = Object.entries(st.sectionStats || {}).map(([section, v]) => ({
    section: section as SectionKey,
    total: v.total || 0,
    correct: v.correct || 0,
  }));
  const byType = Object.entries(st.typeStats || {}).map(([type, v]) => ({
    type,
    total: v.total || 0,
    correct: v.correct || 0,
  }));
  const byDifficulty = Object.entries(st.diffStats || {}).map(([difficulty, v]) => ({
    difficulty: difficulty as Difficulty,
    total: v.total || 0,
    correct: v.correct || 0,
  }));

  const heatmapMap = new Map<string, { day: string; n: number; correct: number }>();
  for (const a of answers) {
    const cur = heatmapMap.get(a.day) || { day: a.day, n: 0, correct: 0 };
    cur.n++;
    if (a.correct) cur.correct++;
    heatmapMap.set(a.day, cur);
  }

  const unlocked = new Map(unlockedRows.map((r) => [r.achievementId, r.unlockedAt]));
  const achievements: Achievement[] = ACHIEVEMENTS.map((a) => ({
    id: a.id,
    name: a.name,
    desc: a.desc,
    icon: a.icon,
    tier: a.tier,
    reward: a.reward,
    unlockedAt: unlocked.get(a.id) || null,
  }));

  const savedRecent = vaultRows.slice(0, 5).map((r) => {
    let prompt = '';
    try {
      prompt = (JSON.parse(r.snapshot) as RevealedQuestion).prompt || '';
    } catch {}
    return { questionId: r.questionId, prompt, section: r.section, mastered: Boolean(r.mastered), savedAt: r.savedAt };
  });

  return {
    user: toPublicUser(u),
    bySection,
    byType,
    byDifficulty,
    heatmap: [...heatmapMap.values()],
    recent: attempts.slice(0, 12).map((a) => ({
      id: a.id,
      mode: a.mode,
      label: a.label,
      total: a.total,
      correct: a.correct,
      xp: a.xp,
      coins: a.coins,
      maxCombo: a.maxCombo,
      durationMs: a.durationMs,
      createdAt: a.createdAt,
    })),
    achievements,
    vault: {
      total: vaultRows.length,
      mastered: vaultRows.filter((r) => r.mastered === 1).length,
      starredTotal: starredRows.length,
      recent: savedRecent,
    },
    reads: Math.max(st.reads || 0, readRows.length),
    avatars: AVATARS,
  };
}
