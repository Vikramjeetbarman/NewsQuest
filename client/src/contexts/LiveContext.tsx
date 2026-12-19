import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { getActiveLanguage, getConfiguredApiBase, initLocalApp, setActiveLanguage, syncWithServer } from '../lib/localApp';
import type { LanguageFilter, Meta, PipelineStatus, SectionKey } from '../lib/types';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

export interface NewsEvent {
  added: number;
  headlines: { id: string; title: string; section: SectionKey }[];
  at: number;
}

interface LiveApi {
  meta: Meta | null;
  metaError: string | null;
  connected: boolean;
  syncing: boolean;
  status: PipelineStatus | null;
  newsVersion: number;
  language: LanguageFilter;
  setLanguage: (lang: LanguageFilter) => void;
  lastNews: NewsEvent | null;
  starredIds: Set<string>;
  toggleStar: (articleId: string) => Promise<boolean>;
  refreshStarred: () => Promise<void>;
  refreshMeta: () => Promise<void>;
  retrySync: () => Promise<void>;
}

const Ctx = createContext<LiveApi | null>(null);

export function LiveProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { toast, achievements } = useToast();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [syncing, setSyncing] = useState(true);
  const [status, setStatus] = useState<PipelineStatus | null>(null);
  const [newsVersion, setNewsVersion] = useState(0);
  const [language, setLanguageState] = useState<LanguageFilter>(() => getActiveLanguage());
  const [lastNews, setLastNews] = useState<NewsEvent | null>(null);
  const [starredIds, setStarredIds] = useState<Set<string>>(() => new Set());
  const retry = useRef(1000);

  const refreshStarred = useCallback(async () => {
    try {
      const ids = await api.starredNewsIds();
      setStarredIds(new Set(ids));
    } catch {
      setStarredIds(new Set());
    }
  }, []);

  useEffect(() => {
    void refreshStarred();
  }, [user?.id, refreshStarred]);

  const toggleStar = useCallback(
    async (articleId: string): Promise<boolean> => {
      try {
        const res = await api.toggleStarNews(articleId);
        setStarredIds((prev) => {
          const next = new Set(prev);
          if (res.starred) next.add(articleId);
          else next.delete(articleId);
          return next;
        });
        achievements(res.achievements);
        toast(
          res.starred
            ? 'Starred in Vault — saved offline for reading & notes.'
            : 'Removed from Starred News in Vault.',
          res.starred ? 'success' : 'info',
        );
        return res.starred;
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not update starred news.', 'error');
        return starredIds.has(articleId);
      }
    },
    [achievements, toast, starredIds],
  );

  const refreshMeta = useCallback(async () => {
    try {
      const m = await api.meta();
      setMeta(m);
      setStatus(m.status);
      setMetaError(null);
    } catch (e) {
      setMetaError((e as Error).message);
    }
  }, []);

  const retrySync = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await syncWithServer(false);
      if (res.synced) {
        setNewsVersion((v) => v + 1);
        await refreshMeta();
      }
    } catch {
      await refreshMeta();
    } finally {
      setSyncing(false);
    }
  }, [refreshMeta]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await initLocalApp();
      if (!cancelled) await refreshMeta();
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await syncWithServer(false);
          if (!cancelled && res.synced) {
            setNewsVersion((v) => v + 1);
            await refreshMeta();
            if (res.status.liveCount > 0 || attempt === 2) break;
            await new Promise((r) => setTimeout(r, 5000));
            continue;
          }
          break;
        } catch {
          if (attempt < 2 && !cancelled) {
            await new Promise((r) => setTimeout(r, 4000));
          }
        }
      }
      if (!cancelled) setSyncing(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshMeta]);

  useEffect(() => {
    let es: EventSource | null = null;
    let timer: number | undefined;
    let closed = false;

    const connect = async () => {
      await initLocalApp();
      const base = getConfiguredApiBase();
      if (closed || base === null) {
        setConnected(false);
        return;
      }
      es = new EventSource(`${base}/api/stream`);
      es.onopen = () => {
        setConnected(true);
        retry.current = 1000;
      };
      es.onerror = () => {
        setConnected(false);
        es?.close();
        if (!closed) timer = window.setTimeout(() => void connect(), (retry.current = Math.min(retry.current * 2, 30_000)));
      };
      es.addEventListener('status', (ev) => {
        try {
          setStatus(JSON.parse((ev as MessageEvent).data));
        } catch {}
      });
      es.addEventListener('news', (ev) => {
        try {
          const d = JSON.parse((ev as MessageEvent).data);
          setLastNews({ ...d, at: Date.now() });
          if (d.added > 0) {
            void syncWithServer(false)
              .then(() => {
                setNewsVersion((v) => v + 1);
                return refreshMeta();
              })
              .catch(() => {});
          }
        } catch {}
      });
    };

    void connect();
    return () => {
      closed = true;
      window.clearTimeout(timer);
      es?.close();
    };
  }, [refreshMeta]);

  const setLanguage = useCallback(
    (next: LanguageFilter) => {
      setActiveLanguage(next);
      setLanguageState(next);
      setNewsVersion((v) => v + 1);
      void refreshMeta();
    },
    [refreshMeta],
  );

  const value = useMemo(
    () => ({
      meta,
      metaError,
      connected,
      syncing,
      status,
      newsVersion,
      language,
      setLanguage,
      lastNews,
      starredIds,
      toggleStar,
      refreshStarred,
      refreshMeta,
      retrySync,
    }),
    [meta, metaError, connected, syncing, status, newsVersion, language, setLanguage, lastNews, starredIds, toggleStar, refreshStarred, refreshMeta, retrySync],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLive() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useLive outside provider');
  return c;
}
