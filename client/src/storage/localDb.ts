import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection, type capSQLiteSet } from '@capacitor-community/sqlite';
import type { EngineArticle, EngineQuestion } from '../engine/demoRunner';
import type { Difficulty, ModeKey, SectionKey, SourceKey, UserStats } from '../lib/types';

export interface LocalAccount {
  id: string;
  username: string;
  displayName: string;
  pinHash: string | null;
  avatar: string;
  xp: number;
  coins: number;
  streak: number;
  bestStreak: number;
  lastActiveDay: string | null;
  stats: UserStats;
  createdAt: number;
}

export interface LocalAnswer {
  id: string;
  userId: string;
  questionId: string;
  section: SectionKey;
  difficulty: Difficulty;
  type: string;
  correct: number;
  timeMs: number;
  day: string;
  createdAt: number;
}

export interface LocalAttempt {
  id: string;
  userId: string;
  mode: ModeKey;
  label: string;
  total: number;
  correct: number;
  xp: number;
  coins: number;
  maxCombo: number;
  durationMs: number;
  day: string;
  createdAt: number;
}

export interface LocalVaultRow {
  userId: string;
  questionId: string;
  snapshot: string;
  section: SectionKey;
  difficulty: Difficulty;
  type: string;
  note: string;
  mastered: number;
  attempts: number;
  correct: number;
  savedAt: number;
  nextReviewAt?: number;
}

export interface LocalAchievementRow {
  userId: string;
  achievementId: string;
  unlockedAt: number;
}

export interface LocalReadRow {
  userId: string;
  articleId: string;
  readAt: number;
}

export interface LocalDailyRow {
  userId: string;
  day: string;
  correct: number;
  total: number;
}

export interface LocalStarredNewsRow {
  userId: string;
  articleId: string;
  snapshot: string;
  section: SectionKey;
  source: SourceKey;
  note: string;
  savedAt: number;
}

export interface AccountBackupPayload {
  format: 'newsquest-account-backup-v1';
  exportedAt: string;
  account: LocalAccount;
  answers: LocalAnswer[];
  attempts: LocalAttempt[];
  vault: LocalVaultRow[];
  starredNews?: LocalStarredNewsRow[];
  achievements: LocalAchievementRow[];
  reads: LocalReadRow[];
  dailies: LocalDailyRow[];
}

const SQL_SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS accounts (
  id              TEXT PRIMARY KEY,
  username        TEXT NOT NULL UNIQUE,
  display_name    TEXT NOT NULL,
  pin_hash        TEXT,
  avatar          TEXT NOT NULL DEFAULT '🦉',
  xp              INTEGER NOT NULL DEFAULT 0,
  coins           INTEGER NOT NULL DEFAULT 50,
  streak          INTEGER NOT NULL DEFAULT 0,
  best_streak     INTEGER NOT NULL DEFAULT 0,
  last_active_day TEXT,
  stats           TEXT NOT NULL DEFAULT '{}',
  created_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS answers (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  section     TEXT NOT NULL,
  difficulty  TEXT NOT NULL,
  type        TEXT NOT NULL,
  correct     INTEGER NOT NULL,
  time_ms     INTEGER NOT NULL,
  day         TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_answers_user ON answers(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS attempts (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  mode        TEXT NOT NULL,
  label       TEXT NOT NULL,
  total       INTEGER NOT NULL,
  correct     INTEGER NOT NULL,
  xp          INTEGER NOT NULL,
  coins       INTEGER NOT NULL,
  max_combo   INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  day         TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attempts_user ON attempts(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS vault (
  user_id     TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  snapshot    TEXT NOT NULL,
  section     TEXT NOT NULL,
  difficulty  TEXT NOT NULL,
  type        TEXT NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  mastered    INTEGER NOT NULL DEFAULT 0,
  attempts     INTEGER NOT NULL DEFAULT 0,
  correct      INTEGER NOT NULL DEFAULT 0,
  saved_at     INTEGER NOT NULL,
  next_review_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, question_id)
);
CREATE INDEX IF NOT EXISTS idx_vault_user ON vault(user_id, saved_at DESC);

CREATE TABLE IF NOT EXISTS achievements (
  user_id        TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL,
  unlocked_at    INTEGER NOT NULL,
  PRIMARY KEY (user_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS reads (
  user_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  article_id TEXT NOT NULL,
  read_at    INTEGER NOT NULL,
  PRIMARY KEY (user_id, article_id)
);

CREATE TABLE IF NOT EXISTS dailies (
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day     TEXT NOT NULL,
  correct INTEGER NOT NULL,
  total   INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);

CREATE TABLE IF NOT EXISTS starred_news (
  user_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  article_id TEXT NOT NULL,
  snapshot   TEXT NOT NULL,
  section    TEXT NOT NULL,
  source     TEXT NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  saved_at   INTEGER NOT NULL,
  PRIMARY KEY (user_id, article_id)
);
CREATE INDEX IF NOT EXISTS idx_starred_news_user ON starred_news(user_id, saved_at DESC);

CREATE TABLE IF NOT EXISTS cached_articles (
  id           TEXT PRIMARY KEY,
  published_at INTEGER NOT NULL,
  data         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cached_questions (
  id         TEXT PRIMARY KEY,
  article_id TEXT NOT NULL,
  data       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cq_article ON cached_questions(article_id);

CREATE TABLE IF NOT EXISTS kv (
  k TEXT PRIMARY KEY,
  v TEXT
);
`;

// ---------- SQLite (Capacitor Android) ----------
const sqliteConn = new SQLiteConnection(CapacitorSQLite);
let nativeDb: SQLiteDBConnection | null = null;

async function openNativeDb(): Promise<SQLiteDBConnection> {
  if (nativeDb) return nativeDb;
  const isConn = await sqliteConn.isConnection('newsquest', false);
  const db = isConn.result
    ? await sqliteConn.retrieveConnection('newsquest', false)
    : await sqliteConn.createConnection('newsquest', false, 'no-encryption', 1, false);
  await db.open();
  await db.execute(SQL_SCHEMA);
  try {
    await db.execute('ALTER TABLE vault ADD COLUMN next_review_at INTEGER NOT NULL DEFAULT 0;');
  } catch {}
  nativeDb = db;
  return db;
}

// ---------- IndexedDB (Web fallback) ----------
const IDB_NAME = 'newsquest_local_v1';
const IDB_STORES = [
  'accounts',
  'answers',
  'attempts',
  'vault',
  'starred_news',
  'achievements',
  'reads',
  'dailies',
  'cached_articles',
  'cached_questions',
  'kv',
] as const;

type StoreName = (typeof IDB_STORES)[number];
let idbInstance: IDBDatabase | null = null;

function openIdb(): Promise<IDBDatabase> {
  if (idbInstance) return Promise.resolve(idbInstance);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of IDB_STORES) {
        if (!db.objectStoreNames.contains(s)) {
          if (s === 'kv') db.createObjectStore(s, { keyPath: 'k' });
          else if (s === 'vault' || s === 'starred_news' || s === 'achievements' || s === 'reads' || s === 'dailies') {
            db.createObjectStore(s, { keyPath: '_pk' });
          } else {
            db.createObjectStore(s, { keyPath: 'id' });
          }
        }
      }
    };
    req.onsuccess = () => {
      idbInstance = req.result;
      resolve(idbInstance);
    };
    req.onerror = () => reject(req.error);
  });
}

async function idbAll<T>(store: StoreName): Promise<T[]> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(store: StoreName, value: unknown): Promise<void> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(store: StoreName, key: IDBValidKey): Promise<void> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbClear(store: StoreName): Promise<void> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------- Unified Driver ----------
const isNative = () => Capacitor.isNativePlatform();
let initPromise: Promise<void> | null = null;

export function ensureLocalDb(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    if (isNative()) await openNativeDb();
    else await openIdb();
  })();
  return initPromise;
}

function rowToAccount(r: Record<string, unknown>): LocalAccount {
  let stats: UserStats;
  try {
    stats = JSON.parse(String(r.stats || '{}')) as UserStats;
  } catch {
    stats = {} as UserStats;
  }
  return {
    id: String(r.id),
    username: String(r.username),
    displayName: String(r.display_name),
    pinHash: r.pin_hash ? String(r.pin_hash) : null,
    avatar: String(r.avatar || '🦉'),
    xp: Number(r.xp || 0),
    coins: Number(r.coins ?? 50),
    streak: Number(r.streak || 0),
    bestStreak: Number(r.best_streak || 0),
    lastActiveDay: r.last_active_day ? String(r.last_active_day) : null,
    stats,
    createdAt: Number(r.created_at || Date.now()),
  };
}

export async function getSetting(key: string): Promise<string | null> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const res = await db.query('SELECT v FROM kv WHERE k = ?', [key]);
    return res.values?.[0]?.v ?? null;
  }
  const rows = await idbAll<{ k: string; v: string }>('kv');
  return rows.find((r) => r.k === key)?.v ?? null;
}

export async function setSetting(key: string, value: string | null): Promise<void> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    if (value === null) await db.run('DELETE FROM kv WHERE k = ?', [key]);
    else await db.run('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', [key, value]);
    return;
  }
  if (value === null) await idbDelete('kv', key);
  else await idbPut('kv', { k: key, v: value });
}

export async function listAccounts(): Promise<LocalAccount[]> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const res = await db.query('SELECT * FROM accounts ORDER BY created_at ASC');
    return (res.values || []).map(rowToAccount);
  }
  const rows = await idbAll<LocalAccount>('accounts');
  return rows.sort((a, b) => a.createdAt - b.createdAt);
}

export async function getAccount(id: string): Promise<LocalAccount | null> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const res = await db.query('SELECT * FROM accounts WHERE id = ?', [id]);
    return res.values?.[0] ? rowToAccount(res.values[0]) : null;
  }
  const rows = await idbAll<LocalAccount>('accounts');
  return rows.find((a) => a.id === id) || null;
}

export async function findAccountByUsername(username: string): Promise<LocalAccount | null> {
  const lower = username.trim().toLowerCase();
  const all = await listAccounts();
  return all.find((a) => a.username.toLowerCase() === lower) || null;
}

export async function saveAccount(a: LocalAccount): Promise<void> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    await db.run(
      `INSERT INTO accounts (id, username, display_name, pin_hash, avatar, xp, coins, streak, best_streak, last_active_day, stats, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         username=excluded.username, display_name=excluded.display_name, pin_hash=excluded.pin_hash,
         avatar=excluded.avatar, xp=excluded.xp, coins=excluded.coins, streak=excluded.streak,
         best_streak=excluded.best_streak, last_active_day=excluded.last_active_day, stats=excluded.stats`,
      [
        a.id,
        a.username,
        a.displayName,
        a.pinHash,
        a.avatar,
        a.xp,
        a.coins,
        a.streak,
        a.bestStreak,
        a.lastActiveDay,
        JSON.stringify(a.stats),
        a.createdAt,
      ],
    );
    return;
  }
  await idbPut('accounts', a);
}

export async function deleteAccountData(userId: string): Promise<void> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    await db.run('DELETE FROM accounts WHERE id = ?', [userId]);
    return;
  }
  await idbDelete('accounts', userId);
  for (const row of await idbAll<LocalAnswer>('answers')) if (row.userId === userId) await idbDelete('answers', row.id);
  for (const row of await idbAll<LocalAttempt>('attempts')) if (row.userId === userId) await idbDelete('attempts', row.id);
  for (const row of await idbAll<LocalVaultRow & { _pk: string }>('vault')) if (row.userId === userId) await idbDelete('vault', row._pk);
  for (const row of await idbAll<LocalStarredNewsRow & { _pk: string }>('starred_news')) {
    if (row.userId === userId) await idbDelete('starred_news', row._pk);
  }
  for (const row of await idbAll<LocalAchievementRow & { _pk: string }>('achievements')) if (row.userId === userId) await idbDelete('achievements', row._pk);
  for (const row of await idbAll<LocalReadRow & { _pk: string }>('reads')) if (row.userId === userId) await idbDelete('reads', row._pk);
  for (const row of await idbAll<LocalDailyRow & { _pk: string }>('dailies')) if (row.userId === userId) await idbDelete('dailies', row._pk);
}

export async function addAnswer(a: LocalAnswer): Promise<void> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    await db.run(
      `INSERT INTO answers (id, user_id, question_id, section, difficulty, type, correct, time_ms, day, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [a.id, a.userId, a.questionId, a.section, a.difficulty, a.type, a.correct, a.timeMs, a.day, a.createdAt],
    );
    return;
  }
  await idbPut('answers', a);
}

export async function getAnswers(userId: string): Promise<LocalAnswer[]> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const res = await db.query('SELECT * FROM answers WHERE user_id = ? ORDER BY created_at DESC', [userId]);
    return (res.values || []).map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      questionId: String(r.question_id),
      section: r.section as SectionKey,
      difficulty: r.difficulty as Difficulty,
      type: String(r.type),
      correct: Number(r.correct),
      timeMs: Number(r.time_ms),
      day: String(r.day),
      createdAt: Number(r.created_at),
    }));
  }
  return (await idbAll<LocalAnswer>('answers')).filter((r) => r.userId === userId).sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveAttempt(a: LocalAttempt): Promise<void> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    await db.run(
      `INSERT INTO attempts (id, user_id, mode, label, total, correct, xp, coins, max_combo, duration_ms, day, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         total=excluded.total, correct=excluded.correct, xp=excluded.xp, coins=excluded.coins,
         max_combo=excluded.max_combo, duration_ms=excluded.duration_ms`,
      [a.id, a.userId, a.mode, a.label, a.total, a.correct, a.xp, a.coins, a.maxCombo, a.durationMs, a.day, a.createdAt],
    );
    return;
  }
  await idbPut('attempts', a);
}

export async function deleteAttempt(id: string): Promise<void> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    await db.run('DELETE FROM attempts WHERE id = ?', [id]);
    return;
  }
  await idbDelete('attempts', id);
}

export async function getAttempts(userId: string): Promise<LocalAttempt[]> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const res = await db.query('SELECT * FROM attempts WHERE user_id = ? AND total > 0 ORDER BY created_at DESC', [userId]);
    return (res.values || []).map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      mode: r.mode as ModeKey,
      label: String(r.label),
      total: Number(r.total),
      correct: Number(r.correct),
      xp: Number(r.xp),
      coins: Number(r.coins),
      maxCombo: Number(r.max_combo),
      durationMs: Number(r.duration_ms),
      day: String(r.day),
      createdAt: Number(r.created_at),
    }));
  }
  return (await idbAll<LocalAttempt>('attempts'))
    .filter((r) => r.userId === userId && r.total > 0)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function getVaultRows(userId: string): Promise<LocalVaultRow[]> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const res = await db.query('SELECT * FROM vault WHERE user_id = ? ORDER BY saved_at DESC', [userId]);
    return (res.values || []).map((r) => ({
      userId: String(r.user_id),
      questionId: String(r.question_id),
      snapshot: String(r.snapshot),
      section: r.section as SectionKey,
      difficulty: r.difficulty as Difficulty,
      type: String(r.type),
      note: String(r.note || ''),
      mastered: Number(r.mastered || 0),
      attempts: Number(r.attempts || 0),
      correct: Number(r.correct || 0),
      savedAt: Number(r.saved_at),
      nextReviewAt: Number(r.next_review_at || r.saved_at || 0),
    }));
  }
  return (await idbAll<LocalVaultRow>('vault'))
    .filter((r) => r.userId === userId)
    .map((r) => ({ ...r, nextReviewAt: r.nextReviewAt ?? r.savedAt }))
    .sort((a, b) => b.savedAt - a.savedAt);
}

export async function upsertVaultRow(v: LocalVaultRow): Promise<void> {
  const nextReviewAt = v.nextReviewAt ?? v.savedAt;
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    await db.run(
      `INSERT INTO vault (user_id, question_id, snapshot, section, difficulty, type, note, mastered, attempts, correct, saved_at, next_review_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, question_id) DO UPDATE SET
         note=excluded.note, mastered=excluded.mastered, attempts=excluded.attempts, correct=excluded.correct, next_review_at=excluded.next_review_at`,
      [v.userId, v.questionId, v.snapshot, v.section, v.difficulty, v.type, v.note, v.mastered, v.attempts, v.correct, v.savedAt, nextReviewAt],
    );
    return;
  }
  await idbPut('vault', { ...v, nextReviewAt, _pk: `${v.userId}:${v.questionId}` });
}

export async function deleteVaultRow(userId: string, questionId: string): Promise<void> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    await db.run('DELETE FROM vault WHERE user_id = ? AND question_id = ?', [userId, questionId]);
    return;
  }
  await idbDelete('vault', `${userId}:${questionId}`);
}

export async function getStarredNewsRows(userId: string): Promise<LocalStarredNewsRow[]> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const res = await db.query('SELECT * FROM starred_news WHERE user_id = ? ORDER BY saved_at DESC', [userId]);
    return (res.values || []).map((r) => ({
      userId: String(r.user_id),
      articleId: String(r.article_id),
      snapshot: String(r.snapshot),
      section: r.section as SectionKey,
      source: r.source as SourceKey,
      note: String(r.note || ''),
      savedAt: Number(r.saved_at),
    }));
  }
  return (await idbAll<LocalStarredNewsRow>('starred_news'))
    .filter((r) => r.userId === userId)
    .sort((a, b) => b.savedAt - a.savedAt);
}

export async function upsertStarredNewsRow(row: LocalStarredNewsRow): Promise<void> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    await db.run(
      `INSERT INTO starred_news (user_id, article_id, snapshot, section, source, note, saved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, article_id) DO UPDATE SET
         snapshot=excluded.snapshot, note=excluded.note`,
      [row.userId, row.articleId, row.snapshot, row.section, row.source, row.note, row.savedAt],
    );
    return;
  }
  await idbPut('starred_news', { ...row, _pk: `${row.userId}:${row.articleId}` });
}

export async function deleteStarredNewsRow(userId: string, articleId: string): Promise<void> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    await db.run('DELETE FROM starred_news WHERE user_id = ? AND article_id = ?', [userId, articleId]);
    return;
  }
  await idbDelete('starred_news', `${userId}:${articleId}`);
}

export async function getAchievements(userId: string): Promise<LocalAchievementRow[]> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const res = await db.query('SELECT * FROM achievements WHERE user_id = ?', [userId]);
    return (res.values || []).map((r) => ({
      userId: String(r.user_id),
      achievementId: String(r.achievement_id),
      unlockedAt: Number(r.unlocked_at),
    }));
  }
  return (await idbAll<LocalAchievementRow>('achievements')).filter((r) => r.userId === userId);
}

export async function addAchievement(row: LocalAchievementRow): Promise<boolean> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const res = await db.run(
      'INSERT OR IGNORE INTO achievements (user_id, achievement_id, unlocked_at) VALUES (?, ?, ?)',
      [row.userId, row.achievementId, row.unlockedAt],
    );
    return (res.changes?.changes || 0) > 0;
  }
  const existing = await getAchievements(row.userId);
  if (existing.some((x) => x.achievementId === row.achievementId)) return false;
  await idbPut('achievements', { ...row, _pk: `${row.userId}:${row.achievementId}` });
  return true;
}

export async function getReads(userId: string): Promise<LocalReadRow[]> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const res = await db.query('SELECT * FROM reads WHERE user_id = ?', [userId]);
    return (res.values || []).map((r) => ({
      userId: String(r.user_id),
      articleId: String(r.article_id),
      readAt: Number(r.read_at),
    }));
  }
  return (await idbAll<LocalReadRow>('reads')).filter((r) => r.userId === userId);
}

export async function addRead(row: LocalReadRow): Promise<boolean> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const res = await db.run('INSERT OR IGNORE INTO reads (user_id, article_id, read_at) VALUES (?, ?, ?)', [
      row.userId,
      row.articleId,
      row.readAt,
    ]);
    return (res.changes?.changes || 0) > 0;
  }
  const existing = await getReads(row.userId);
  if (existing.some((x) => x.articleId === row.articleId)) return false;
  await idbPut('reads', { ...row, _pk: `${row.userId}:${row.articleId}` });
  return true;
}

export async function getDaily(userId: string, day: string): Promise<LocalDailyRow | null> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const res = await db.query('SELECT * FROM dailies WHERE user_id = ? AND day = ?', [userId, day]);
    const r = res.values?.[0];
    return r ? { userId: String(r.user_id), day: String(r.day), correct: Number(r.correct), total: Number(r.total) } : null;
  }
  return (await idbAll<LocalDailyRow>('dailies')).find((r) => r.userId === userId && r.day === day) || null;
}

export async function saveDaily(row: LocalDailyRow): Promise<void> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    await db.run(
      `INSERT INTO dailies (user_id, day, correct, total) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, day) DO UPDATE SET correct=excluded.correct, total=excluded.total`,
      [row.userId, row.day, row.correct, row.total],
    );
    return;
  }
  await idbPut('dailies', { ...row, _pk: `${row.userId}:${row.day}` });
}

export async function replaceLiveCache(articles: EngineArticle[], questions: EngineQuestion[]): Promise<void> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const set: capSQLiteSet[] = [
      { statement: 'DELETE FROM cached_questions', values: [] },
      { statement: 'DELETE FROM cached_articles', values: [] },
      ...articles.map((a) => ({
        statement: 'INSERT INTO cached_articles (id, published_at, data) VALUES (?, ?, ?)',
        values: [a.id, a.publishedAt, JSON.stringify(a)],
      })),
      ...questions.map((q) => ({
        statement: 'INSERT INTO cached_questions (id, article_id, data) VALUES (?, ?, ?)',
        values: [q.id, q.articleId, JSON.stringify(q)],
      })),
    ];
    await db.executeSet(set, true);
    return;
  }
  await idbClear('cached_articles');
  await idbClear('cached_questions');
  for (const a of articles) await idbPut('cached_articles', { id: a.id, publishedAt: a.publishedAt, data: a });
  for (const q of questions) await idbPut('cached_questions', { id: q.id, articleId: q.articleId, data: q });
}

export async function loadLiveCache(): Promise<{ articles: EngineArticle[]; questions: EngineQuestion[] }> {
  await ensureLocalDb();
  if (isNative()) {
    const db = await openNativeDb();
    const aRes = await db.query('SELECT data FROM cached_articles ORDER BY published_at DESC');
    const qRes = await db.query('SELECT data FROM cached_questions');
    const articles = (aRes.values || []).map((r) => JSON.parse(String(r.data)) as EngineArticle);
    const questions = (qRes.values || []).map((r) => JSON.parse(String(r.data)) as EngineQuestion);
    return { articles, questions };
  }
  const aRows = await idbAll<{ id: string; publishedAt: number; data: EngineArticle }>('cached_articles');
  const qRows = await idbAll<{ id: string; articleId: string; data: EngineQuestion }>('cached_questions');
  return {
    articles: aRows.sort((a, b) => b.publishedAt - a.publishedAt).map((r) => r.data),
    questions: qRows.map((r) => r.data),
  };
}

export async function exportAccountBackup(userId: string): Promise<AccountBackupPayload> {
  const account = await getAccount(userId);
  if (!account) throw new Error('Account not found');
  const [answers, attempts, vault, starredNews, achievements, reads] = await Promise.all([
    getAnswers(userId),
    getAttempts(userId),
    getVaultRows(userId),
    getStarredNewsRows(userId),
    getAchievements(userId),
    getReads(userId),
  ]);
  const dailies = isNative()
    ? await (async () => {
        const db = await openNativeDb();
        const res = await db.query('SELECT * FROM dailies WHERE user_id = ?', [userId]);
        return (res.values || []).map((r) => ({
          userId: String(r.user_id),
          day: String(r.day),
          correct: Number(r.correct),
          total: Number(r.total),
        }));
      })()
    : (await idbAll<LocalDailyRow>('dailies')).filter((r) => r.userId === userId);

  return {
    format: 'newsquest-account-backup-v1',
    exportedAt: new Date().toISOString(),
    account,
    answers,
    attempts,
    vault,
    starredNews,
    achievements,
    reads,
    dailies,
  };
}

export async function importAccountBackup(raw: AccountBackupPayload): Promise<LocalAccount> {
  if (raw?.format !== 'newsquest-account-backup-v1' || !raw.account?.id || !raw.account?.username) {
    throw new Error('Invalid NewsQuest backup file');
  }
  await ensureLocalDb();
  const existingByName = await findAccountByUsername(raw.account.username);
  const existingById = await getAccount(raw.account.id);
  const account = { ...raw.account };
  if ((existingByName && existingByName.id !== account.id) || existingById) {
    // Replace or rename safely if colliding
    if (existingById) {
      await deleteAccountData(existingById.id);
    } else if (existingByName) {
      account.username = `${account.username}_${Math.random().toString(36).slice(2, 5)}`.slice(0, 24);
    }
  }

  await saveAccount(account);
  for (const a of raw.answers || []) await addAnswer({ ...a, userId: account.id });
  for (const at of raw.attempts || []) await saveAttempt({ ...at, userId: account.id });
  for (const v of raw.vault || []) await upsertVaultRow({ ...v, userId: account.id });
  for (const sn of raw.starredNews || []) await upsertStarredNewsRow({ ...sn, userId: account.id });
  for (const ach of raw.achievements || []) await addAchievement({ ...ach, userId: account.id });
  for (const rd of raw.reads || []) await addRead({ ...rd, userId: account.id });
  for (const dl of raw.dailies || []) await saveDaily({ ...dl, userId: account.id });

  return account;
}
