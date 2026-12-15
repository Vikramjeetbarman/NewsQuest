import {
  aiEnhanceArticle,
  answerLocalQuestion,
  applyLocalPowerup,
  deepReadArticle,
  deleteLocalAccount,
  ensureInstantLocalProfile,
  exportCurrentBackup,
  exportStarredNewsFile,
  exportVaultFile,
  fetchNewsByDate,
  finishLocalQuiz,
  getAutoSaveWrong,
  hasFetchedDateArchive,
  setAutoSaveWrong,
  getAccountProfiles,
  getArticleDetail,
  getAvailableNewsDates,
  getCatalog,
  getCurrentUser,
  getDailyStatus,
  getDigest,
  getLocalProfile,
  getMeta,
  getNews,
  getSourcesInfo,
  getTicker,
  getTrending,
  importBackupJson,
  listStarredNews,
  listStarredNewsIds,
  listVault,
  loginLocalAccount,
  logoutLocalAccount,
  markArticleRead,
  nextLocalQuestion,
  registerLocalAccount,
  removeFromVault,
  saveArticleQuestionsToVault,
  saveToVault,
  starNewsToVault,
  toggleStarNewsToVault,
  unstarNewsFromVault,
  updateStarredNews,
  setConfiguredApiBase,
  startLocalQuiz,
  switchLocalAccount,
  syncWithServer,
  updateLocalProfile,
  updateVault,
  type LocalAccountSummary,
} from './localApp';
import type {
  Difficulty,
  ExamPreset,
  ModeKey,
  PowerupKey,
  SectionKey,
  SourceKey,
  User,
} from './types';

export type { LocalAccountSummary };

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function invalidateClientCache(_prefix?: string) {}

interface RequestOptions {
  signal?: AbortSignal;
  ttlMs?: number;
  bypassCache?: boolean;
}

export const api = {
  me: (_opts?: RequestOptions) => getCurrentUser().then((user) => ({ user })),
  ensureProfile: () => ensureInstantLocalProfile().then((user) => ({ user })),
  profiles: () => getAccountProfiles(),
  login: (username: string, password: string) => loginLocalAccount(username, password).then((user) => ({ user })),
  register: (username: string, password: string, displayName?: string) =>
    registerLocalAccount(username, password, displayName).then((user) => ({ user })),
  switchAccount: (accountId: string, password = '') => switchLocalAccount(accountId, password).then((user) => ({ user })),
  logout: () => logoutLocalAccount().then(() => ({ ok: true as const })),
  deleteAccount: (accountId?: string) => deleteLocalAccount(accountId).then(() => ({ ok: true as const })),
  exportBackup: () => exportCurrentBackup(),
  importBackup: (jsonText: string) => importBackupJson(jsonText).then((user) => ({ user })),

  meta: (_opts?: RequestOptions) => getMeta(),
  newsDates: (section?: SectionKey) => getAvailableNewsDates(section),
  hasFetchedDate: (day: string) => hasFetchedDateArchive(day),
  fetchNewsByDate: (day: string) => fetchNewsByDate(day),
  news: (o: { section?: SectionKey; source?: SourceKey; q?: string; day?: string; limit?: number; offset?: number } = {}, _opts?: RequestOptions) =>
    getNews(o),
  ticker: (_opts?: RequestOptions) => getTicker(),
  trending: (_opts?: RequestOptions) => getTrending(),
  digest: (section: SectionKey | 'all', _opts?: RequestOptions, day?: string) => getDigest(section, day),
  article: (id: string, _opts?: RequestOptions) => getArticleDetail(id),
  markRead: (id: string) => markArticleRead(id),
  deepRead: (id: string) => deepReadArticle(id),
  aiEnhance: (id: string) => aiEnhanceArticle(id),
  sources: (_opts?: RequestOptions) => getSourcesInfo(),
  refresh: () => syncWithServer(true),
  sync: () => syncWithServer(false),
  setServerUrl: (url: string | null) => setConfiguredApiBase(url).then(() => syncWithServer(false)),

  catalog: (_opts?: RequestOptions) => getCatalog(),
  daily: (_opts?: RequestOptions) => getDailyStatus(),
  startQuiz: (o: {
    mode: ModeKey;
    sections?: SectionKey[];
    difficulties?: Difficulty[];
    types?: string[];
    count?: number;
    articleId?: string;
    day?: string;
    questionIds?: string[];
    examPreset?: ExamPreset;
  }) => startLocalQuiz(o),
  answer: (sid: string, questionId: string, choice: number) => answerLocalQuestion(sid, questionId, choice),
  next: (sid: string) => nextLocalQuestion(sid),
  powerup: (sid: string, type: PowerupKey) => applyLocalPowerup(sid, type),
  finish: (sid: string) => finishLocalQuiz(sid),

  vault: (
    o: { section?: SectionKey; difficulty?: Difficulty; type?: string; mastered?: '0' | '1' | 'due'; limit?: number; offset?: number } = {},
    _opts?: RequestOptions,
  ) => listVault(o),
  autoSaveWrong: () => getAutoSaveWrong(),
  setAutoSaveWrong: (enabled: boolean) => setAutoSaveWrong(enabled),
  saveArticleQuestions: (articleId: string) => saveArticleQuestionsToVault(articleId),
  save: (questionId: string, note?: string) => saveToVault(questionId, note),
  updateSaved: (qid: string, patch: { note?: string; mastered?: boolean }) => updateVault(qid, patch),
  unsave: (qid: string) => removeFromVault(qid),
  exportVault: (format: 'csv' | 'json' | 'pdf') => exportVaultFile(format),
  starredNews: (o: { section?: SectionKey; q?: string } = {}) => listStarredNews(o),
  starredNewsIds: () => listStarredNewsIds(),
  starNews: (articleId: string, note?: string) => starNewsToVault(articleId, note),
  unstarNews: (articleId: string) => unstarNewsFromVault(articleId),
  toggleStarNews: (articleId: string) => toggleStarNewsToVault(articleId),
  updateStarredNews: (articleId: string, patch: { note?: string }) => updateStarredNews(articleId, patch),
  exportStarredNews: (format: 'pdf' | 'json') => exportStarredNewsFile(format),

  profile: (_opts?: RequestOptions) => getLocalProfile(),
  updateProfile: (patch: { displayName?: string; avatar?: string }): Promise<{ user: User }> =>
    updateLocalProfile(patch).then((user) => ({ user })),
};
