import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { getConfiguredApiBase, initLocalApp, syncWithServer } from '../lib/localApp';
import type { Meta, PipelineStatus, SectionKey } from '../lib/types';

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
  lastNews: NewsEvent | null;
  refreshMeta: () => Promise<void>;
}

const Ctx = createContext<LiveApi | null>(null);

export function LiveProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [syncing, setSyncing] = useState(true);
  const [status, setStatus] = useState<PipelineStatus | null>(null);
  const [newsVersion, setNewsVersion] = useState(0);
  const [lastNews, setLastNews] = useState<NewsEvent | null>(null);
  const retry = useRef(1000);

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

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await initLocalApp();
      if (!cancelled) await refreshMeta();
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await syncWithServer(false);
          if (!cancelled && res.synced) {
            setNewsVersion((v) => v + 1);
            await refreshMeta();
          }
          break;
        } catch {
          if (attempt === 0 && !cancelled) {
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

  const value = useMemo(
    () => ({ meta, metaError, connected, syncing, status, newsVersion, lastNews, refreshMeta }),
    [meta, metaError, connected, syncing, status, newsVersion, lastNews, refreshMeta],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLive() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useLive outside provider');
  return c;
}
