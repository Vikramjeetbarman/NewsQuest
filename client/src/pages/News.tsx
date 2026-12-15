import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  BookText,
  Building2,
  CalendarDays,
  FileBarChart,
  Gavel,
  Hash,
  Layers,
  ListChecks,
  MapPin,
  Search,
  Swords,
  Users,
  Waypoints,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArticleCardSkeleton } from '../components/ArticleCard';
import { DateCalendarPicker } from '../components/DateCalendarPicker';
import { SwipeStoryDeck } from '../components/SwipeStoryDeck';
import { WordCloud } from '../components/charts';
import { EmptyState, Skeleton, Spinner } from '../components/ui';
import { useLive } from '../contexts/LiveContext';
import { api } from '../lib/api';
import { cx, timeAgo } from '../lib/format';
import { SECTION_ORDER, SECTION_STYLE } from '../lib/sections';
import type { ArticleCard as Card, Digest, LensItem, SectionKey } from '../lib/types';
import { useStartQuiz } from '../lib/useStartQuiz';

const LENS: { key: keyof Omit<Digest['lens'], 'numbers'>; label: string; icon: LucideIcon }[] = [
  { key: 'persons', label: 'People', icon: Users },
  { key: 'places', label: 'Places', icon: MapPin },
  { key: 'organisations', label: 'Organisations', icon: Building2 },
  { key: 'schemes', label: 'Schemes & Missions', icon: Layers },
  { key: 'laws', label: 'Laws & Bills', icon: Gavel },
  { key: 'events', label: 'Events & Summits', icon: CalendarDays },
  { key: 'reports', label: 'Reports & Indices', icon: FileBarChart },
  { key: 'awards', label: 'Awards', icon: Award },
];

function LensGroup({ label, icon: Icon, items }: { label: string; icon: LucideIcon; items: LensItem[] }) {
  if (!items.length) return null;
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="flex flex-wrap gap-2">
        {items.map((it) => (
          <Link
            key={it.name}
            to={`/article/${it.articleId}`}
            title={it.headline}
            className="group rounded-xl border-2 border-mauve bg-ink-900 px-3 py-1.5 text-sm font-semibold text-slate-200 transition hover:bg-mauve hover:text-peach"
          >
            {it.name}
            {it.role && <span className="ml-1.5 text-xs font-normal text-slate-500 group-hover:text-sage"> ({it.role})</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}

function BriefSection({ digest, section, day }: { digest: Digest; section: SectionKey | 'all'; day: string | null }) {
  const { start, starting } = useStartQuiz();
  if (!digest.articleCount) return null;

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card relative overflow-hidden p-6">
      <div className="relative mb-4 flex flex-wrap items-center gap-3">
        <ListChecks className="h-5 w-5 text-violet-300" />
        <h2 className="font-display text-xl font-bold text-white">The 60-second brief</h2>
        <span className="chip">{digest.articleCount} {digest.articleCount === 1 ? 'story' : 'stories'} analysed</span>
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
          className="btn-cta ml-auto !min-h-0 !px-5 !py-2.5 !text-sm"
        >
          {starting ? <Spinner className="h-4 w-4" /> : <Swords className="h-4 w-4" />}
          {day ? `Quiz ${day}` : 'Quiz this section'}
        </button>
      </div>
      <ol className="relative space-y-3">
        {digest.brief.map((b, i) => (
          <motion.li
            key={b.articleId}
            initial={{ opacity: 0, x: -14 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.1 + i * 0.08 }}
            className="flex gap-3"
          >
            <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center border-2 border-mauve bg-mauve font-display text-xs font-black text-peach">
              {i + 1}
            </span>
            <Link to={`/article/${b.articleId}`} className="font-medium text-slate-200 decoration-bronze decoration-2 underline-offset-4 transition hover:text-white hover:underline">
              {b.text}
            </Link>
          </motion.li>
        ))}
      </ol>
    </motion.div>
  );
}

function DigestRest({ digest }: { digest: Digest }) {
  const hasLens = LENS.some((l) => digest.lens[l.key].length) || digest.lens.numbers.length;
  if (!digest.articleCount) return null;

  return (
    <div className="space-y-6">
      <div className="grid gap-5 lg:grid-cols-3">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="card p-6 lg:col-span-2">
          <div className="mb-5 flex items-center gap-2">
            <Waypoints className="h-5 w-5 text-sky-300" />
            <h2 className="font-display text-xl font-bold text-white">Topic-wise storylines</h2>
          </div>
          <div className="relative space-y-5 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:w-[2px] before:bg-mauve">
            {digest.storylines.map((s, i) => (
              <motion.div
                key={s.label + i}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.06 }}
                className="relative pl-9"
              >
                <span className="absolute left-0 top-1 grid h-6 w-6 place-items-center rounded-full border-2 border-mauve bg-bronze">
                  <span className="h-2 w-2 rounded-full bg-mauve" />
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-lg font-bold text-white">{s.label}</h3>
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
              </motion.div>
            ))}
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="card p-6">
          <div className="mb-4 flex items-center gap-2">
            <FileBarChart className="h-5 w-5 text-amber-300" />
            <h2 className="font-display text-xl font-bold text-white">By the numbers</h2>
          </div>
          {digest.lens.numbers.length ? (
            <div className="space-y-3">
              {digest.lens.numbers.map((n, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, scale: 0.95 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.05 }}
                >
                  <Link to={`/article/${n.articleId}`} className="card-hover block rounded-xl border-2 border-mauve bg-peach p-3 shadow-hard-sm">
                    <div className="font-display text-2xl font-black text-white">{n.value}</div>
                    <div className="mt-0.5 line-clamp-2 text-xs font-medium text-slate-300">{n.context}</div>
                  </Link>
                </motion.div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">No standout figures in this batch.</p>
          )}
        </motion.div>
      </div>

      {hasLens && (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="card p-6">
          <div className="mb-5 flex items-center gap-2">
            <Award className="h-5 w-5 text-emerald-300" />
            <h2 className="font-display text-xl font-bold text-white">Exam lens</h2>
            <span className="text-sm text-slate-500">— who, where and what to remember</span>
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            {LENS.map((l) => (
              <LensGroup key={l.key} label={l.label} icon={l.icon} items={digest.lens[l.key]} />
            ))}
          </div>
        </motion.div>
      )}

      {digest.themes.length > 0 && (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="card p-6">
          <div className="mb-4 flex items-center gap-2">
            <Hash className="h-5 w-5 text-fuchsia-300" />
            <h2 className="font-display text-xl font-bold text-white">Key themes</h2>
          </div>
          <WordCloud words={digest.themes.map((t) => ({ term: t.term, weight: t.count * 2 + t.weight }))} linkTo={(t) => `/news?q=${encodeURIComponent(t)}`} />
        </motion.div>
      )}
    </div>
  );
}

export function NewsPage() {
  const params = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const { meta, newsVersion } = useLive();
  const section = (SECTION_ORDER as string[]).includes(params.section ?? '') ? (params.section as SectionKey) : null;
  const q = sp.get('q') ?? '';
  const selectedDay = sp.get('date') || null;
  const [search, setSearch] = useState(q);
  const [availableDates, setAvailableDates] = useState<{ day: string; count: number }[]>([]);
  const [digest, setDigest] = useState<Digest | null>(null);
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
    let cancelled = false;
    setDigest(null);
    setItems(null);
    setError(null);
    setSearchingDate(false);
    setDateMessage(null);

    const load = async () => {
      try {
        if (selectedDay) {
          const probe = await api.news({ day: selectedDay, limit: 1 }, { signal: ac.signal });
          if (cancelled || ac.signal.aborted) return;
          if (probe.total === 0) {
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
    <div className="space-y-8">
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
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

      <DateCalendarPicker availableDates={availableDates} selectedDay={selectedDay} onSelectDay={selectDay} />

      {error && <div className="card !bg-danger p-4 text-sm font-semibold text-black">{error}</div>}

      {searchingDate && (
        <div className="card border-mauve/40 bg-bronze/25 px-4 py-3 text-xs font-semibold text-peach">
          Searching news sources &amp; generating briefs and quiz questions for {selectedDay}…
        </div>
      )}

      {!q && (
        digest ? (
          items && items.length > 0 ? <BriefSection digest={digest} section={section ?? 'all'} day={selectedDay} /> : null
        ) : (
          <Skeleton className="h-60 w-full" />
        )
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
          <EmptyState icon={<Search className="h-6 w-6" />} title={selectedDay ? `No stories found for ${selectedDay}` : 'Nothing found'}>
            {selectedDay ? (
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
              'Try a different keyword or section.'
            )}
          </EmptyState>
        )}
      </section>

      {!q && digest && items && items.length > 0 && <DigestRest digest={digest} />}
    </div>
  );
}
