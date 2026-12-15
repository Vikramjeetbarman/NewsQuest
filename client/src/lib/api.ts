import type {
  Achievement,
  AnswerResult,
  ArticleCard,
  ArticleResponse,
  Catalog,
  DailyStatus,
  Difficulty,
  Digest,
  FeedInfo,
  LeaderMe,
  LeaderRow,
  Meta,
  ModeKey,
  PipelineStatus,
  PowerupKey,
  PowerupResult,
  Profile,
  QuizSummary,
  QuizView,
  SectionKey,
  SourceKey,
  Trending,
  User,
  VaultItem,
} from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

interface RequestOptions {
  signal?: AbortSignal;
  ttlMs?: number;
  bypassCache?: boolean;
}

const cache = new Map<string, { data: unknown; expires: number }>();
const inflight = new Map<string, Promise<unknown>>();

export function invalidateClientCache(prefix?: string) {
  if (!prefix) {
    cache.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

async function request<T>(method: string, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
  const isGet = method === 'GET';
  const cacheKey = `${method}:${path}`;
  const now = Date.now();

  if (isGet && !options.bypassCache) {
    const cached = cache.get(cacheKey);
    if (cached && cached.expires > now) {
      return cached.data as T;
    }
    if (inflight.has(cacheKey)) {
      return inflight.get(cacheKey) as Promise<T>;
    }
  }

  const reqPromise = (async () => {
    let res: Response;
    try {
      res = await fetch(`/api${path}`, {
        method,
        credentials: 'same-origin',
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: options.signal,
      });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      throw new ApiError(0, 'Cannot reach the NewsQuest server. Is it running?');
    }

    const isJson = res.headers.get('content-type')?.includes('application/json');
    const data = isJson ? await res.json().catch(() => null) : null;

    if (!res.ok) throw new ApiError(res.status, data?.error || `Request failed (${res.status})`);

    if (isGet && options.ttlMs && options.ttlMs > 0) {
      if (cache.size > 200) cache.clear();
      cache.set(cacheKey, { data, expires: now + options.ttlMs });
    }

    return data as T;
  })();

  if (isGet && !options.bypassCache) {
    inflight.set(cacheKey, reqPromise);
    reqPromise.finally(() => inflight.delete(cacheKey));
  }

  return reqPromise;
}

const get = <T>(p: string, opts?: RequestOptions) => request<T>('GET', p, undefined, opts);
const post = <T>(p: string, b: unknown = {}, opts?: RequestOptions) => request<T>('POST', p, b, opts);

const qs = (o: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

type WithAch = { achievements: Achievement[] };

export const api = {
  me: (opts?: RequestOptions) => get<{ user: User | null }>('/auth/me', { ttlMs: 5_000, ...opts }),
  guest: () => {
    invalidateClientCache();
    return post<{ user: User }>('/auth/guest');
  },
  login: (username: string, password: string) => {
    invalidateClientCache();
    return post<{ user: User }>('/auth/login', { username, password });
  },
  register: (username: string, password: string, displayName?: string) => {
    invalidateClientCache();
    return post<{ user: User }>('/auth/register', { username, password, displayName });
  },
  logout: () => {
    invalidateClientCache();
    return post<{ ok: true }>('/auth/logout');
  },

  meta: (opts?: RequestOptions) => get<Meta>('/meta', { ttlMs: 60_000, ...opts }),
  news: (o: { section?: SectionKey; source?: SourceKey; q?: string; limit?: number; offset?: number } = {}, opts?: RequestOptions) =>
    get<{ items: ArticleCard[]; total: number }>(`/news${qs(o)}`, { ttlMs: 15_000, ...opts }),
  ticker: (opts?: RequestOptions) =>
    get<{ items: { id: string; title: string; section: SectionKey; source: SourceKey; publishedAt: number }[] }>('/news/ticker', {
      ttlMs: 30_000,
      ...opts,
    }),
  trending: (opts?: RequestOptions) => get<Trending>('/news/trending', { ttlMs: 60_000, ...opts }),
  digest: (section: SectionKey | 'all', opts?: RequestOptions) =>
    get<Digest>(`/sections/${section}/digest`, { ttlMs: 60_000, ...opts }),
  article: (id: string, opts?: RequestOptions) =>
    get<ArticleResponse>(`/articles/${encodeURIComponent(id)}`, { ttlMs: 30_000, ...opts }),
  markRead: (id: string) => post<{ ok: true } & WithAch>(`/articles/${encodeURIComponent(id)}/read`),
  deepRead: (id: string) => {
    invalidateClientCache('GET:/articles/');
    return post<{ ok: true } & WithAch>(`/articles/${encodeURIComponent(id)}/deep`);
  },
  aiEnhance: (id: string) => {
    invalidateClientCache('GET:/articles/');
    return post<{ ok: true; added: number }>(`/articles/${encodeURIComponent(id)}/ai`);
  },
  sources: (opts?: RequestOptions) => get<{ feeds: FeedInfo[]; status: PipelineStatus }>('/sources', { ttlMs: 30_000, ...opts }),
  refresh: () => {
    invalidateClientCache();
    return post<{ added: number; skipped?: boolean; status: PipelineStatus }>('/admin/refresh');
  },

  catalog: (opts?: RequestOptions) => get<Catalog>('/quiz/catalog', { ttlMs: 60_000, ...opts }),
  daily: (opts?: RequestOptions) => get<DailyStatus>('/quiz/daily', { ttlMs: 15_000, ...opts }),
  startQuiz: (o: {
    mode: ModeKey;
    sections?: SectionKey[];
    difficulties?: Difficulty[];
    types?: string[];
    count?: number;
    articleId?: string;
    questionIds?: string[];
  }) => post<QuizView>('/quiz/start', o),
  answer: (sid: string, questionId: string, choice: number) => post<AnswerResult>(`/quiz/${sid}/answer`, { questionId, choice }),
  next: (sid: string) => post<QuizView>(`/quiz/${sid}/next`),
  powerup: (sid: string, type: PowerupKey) => post<PowerupResult>(`/quiz/${sid}/powerup`, { type }),
  finish: (sid: string) => {
    invalidateClientCache('GET:/profile');
    invalidateClientCache('GET:/leaderboard');
    return post<QuizSummary>(`/quiz/${sid}/finish`);
  },

  vault: (
    o: { section?: SectionKey; difficulty?: Difficulty; type?: string; mastered?: '0' | '1'; limit?: number; offset?: number } = {},
    opts?: RequestOptions,
  ) => get<{ items: VaultItem[]; total: number; mastered: number }>(`/vault${qs(o)}`, { ttlMs: 10_000, ...opts }),
  save: (questionId: string, note?: string) => {
    invalidateClientCache('GET:/vault');
    return post<{ ok: true } & WithAch>('/vault', { questionId, note });
  },
  updateSaved: (qid: string, patch: { note?: string; mastered?: boolean }) => {
    invalidateClientCache('GET:/vault');
    return request<{ ok: true } & WithAch>('PATCH', `/vault/${qid}`, patch);
  },
  unsave: (qid: string) => {
    invalidateClientCache('GET:/vault');
    return request<{ ok: true }>('DELETE', `/vault/${qid}`);
  },
  exportUrl: (format: 'csv' | 'json') => `/api/vault/export?format=${format}`,

  profile: (opts?: RequestOptions) => get<Profile>('/profile', { ttlMs: 15_000, ...opts }),
  updateProfile: (patch: { displayName?: string; avatar?: string }) => {
    invalidateClientCache('GET:/profile');
    invalidateClientCache('GET:/auth/me');
    return request<{ user: User }>('PATCH', '/profile', patch);
  },
  leaderboard: (period: 'week' | 'all', opts?: RequestOptions) =>
    get<{ period: string; items: LeaderRow[]; players: number; me: LeaderMe | null }>(`/leaderboard?period=${period}`, {
      ttlMs: 30_000,
      ...opts,
    }),
};