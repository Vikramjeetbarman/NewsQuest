import { AnimatePresence, motion } from 'framer-motion';
import {
  BookText,
  ChevronDown,
  Clock,
  Download,
  FileBarChart,
  Flame,
  Layers,
  ListChecks,
  Search,
  Share2,
  Square,
  Swords,
  Volume2,
  Waypoints,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArticleCardSkeleton } from '../components/ArticleCard';
import { DateCalendarPicker } from '../components/DateCalendarPicker';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { StarStoryButton } from '../components/StarStoryButton';
import { SwipeStoryDeck } from '../components/SwipeStoryDeck';
import { EmptyState, NON_GOV_DISCLAIMER, Skeleton, Spinner } from '../components/ui';
import { useLive } from '../contexts/LiveContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { buildDigestPdfBase64, formatDigestShareText } from '../lib/briefExport';
import { cx, timeAgo } from '../lib/format';
import { exportBinaryFile, shareStudyText } from '../lib/native';
import { SECTION_ORDER, SECTION_STYLE } from '../lib/sections';
import { isSpeechSupported, speakLines, stopSpeaking } from '../lib/speech';
import type { ArticleCard as Card, Digest, SectionKey, Trending } from '../lib/types';
import { useStartQuiz } from '../lib/useStartQuiz';

const RATES = [1, 1.25, 1.5] as const;

function istTodayStr(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(Date.now());
}

function isOlderThanOneYear(day: string | null): boolean {
  if (!day) return false;
  const targetMs = Date.parse(`${day}T00:00:00Z`);
  const todayMs = Date.parse(`${istTodayStr()}T00:00:00Z`);
  if (Number.isNaN(targetMs) || Number.isNaN(todayMs)) return false;
  return Math.floor((todayMs - targetMs) / 86_400_000) > 365;
}

function BriefSection({
  digest,
  section,
  sectionTitle,
  day,
  articles,
}: {
  digest: Digest;
  section: SectionKey | 'all';
  sectionTitle: string;
  day: string | null;
  articles: Card[];
}) {
  const { start, starting } = useStartQuiz();
  const { toast } = useToast();
  const [speaking, setSpeaking] = useState(false);
  const [rateIdx, setRateIdx] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    return () => {
      void stopSpeaking();
    };
  }, [digest.generatedAt, section, day]);

  if (!digest.articleCount) return null;

  const rate = RATES[rateIdx];
  const speechOk = isSpeechSupported();

  const toggleSpeak = async () => {
    if (speaking) {
      await stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    const lines = [
      `NewsQuest ${sectionTitle} 60-second brief${day ? ` for ${day}` : ''}.`,
      ...digest.brief.map((b, i) => `Point ${i + 1}: ${b.text}`),
    ];
    await speakLines(lines, rate, () => setSpeaking(false));
  };

  const downloadPdf = async () => {
    setExporting(true);
    try {
      const b64 = buildDigestPdfBase64(digest, articles, sectionTitle, day);
      const stamp = day || new Date().toISOString().slice(0, 10);
      await exportBinaryFile(`newsquest-${section}-${stamp}.pdf`, b64, 'application/pdf');
      toast('Study brief PDF ready!', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setExporting(false);
    }
  };

  const shareNotes = async () => {
    try {
      const text = formatDigestShareText(digest, articles, sectionTitle, day);
      const res = await shareStudyText(`NewsQuest · ${sectionTitle} Brief`, text);
      toast(res === 'copied' ? 'Study brief copied to clipboard!' : 'Study brief shared!', 'success');
    } catch {}
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card relative overflow-hidden p-4 sm:p-5">
      <div className="relative flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 text-left"
          aria-expanded={open}
        >
          <ListChecks className="h-5 w-5 text-violet-300" />
          <h2 className="font-display text-lg font-bold text-white sm:text-xl">The 60-second brief</h2>
          <span className="chip">{digest.articleCount} {digest.articleCount === 1 ? 'story' : 'stories'}</span>
          <ChevronDown className={cx('h-4 w-4 text-slate-400 transition-transform', open && 'rotate-180')} />
        </button>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {speechOk && (
            <>
              <button
                type="button"
                onClick={toggleSpeak}
                className={cx('btn-ghost !min-h-0 !px-3 !py-1.5 text-xs', speaking && '!bg-mauve !text-peach')}
                title="Listen to the 60-second brief"
              >
                {speaking ? <Square className="h-3.5 w-3.5 fill-current" /> : <Volume2 className="h-3.5 w-3.5" />}
                {speaking ? 'Stop' : 'Listen'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = (rateIdx + 1) % RATES.length;
                  setRateIdx(next);
                  if (speaking) void stopSpeaking().then(() => setSpeaking(false));
                }}
                className="btn-subtle !px-2 !py-1.5 font-mono text-[11px]"
                title="Audio playback speed"
              >
                {rate}x
              </button>
            </>
          )}
          <button
            type="button"
            onClick={shareNotes}
            className="btn-ghost !min-h-0 !px-3 !py-1.5 text-xs"
            title="Share study notes"
          >
            <Share2 className="h-3.5 w-3.5" /> Share
          </button>
          <button
            type="button"
            onClick={downloadPdf}
            disabled={exporting}
            className="btn-ghost !min-h-0 !px-3 !py-1.5 text-xs"
            title="Download brief as printable PDF"
          >
            {exporting ? <Spinner className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />} PDF
          </button>
          <button
            onClick={() =>
              start({
                mode: 'classic',
                sections: section === 'all' ? undefined : [section],
                day: day || undefined,
                count: 10,
              })
            }
            disabled={starting}
            className="btn-cta !min-h-0 !px-4 !py-2 !text-xs sm:!text-sm"
          >
            {starting ? <Spinner className="h-4 w-4" /> : <Swords className="h-4 w-4" />}
            {day ? `Quiz ${day}` : 'Quiz section'}
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <ol className="relative mt-4 space-y-3 border-t border-mauve/20 pt-4">
              {digest.brief.map((b, i) => (
                <li key={b.articleId} className="flex gap-3">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center border-2 border-mauve bg-mauve font-display text-xs font-black text-peach">
                    {i + 1}
                  </span>
                  <Link to={`/article/${b.articleId}`} className="flex-1 font-medium text-slate-200 decoration-bronze decoration-2 underline-offset-4 transition hover:text-white hover:underline">
                    {b.text}
                  </Link>
                  <StarStoryButton articleId={b.articleId} variant="icon" />
                </li>
              ))}
            </ol>
            <p className="mt-4 border-t border-mauve/20 pt-3 text-[11px] text-slate-400">
              {NON_GOV_DISCLAIMER} Sources:{' '}
              <a href="https://pib.gov.in" target="_blank" rel="noopener noreferrer" className="font-mono underline hover:text-white">
                https://pib.gov.in
              </a>
              ,{' '}
              <a href="https://www.thehindu.com" target="_blank" rel="noopener noreferrer" className="font-mono underline hover:text-white">
                https://www.thehindu.com
              </a>
              ,{' '}
              <a href="https://timesofindia.indiatimes.com" target="_blank" rel="noopener noreferrer" className="font-mono underline hover:text-white">
                https://timesofindia.indiatimes.com
              </a>
              .
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function TrendingSection({
  trending,
  sectionLabels,
}: {
  trending: Trending | null;
  sectionLabels: Map<SectionKey, string>;
}) {
  const stories = (trending?.stories ?? []).slice(0, 6);
  const topics = (trending?.topics ?? []).slice(0, 6);
  if (!stories.length) return null;

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Flame className="h-5 w-5 text-orange-300" />
        <h2 className="font-display text-lg font-bold text-white sm:text-xl">Trending</h2>
        <span className="chip">{stories.length} stories</span>
        {topics.length > 0 && (
          <div className="ml-auto flex flex-wrap gap-1.5">
            {topics.map((t) => (
              <Link
                key={t.term}
                to={`/news?q=${encodeURIComponent(t.term)}`}
                className="rounded-lg border border-mauve/35 bg-ink-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-mauve transition hover:border-mauve hover:bg-mauve hover:text-peach"
              >
                #{t.term}
              </Link>
            ))}
          </div>
        )}
      </div>
      <ol className="grid gap-2 md:grid-cols-2">
        {stories.map((s, i) => (
          <li key={s.id}>
            <Link
              to={`/article/${s.id}`}
              className="group flex items-start gap-3 rounded-xl border-2 border-transparent p-2.5 transition hover:border-mauve hover:bg-ink-900"
            >
              <span className="font-display text-xl font-black text-slate-600 transition group-hover:text-mauve">
                {String(i + 1).padStart(2, '0')}
              </span>
              <div className="min-w-0">
                <div className="font-semibold text-slate-100 group-hover:text-white">{s.title}</div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {sectionLabels.get(s.section)} · {timeAgo(s.publishedAt)} · {s.questionCount} questions
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ol>
    </motion.div>
  );
}

function CollapsibleDigestExtras({ digest }: { digest: Digest | null }) {
  const [openPanel, setOpenPanel] = useState<'storylines' | 'numbers' | null>(null);
  const storylines = digest?.articleCount ? digest.storylines : [];
  const numbers = digest?.articleCount ? digest.lens.numbers : [];

  if (!storylines.length && !numbers.length) return null;

  const tabs: { id: 'storylines' | 'numbers'; label: string; count: number; icon: typeof Waypoints }[] = [];
  if (storylines.length) tabs.push({ id: 'storylines', label: 'Topic-wise storylines', count: storylines.length, icon: Waypoints });
  if (numbers.length) tabs.push({ id: 'numbers', label: 'Key numbers', count: numbers.length, icon: FileBarChart });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const active = openPanel === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setOpenPanel(active ? null : t.id)}
              aria-expanded={active}
              className={cx(
                'flex items-center gap-2 rounded-xl border-2 px-3.5 py-2 text-xs font-bold transition',
                active
                  ? 'border-mauve bg-mauve text-peach shadow-hard-sm'
                  : 'border-mauve/40 bg-ink-900 text-slate-200 hover:border-mauve hover:text-white',
              )}
            >
              <t.icon className="h-4 w-4 text-bronze" />
              <span>{t.label}</span>
              <span className={cx('rounded px-1.5 py-0.5 font-mono text-[10px]', active ? 'bg-peach/20 text-peach' : 'bg-bronze/25 text-slate-300')}>
                {t.count}
              </span>
              <ChevronDown className={cx('h-3.5 w-3.5 transition-transform', active && 'rotate-180')} />
            </button>
          );
        })}
      </div>

      <AnimatePresence initial={false}>
        {openPanel === 'storylines' && storylines.length > 0 && (
          <motion.div
            key="storylines"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="card p-5">
              <div className="mb-4 flex items-center gap-2">
                <Waypoints className="h-5 w-5 text-sky-300" />
                <h2 className="font-display text-lg font-bold text-white">Topic-wise storylines</h2>
              </div>
              <div className="relative space-y-5 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:w-[2px] before:bg-mauve">
                {storylines.map((s, i) => (
                  <div key={s.label + i} className="relative pl-9">
                    <span className="absolute left-0 top-1 grid h-6 w-6 place-items-center rounded-full border-2 border-mauve bg-bronze">
                      <span className="h-2 w-2 rounded-full bg-mauve" />
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-white">{s.label}</h3>
                      {s.size > 1 && <span className="chip !py-0.5">{s.size} stories</span>}
                      <span className="text-xs text-slate-500">{timeAgo(s.latest)}</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-400">{s.summary}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {s.articles.map((a) => (
                        <Link key={a.id} to={`/article/${a.id}`} className="rounded-lg border-2 border-mauve/30 bg-ink-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-mauve hover:bg-mauve hover:text-peach">
                          {a.title.length > 70 ? `${a.title.slice(0, 70)}...` : a.title}
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}

        {openPanel === 'numbers' && numbers.length > 0 && (
          <motion.div
            key="numbers"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="card p-5">
              <div className="mb-4 flex items-center gap-2">
                <FileBarChart className="h-5 w-5 text-amber-300" />
                <h2 className="font-display text-lg font-bold text-white">Key numbers</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {numbers.map((n, i) => (
                  <Link key={i} to={`/article/${n.articleId}`} className="card-hover block rounded-xl border-2 border-mauve bg-peach p-3 shadow-hard-sm">
                    <div className="font-display text-xl font-black text-white">{n.value}</div>
                    <div className="mt-0.5 line-clamp-2 text-xs font-medium text-slate-300">{n.context}</div>
                  </Link>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function NewsPage() {
  const params = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const { meta, newsVersion, syncing } = useLive();
  const section = (SECTION_ORDER as string[]).includes(params.section ?? '') ? (params.section as SectionKey) : null;
  const q = sp.get('q') ?? '';
  const selectedDay = sp.get('date') || null;
  const [search, setSearch] = useState(q);
  const [availableDates, setAvailableDates] = useState<{ day: string; count: number }[]>([]);
  const [digest, setDigest] = useState<Digest | null>(null);
  const [trending, setTrending] = useState<Trending | null>(null);
  const [items, setItems] = useState<Card[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchingDate, setSearchingDate] = useState(false);
  const [dateMessage, setDateMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setSearch(q), [q]);

  useEffect(() => {
    void api.newsDates(section ?? undefined).then(setAvailableDates).catch(() => {});
  }, [section, newsVersion]);

  useEffect(() => {
    const ac = new AbortController();
    api
      .trending({ signal: ac.signal })
      .then(setTrending)
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      });
    return () => ac.abort();
  }, [newsVersion]);

  useEffect(() => {
    const ac = new AbortController();
    let cancelled = false;
    setDigest(null);
    setItems(null);
    setError(null);
    setSearchingDate(false);
    setDateMessage(null);

    const load = async () => {
      try {
        if (selectedDay) {
          if (isOlderThanOneYear(selectedDay)) {
            if (!cancelled && !ac.signal.aborted) {
              setItems([]);
              setTotal(0);
              setDigest(null);
            }
            return;
          }
          const today = istTodayStr();
          if (!api.hasFetchedDate(selectedDay)) {
            const probe = await api.news({ day: selectedDay, limit: 35 }, { signal: ac.signal });
            if (cancelled || ac.signal.aborted) return;
            const liveCount = probe.total;
            const needsFetch = selectedDay < today || liveCount === 0;
            if (needsFetch) {
              setSearchingDate(true);
              const fetched = await api.fetchNewsByDate(selectedDay);
              if (cancelled || ac.signal.aborted) return;
              setSearchingDate(false);
              if (fetched.error) setDateMessage(fetched.error);
              if (fetched.count > 0) {
                void api
                  .newsDates(section ?? undefined)
                  .then((d) => {
                    if (!cancelled) setAvailableDates(d);
                  })
                  .catch(() => {});
              }
            }
          }
        }

        const [newsRes, digestRes] = await Promise.all([
          api.news({ section: section ?? undefined, q: q || undefined, day: selectedDay ?? undefined, limit: 24 }, { signal: ac.signal }),
          !q ? api.digest(section ?? 'all', { signal: ac.signal }, selectedDay ?? undefined) : Promise.resolve(null),
        ]);
        if (cancelled || ac.signal.aborted) return;
        setItems(newsRes.items);
        setTotal(newsRes.total);
        if (digestRes) setDigest(digestRes);
      } catch (e: unknown) {
        if (cancelled || ac.signal.aborted) return;
        if (e instanceof DOMException && e.name === 'AbortError') return;
        setSearchingDate(false);
        if (e instanceof Error) setError(e.message);
        setItems([]);
      }
    };

    void load();

    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [section, q, selectedDay, newsVersion]);

  const loadMore = useCallback(async () => {
    if (!items || loadingMore || items.length >= total) return;
    setLoadingMore(true);
    try {
      const r = await api.news({
        section: section ?? undefined,
        q: q || undefined,
        day: selectedDay ?? undefined,
        limit: 24,
        offset: items.length,
      });
      const existingIds = new Set(items.map((i) => i.id));
      const fresh = r.items.filter((i) => !existingIds.has(i.id));
      setItems([...items, ...fresh]);
      setTotal(r.total);
    } catch (e: unknown) {
      if (e instanceof Error) setError(e.message);
    } finally {
      setLoadingMore(false);
    }
  }, [items, loadingMore, total, section, q, selectedDay]);

  const info = useMemo(() => meta?.sections.find((s) => s.key === section), [meta, section]);
  const sectionLabels = useMemo(
    () => new Map((meta?.sections ?? []).map((s) => [s.key, s.label])),
    [meta],
  );
  const style = section ? SECTION_STYLE[section] : null;
  const Icon = style?.icon;

  const updateParams = (nextQ: string, nextDay: string | null) => {
    const next: Record<string, string> = {};
    if (nextQ) next.q = nextQ;
    if (nextDay) next.date = nextDay;
    setSp(next);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    updateParams(search.trim(), selectedDay);
  };

  const selectDay = (d: string | null) => {
    updateParams(q, d);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-4">
          <AnimatePresence mode="wait">
            <motion.div
              key={section ?? 'all'}
              initial={{ rotate: -90, scale: 0.5, opacity: 0 }}
              animate={{ rotate: 0, scale: 1, opacity: 1 }}
              exit={{ rotate: 90, scale: 0.5, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18 }}
              className={cx('grid h-14 w-14 place-items-center rounded-2xl', style?.tile ?? 'bg-bronze text-mauve')}
            >
              {Icon ? <Icon className="h-7 w-7" /> : <Layers className="h-7 w-7" />}
            </motion.div>
          </AnimatePresence>
          <div>
            <div className="label">{style ? style.subject : 'All sections'}</div>
            <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">
              {q ? `Results for "${q}"` : selectedDay ? `News · ${selectedDay}` : (info?.label ?? "Today's News")}
            </h1>
            <p className="text-sm text-slate-400">
              {q || selectedDay
                ? `${total} matching ${total === 1 ? 'story' : 'stories'}`
                : (info?.blurb ?? 'Topic-wise summaries across every section, refreshed automatically.')}
            </p>
          </div>
        </div>
        <form onSubmit={submit} className="relative w-full lg:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search headlines..." className="input !pl-10 !pr-9" maxLength={80} />
          {q && (
            <button type="button" onClick={() => updateParams('', selectedDay)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-white" aria-label="Clear search">
              <X className="h-4 w-4" />
            </button>
          )}
        </form>
      </motion.div>

      <div className="-mx-4 overflow-x-auto px-4">
        <div className="flex w-max gap-2 pb-1">
          {[null, ...SECTION_ORDER].map((k) => {
            const active = k === section;
            const st = k ? SECTION_STYLE[k] : null;
            const TabIcon = st?.icon ?? Layers;
            const label = k ? (meta?.sections.find((s) => s.key === k)?.label ?? k) : 'All';
            const qs = new URLSearchParams();
            if (q) qs.set('q', q);
            if (selectedDay) qs.set('date', selectedDay);
            const suffix = qs.toString() ? `?${qs.toString()}` : '';
            return (
              <button
                key={k ?? 'all'}
                onClick={() => nav(k ? `/news/${k}${suffix}` : `/news${suffix}`)}
                className={cx(
                  'relative flex items-center gap-2 rounded-xl border-2 px-4 py-2 text-sm font-bold transition-colors',
                  active ? 'border-mauve text-peach' : 'border-transparent text-slate-300 hover:border-mauve hover:text-white',
                )}
              >
                {active && (
                  <motion.span
                    layoutId="section-tab"
                    className="absolute -inset-[2px] rounded-xl bg-mauve shadow-[3px_3px_0_0_#8A857B]"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  />
                )}
                <span className={cx('relative grid h-5 w-5 place-items-center rounded-md border-2 border-mauve', st?.tile ?? 'bg-bronze text-mauve')}>
                  <TabIcon className="h-3 w-3" />
                </span>
                <span className="relative">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <DateCalendarPicker
        availableDates={availableDates}
        selectedDay={selectedDay}
        onSelectDay={selectDay}
        rightSlot={<LanguageSwitch variant="pill" />}
      />

      {error && <div className="card !bg-danger p-4 text-sm font-semibold text-black">{error}</div>}

      {searchingDate && (
        <div className="card border-mauve/40 bg-bronze/25 px-4 py-3 text-xs font-semibold text-mauve">
          Searching news sources &amp; generating briefs and quiz questions for {selectedDay}…
        </div>
      )}

      {!q && (
        digest ? (
          items && items.length > 0 ? (
            <BriefSection
              digest={digest}
              section={section ?? 'all'}
              sectionTitle={info?.label ?? 'All sections'}
              day={selectedDay}
              articles={items}
            />
          ) : null
        ) : (
          <Skeleton className="h-32 w-full" />
        )
      )}

      {!q && !selectedDay && trending && trending.stories.length > 0 && (
        <TrendingSection trending={trending} sectionLabels={sectionLabels} />
      )}

      {!q && items && items.length > 0 && digest && (
        <CollapsibleDigestExtras digest={digest} />
      )}

      <section>
        <div className="mb-5 flex items-center gap-2">
          <BookText className="h-5 w-5 text-slate-400" />
          <h2 className="font-display text-xl font-bold text-white">
            {selectedDay ? `Stories for ${selectedDay}` : 'All stories'}
          </h2>
          <span className="text-sm text-slate-500">({total})</span>
        </div>

        {items === null ? (
          <div className="mx-auto max-w-2xl">
            <ArticleCardSkeleton />
          </div>
        ) : items.length ? (
          <SwipeStoryDeck items={items} hasMore={items.length < total} onReachEnd={loadMore} />
        ) : (
          <EmptyState
            icon={isOlderThanOneYear(selectedDay) ? <Clock className="h-6 w-6 text-peach" /> : <Search className="h-6 w-6" />}
            title={
              isOlderThanOneYear(selectedDay)
                ? `Archives for ${selectedDay} · Coming soon!`
                : selectedDay
                ? `No stories found for ${selectedDay}`
                : 'Nothing found'
            }
          >
            {isOlderThanOneYear(selectedDay) ? (
              <div className="space-y-3">
                <p>Archives older than 1 year are coming soon. Currently you can pick any date from the last 12 months.</p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button type="button" onClick={() => selectDay(null)} className="btn-ghost !px-4 !py-2 !text-xs">
                    Back to recent dates
                  </button>
                </div>
              </div>
            ) : selectedDay ? (
              <div className="space-y-2">
                <p>
                  {dateMessage === 'offline'
                    ? 'You appear to be offline. Connect to the internet to fetch earlier dates.'
                    : dateMessage
                    ? dateMessage
                    : section
                    ? `No ${info?.label || section} stories were returned from news sources for this date.`
                    : 'News sources did not return stories for this date.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {section && (
                    <button type="button" onClick={() => nav(`/news?date=${encodeURIComponent(selectedDay)}`)} className="font-semibold text-mauve underline">
                      Try All sections
                    </button>
                  )}
                  <button type="button" onClick={() => selectDay(null)} className="font-semibold text-mauve underline">
                    Show all dates
                  </button>
                </div>
              </div>
            ) : (
              q
                ? 'Try a different keyword or section.'
                : syncing
                ? 'Warming up live news wires — fresh stories will appear in a few seconds.'
                : 'No stories loaded yet. Connect to the internet to fetch today’s live news, or pick a past date from the Exam calendar above.'
            )}
          </EmptyState>
        )}
      </section>
    </div>
  );
}
