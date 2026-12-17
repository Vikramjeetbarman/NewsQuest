import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Clock,
  Database,
  ExternalLink,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CONTACT_EMAIL, NON_GOV_DISCLAIMER, PageHeader, Skeleton, Spinner, sectionLabel, sourceHome } from '../components/ui';
import { useLive } from '../contexts/LiveContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { cx, timeAgo } from '../lib/format';
import type { FeedInfo, PipelineStatus } from '../lib/types';

const STATUS: Record<FeedInfo['status'], { icon: LucideIcon; cls: string; label: string }> = {
  ok: { icon: CheckCircle2, cls: 'text-emerald-300', label: 'OK' },
  blocked: { icon: ShieldAlert, cls: 'text-amber-300', label: 'Blocked' },
  error: { icon: XCircle, cls: 'text-rose-300', label: 'Error' },
  offline: { icon: WifiOff, cls: 'text-slate-400', label: 'Offline' },
  pending: { icon: CircleDashed, cls: 'text-sky-300', label: 'Pending' },
};

export function SourcesPage() {
  const { toast } = useToast();
  const { status: liveStatus, newsVersion, syncing, refreshMeta } = useLive();
  const [data, setData] = useState<{ feeds: FeedInfo[]; status: PipelineStatus } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    (signal?: AbortSignal) => api.sources({ signal }).then((d) => setData({ feeds: d.feeds, status: d.status }), () => {}),
    [],
  );

  useEffect(() => {
    const ac = new AbortController();
    void load(ac.signal);
    return () => ac.abort();
  }, [load, newsVersion, syncing]);

  const status = liveStatus ?? data?.status;

  const refresh = async () => {
    setBusy(true);
    try {
      const r = await api.refresh();
      toast(r.synced ? `Refreshed live feeds (${r.added} new).` : 'Currently offline — connect to fetch live stories.', r.synced ? 'success' : 'info');
      await refreshMeta();
      await load();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const blocked = status && status.feeds.blocked > 0 && status.feeds.ok === 0;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Live wires"
        title={
          <>
            News <span className="text-accent">sources</span>
          </>
        }
        actions={
          <button onClick={refresh} disabled={busy || status?.running} className="btn-primary">
            {busy || status?.running ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />} Refresh
          </button>
        }
      >
        {NON_GOV_DISCLAIMER} Summaries and exam-practice MCQs are generated from public releases with links back to each original source.
      </PageHeader>

      <div className="card space-y-3 border-2 border-mauve bg-peach p-5 text-sm text-mauve">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="space-y-1">
            <div className="font-display text-base font-bold">Official Source URLs &amp; Non-Government Notice</div>
            <p className="text-xs leading-relaxed">
              <b>Disclaimer:</b> {NON_GOV_DISCLAIMER}
            </p>
          </div>
        </div>
        <div className="grid gap-2 pt-1 sm:grid-cols-3">
          {[
            { name: 'Press Information Bureau (PIB)', url: 'https://pib.gov.in', note: 'Government of India press releases' },
            { name: 'The Hindu', url: 'https://www.thehindu.com', note: 'Public national news RSS' },
            { name: 'The Times of India', url: 'https://timesofindia.indiatimes.com', note: 'Public top stories RSS' },
          ].map((src) => (
            <a
              key={src.url}
              href={src.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 rounded-xl border-2 border-mauve bg-sage px-3 py-2 text-xs text-mauve transition hover:bg-mauve hover:text-peach"
            >
              <div className="min-w-0">
                <div className="truncate font-bold">{src.name}</div>
                <div className="truncate font-mono text-[11px] opacity-80">{src.url}</div>
              </div>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            </a>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-mauve/20 pt-2 text-xs">
          <Mail className="h-3.5 w-3.5" />
          <span>Publisher &amp; Support Contact:</span>
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-mono font-semibold underline">
            {CONTACT_EMAIL}
          </a>
        </div>
      </div>

      {status ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            { icon: Database, label: 'Edition', value: status.mode === 'live' ? 'Live' : 'Offline', color: status.mode === 'live' ? 'text-emerald-300' : 'text-amber-300' },
            { icon: Clock, label: 'Last updated', value: status.lastRun ? timeAgo(status.lastRun) : 'never', color: 'text-sky-300' },
            { icon: RefreshCw, label: 'Refresh cycle', value: `${status.intervalMinutes} min`, color: 'text-violet-300' },
            { icon: CheckCircle2, label: 'Live stories', value: String(status.liveCount), color: 'text-emerald-300' },
          ].map((t, i) => (
            <motion.div key={t.label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="card p-4">
              <t.icon className={cx('h-5 w-5', t.color)} />
              <div className="mt-2 font-display text-xl font-bold text-white">{t.value}</div>
              <div className="text-xs text-slate-500">{t.label}</div>
            </motion.div>
          ))}
        </div>
      ) : (
        <Skeleton className="h-24 w-full rounded-2xl" />
      )}

      {blocked && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-3 rounded-2xl border-2 border-border-mauve bg-peach p-5 text-sm text-mauve shadow-hard-sm">
          <AlertTriangle className="-mt-0.5 h-5 w-5 shrink-0 text-mauve" />
          <div>
            <b>Live news wires are temporarily unavailable.</b> Any previously synced stories stay readable offline; tap Refresh once connected to load new releases.
          </div>
        </motion.div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-mauve text-[11px] font-bold uppercase tracking-wider text-peach">
            <tr className="border-b-2 border-border-mauve">
              <th className="px-5 py-3">Publication</th>
              <th className="px-3 py-3">Section</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3 text-right">Stories</th>
              <th className="px-3 py-3">Last checked</th>
              <th className="px-5 py-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y-2 divide-mauve/15">
            {(data?.feeds ?? []).map((f, i) => {
              const s = STATUS[f.status];
              return (
                <motion.tr key={f.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i * 0.02, 0.4) }} className="transition-colors hover:bg-bronze/30">
                  <td className="px-5 py-3">
                    <div className="font-medium text-white">{f.sourceName}</div>
                    {sourceHome(f.source) && (
                      <a
                        href={sourceHome(f.source)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400 underline hover:text-white"
                      >
                        {sourceHome(f.source)} <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </td>
                  <td className="px-3 py-3 text-slate-300">{f.section === 'auto' ? 'Auto-detect' : sectionLabel(f.section)}</td>
                  <td className="px-3 py-3">
                    <span className={cx('flex items-center gap-1.5', s.cls)}>
                      <s.icon className="h-4 w-4" /> {s.label}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right text-slate-300">{f.items}</td>
                  <td className="px-3 py-3 text-slate-400">{f.lastAttempt ? timeAgo(f.lastAttempt) : '-'}</td>
                  <td className="max-w-[280px] truncate px-5 py-3 text-xs text-slate-500" title={f.message}>
                    {f.message || (f.ms ? `${f.ms} ms` : '')}
                  </td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
        {!data && <Skeleton className="m-5 h-40" />}
      </div>
    </div>
  );
}
