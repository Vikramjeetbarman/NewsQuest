import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Award,
  BarChart3,
  Bookmark,
  BrainCircuit,
  Building2,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Coins,
  Compass,
  Crosshair,
  Divide,
  FileBarChart,
  FileCheck2,
  Gavel,
  Heart,
  Infinity as InfinityIcon,
  Layers,
  MapPin,
  Newspaper,
  Play,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Timer,
  TimerReset,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { StoryArt } from '../components/StoryArt';
import { AnimatedNumber, PageHeader, Skeleton, Spinner, sectionLabel } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useLive } from '../contexts/LiveContext';
import { api } from '../lib/api';
import { cx } from '../lib/format';
import { DIFFICULTY_STYLE, PALETTE, SECTION_ORDER, SECTION_STYLE } from '../lib/sections';
import type { Catalog, Difficulty, Digest, ExamPreset, LensItem, ModeKey, SectionKey } from '../lib/types';
import { useStartQuiz } from '../lib/useStartQuiz';

const MODE_UI: Partial<Record<ModeKey, { icon: LucideIcon; tile: string; perks: string[] }>> = {
  classic: { icon: Crosshair, tile: 'bg-bronze text-mauve', perks: ['30s / question', 'Custom filters'] },
  blitz: { icon: Zap, tile: 'bg-peach text-mauve', perks: ['90s sprint', 'Speed bonus XP'] },
  survival: { icon: Heart, tile: 'bg-wood text-peach', perks: ['3 lives', '1.2x XP'] },
  mock: { icon: FileCheck2, tile: 'bg-mauve text-peach', perks: ['Negative marks', 'Skip without loss'] },
};

const EXAM_PRESET_OPTS: { key: ExamPreset; label: string }[] = [
  { key: 'upsc', label: 'UPSC (+2 / -0.66)' },
  { key: 'ssc', label: 'SSC / Bank (+1 / -0.25)' },
  { key: 'none', label: 'No negative (+1 / 0)' },
];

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

function useCountdown() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const mid = new Date(now);
  mid.setHours(24, 0, 0, 0);
  const s = Math.max(0, Math.floor((mid.getTime() - now) / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function Toggle({
  active,
  onClick,
  children,
  color,
  count,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  color?: string;
  count?: number;
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.95 }}
      onClick={onClick}
      className={cx(
        'flex items-center gap-1.5 rounded-xl border-2 px-2.5 py-1 text-xs font-bold transition',
        active ? 'border-mauve bg-mauve text-peach shadow-hard-sm' : 'border-mauve/30 bg-ink-900 text-slate-300 hover:border-mauve hover:text-white',
        count === 0 && !active && 'opacity-60',
      )}
    >
      {active ? (
        <CheckCircle2 className="h-3.5 w-3.5 text-bronze" />
      ) : (
        color && <span className="h-2.5 w-2.5 rounded-full border-2 border-mauve" style={{ background: color }} />
      )}
      {children}
      {typeof count === 'number' && (
        <span
          className={cx(
            'font-mono font-normal ml-0.5 px-1 rounded text-[11px]',
            count === 0 ? 'bg-red-950/40 text-red-400 font-semibold' : 'opacity-75',
          )}
        >
          {count}
        </span>
      )}
    </motion.button>
  );
}

function LensGroup({ label, icon: Icon, items }: { label: string; icon: LucideIcon; items: LensItem[] }) {
  if (!items.length) return null;
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((it) => (
          <Link
            key={it.name}
            to={`/article/${it.articleId}`}
            title={it.headline}
            className="group rounded-lg border-2 border-mauve bg-ink-900 px-2.5 py-1 text-xs font-semibold text-slate-200 transition hover:bg-mauve hover:text-peach"
          >
            {it.name}
            {it.role && <span className="ml-1 text-[11px] font-normal text-slate-500 group-hover:text-sage">({it.role})</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}

export function ArenaPage() {
  const [sp] = useSearchParams();
  const { user } = useAuth();
  const { meta, newsVersion } = useLive();
  const { start, starting } = useStartQuiz();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [digest, setDigest] = useState<Digest | null>(null);
  const [mode, setMode] = useState<'classic' | 'blitz' | 'survival' | 'mock'>('classic');
  const [examPreset, setExamPreset] = useState<ExamPreset>('upsc');
  const [autoSaveWrong, setAutoSaveWrong] = useState(() => api.autoSaveWrong());
  const [sections, setSections] = useState<SectionKey[]>(() => {
    const s = sp.get('section');
    return s && (SECTION_ORDER as string[]).includes(s) ? [s as SectionKey] : [];
  });
  const [diffs, setDiffs] = useState<Difficulty[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [count, setCount] = useState(10);

  // Compact collapsible drawers to eliminate excessive vertical scrolling
  const [activeTool, setActiveTool] = useState<'numbers' | 'beats' | 'lens' | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  const countdown = useCountdown();
  const highlightDaily = sp.get('mode') === 'daily';

  useEffect(() => {
    api.catalog().then((c) => {
      setCatalog(c);
      setAutoSaveWrong(api.autoSaveWrong());
    }).catch(() => {});
  }, [user?.id, newsVersion]);

  useEffect(() => {
    if (activeTool !== 'lens') return;
    api.digest('all').then(setDigest).catch(() => {});
  }, [activeTool, newsVersion]);

  const toggle = <T,>(list: T[], v: T, set: (l: T[]) => void) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const totalArticles = meta?.sections.reduce((s, x) => s + x.articles, 0) ?? 0;
  const totalQs = meta?.sections.reduce((s, x) => s + x.questions, 0) ?? 0;
  const typeCount = meta ? Object.keys(meta.questionTypes).length : 14;

  const matchingPool = useMemo(() => {
    if (!catalog) return 0;
    if (catalog.matrix) {
      return catalog.matrix
        .filter(
          (m) =>
            (!sections.length || sections.includes(m.section)) &&
            (!diffs.length || diffs.includes(m.difficulty)) &&
            (!types.length || types.includes(m.type)),
        )
        .reduce((sum, m) => sum + m.count, 0);
    }
    if (!sections.length) return catalog.total;
    return sections.reduce((s, k) => s + (catalog.bySection[k] ?? 0), 0);
  }, [catalog, sections, diffs, types]);

  const countForSection = useCallback(
    (k: SectionKey) => {
      if (!catalog) return 0;
      if (catalog.matrix && (diffs.length || types.length)) {
        return catalog.matrix
          .filter(
            (m) =>
              m.section === k &&
              (!diffs.length || diffs.includes(m.difficulty)) &&
              (!types.length || types.includes(m.type)),
          )
          .reduce((sum, m) => sum + m.count, 0);
      }
      return catalog.bySection[k] ?? 0;
    },
    [catalog, diffs, types],
  );

  const countForDiff = useCallback(
    (d: Difficulty) => {
      if (!catalog) return 0;
      if (catalog.matrix && (sections.length || types.length)) {
        return catalog.matrix
          .filter(
            (m) =>
              m.difficulty === d &&
              (!sections.length || sections.includes(m.section)) &&
              (!types.length || types.includes(m.type)),
          )
          .reduce((sum, m) => sum + m.count, 0);
      }
      return catalog.byDifficulty[d] ?? 0;
    },
    [catalog, sections, types],
  );

  const countForType = useCallback(
    (t: string) => {
      if (!catalog) return 0;
      if (catalog.matrix && (sections.length || diffs.length)) {
        return catalog.matrix
          .filter(
            (m) =>
              m.type === t &&
              (!sections.length || sections.includes(m.section)) &&
              (!diffs.length || diffs.includes(m.difficulty)),
          )
          .reduce((sum, m) => sum + m.count, 0);
      }
      return catalog.byType[t] ?? 0;
    },
    [catalog, sections, diffs],
  );

  const daily = catalog?.daily;
  const hasLens = digest && LENS.some((l) => digest.lens[l.key].length);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Game modes" title={<>The <span className="text-accent">Arena</span></>}>
        Every question comes from the news. Answer fast, build combos, and sharpen your exam accuracy.
      </PageHeader>

      {/* Daily Challenge banner */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0, scale: highlightDaily ? [1, 1.015, 1] : 1 }}
        transition={{ duration: 0.5 }}
        className="relative overflow-hidden rounded-3xl border-2 border-mauve bg-mauve p-5 shadow-hard-bronze sm:p-6"
      >
        <motion.div
          className="absolute -right-10 -top-10 h-56 w-56 rounded-full border-[16px] border-dashed border-bronze/25"
          animate={{ rotate: 360 }}
          transition={{ duration: 60, repeat: Infinity, ease: 'linear' }}
        />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-center">
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border-2 border-peach bg-bronze sm:h-16 sm:w-16">
            <CalendarClock className="h-8 w-8 text-mauve" />
          </div>
          <div className="flex-1">
            <div className="label !text-bronze">Daily Challenge · {daily?.day ?? '—'}</div>
            <h2 className="mt-0.5 font-display text-2xl font-black text-peach sm:text-3xl">
              {daily?.done ? `Completed — ${daily.result?.correct}/${daily.result?.total}` : 'Ten questions. One shot. 1.5x XP.'}
            </h2>
            <p className="mt-0.5 text-sm text-sage">
              Resets in <span className="rounded-md bg-peach px-1.5 font-mono font-bold text-mauve">{countdown}</span>
            </p>
          </div>
          <button
            onClick={() => start({ mode: 'daily' })}
            disabled={starting || daily?.done || !catalog?.total}
            className="btn-cta-invert !px-6 !py-3"
          >
            {starting ? <Spinner /> : <Play className="h-5 w-5 fill-current" />}
            {daily?.done ? 'Done for today' : daily?.inProgress ? 'Resume' : 'Start challenge'}
            {!daily?.done && <ArrowRight className="cta-arrow h-5 w-5" />}
          </button>
        </div>
      </motion.div>

      {/* Compact Explorer Toggles: By the numbers | Pick your beat | Exam lens */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'numbers' as const, label: 'By the numbers', icon: BarChart3, badge: `${totalQs} Qs` },
            { id: 'beats' as const, label: 'Pick your beat', icon: Compass, badge: `${meta?.sections.length ?? 10}` },
            { id: 'lens' as const, label: 'Exam lens', icon: Award, badge: 'Entities' },
          ].map((tab) => {
            const active = activeTool === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTool(active ? null : tab.id)}
                className={cx(
                  'flex items-center gap-2 rounded-xl border-2 px-3.5 py-2 text-xs font-bold transition',
                  active
                    ? 'border-mauve bg-mauve text-peach shadow-hard-sm'
                    : 'border-mauve/40 bg-ink-900 text-slate-200 hover:border-mauve hover:text-white',
                )}
              >
                <tab.icon className="h-4 w-4 text-bronze" />
                <span>{tab.label}</span>
                <span className={cx('rounded px-1.5 py-0.5 font-mono text-[10px]', active ? 'bg-peach/20 text-peach' : 'bg-bronze/25 text-slate-300')}>
                  {tab.badge}
                </span>
                <ChevronDown className={cx('h-3.5 w-3.5 transition-transform', active && 'rotate-180')} />
              </button>
            );
          })}
        </div>

        <AnimatePresence initial={false}>
          {activeTool === 'numbers' && (
            <motion.div
              key="numbers"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="card p-4">
                <div className="label mb-2">By the numbers</div>
                <dl className="grid grid-cols-2 border-y-2 border-mauve sm:grid-cols-4">
                  {[
                    { label: 'Stories', value: totalArticles, icon: Newspaper },
                    { label: 'Questions', value: totalQs, icon: BrainCircuit },
                    { label: 'Sections', value: meta?.sections.length ?? 10, icon: Layers },
                    { label: 'Formats', value: typeCount, icon: Sparkles },
                  ].map((s, i) => (
                    <div
                      key={s.label}
                      className={`px-3 py-2.5 ${i % 2 ? 'border-l border-mauve' : ''} ${i >= 2 ? 'sm:border-l' : ''} ${i > 1 ? 'border-t border-mauve sm:border-t-0' : ''}`}
                    >
                      <dd className="font-display text-3xl font-black text-white">
                        <AnimatedNumber value={s.value} />
                      </dd>
                      <dt className="mt-0.5 flex items-center gap-1.5 font-condensed text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                        <s.icon className="h-3.5 w-3.5" /> {s.label}
                      </dt>
                    </div>
                  ))}
                </dl>
              </div>
            </motion.div>
          )}

          {activeTool === 'beats' && (
            <motion.div
              key="beats"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="card p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <div className="label">Section-wise</div>
                    <h2 className="font-display text-lg font-bold text-white">Pick your beat</h2>
                  </div>
                  <Link to="/news" className="btn-subtle !py-1 text-xs">All news <ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                  {SECTION_ORDER.map((key) => {
                    const s = SECTION_STYLE[key];
                    const info = meta?.sections.find((x) => x.key === key);
                    return (
                      <Link key={key} to={`/news/${key}`} className="card card-hover group flex flex-col overflow-hidden">
                        <div className="relative h-14 overflow-hidden border-b-2 border-mauve">
                          <StoryArt seed={`section-${key}`} section={key} title={info?.label ?? key} />
                        </div>
                        <div className="flex flex-1 flex-col gap-1 p-2.5">
                          <div className="font-display text-sm font-bold text-white leading-tight">{info?.label ?? key}</div>
                          <div className="text-[11px] text-slate-500">{s.subject}</div>
                          <div className="mt-auto flex gap-2 pt-1 text-[11px] font-medium text-slate-400">
                            <span>{info?.articles ?? 0} news</span>
                            <span className="font-bold text-violet-300">{info?.questions ?? 0} Qs</span>
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          )}

          {activeTool === 'lens' && (
            <motion.div
              key="lens"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="card p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Award className="h-5 w-5 text-emerald-300" />
                  <h2 className="font-display text-lg font-bold text-white">Exam lens</h2>
                  <span className="text-xs text-slate-500">— who, where and what to remember</span>
                </div>
                {!digest ? (
                  <Skeleton className="h-28 w-full" />
                ) : hasLens ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    {LENS.map((l) => (
                      <LensGroup key={l.key} label={l.label} icon={l.icon} items={digest.lens[l.key]} />
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-400">Load live stories first to inspect key people, places, schemes, and institutions.</p>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Build your match (compact + expandable advanced filters) */}
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-extrabold text-white">Build your match</h2>
          <Link to="/vault" className="btn-subtle !py-1.5 text-xs">
            <Bookmark className="h-3.5 w-3.5 text-bronze" /> Vault Practice
          </Link>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {(Object.keys(MODE_UI) as ('classic' | 'blitz' | 'survival' | 'mock')[]).map((k) => {
            const ui = MODE_UI[k]!;
            const info = catalog?.modes[k];
            const active = mode === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setMode(k)}
                className={cx(
                  'relative flex items-center gap-3 overflow-hidden rounded-2xl border-2 border-mauve bg-ink-900 p-3 text-left transition-shadow',
                  active ? 'shadow-hard-sm' : 'hover:shadow-hard-sm',
                )}
              >
                {active && <motion.div layoutId="mode-glow" className="absolute inset-0 bg-bronze" />}
                <div className={cx('relative grid h-9 w-9 shrink-0 place-items-center rounded-xl border-2 border-mauve', ui.tile)}>
                  <ui.icon className="h-4 w-4" />
                </div>
                <div className="relative min-w-0">
                  <div className="font-display text-sm font-extrabold text-white">{info?.label ?? k}</div>
                  <div className="text-[11px] font-medium text-slate-200">{ui.perks.join(' · ')}</div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-4 space-y-4">
          {mode === 'mock' && (
            <div className="rounded-xl border-2 border-mauve/40 bg-ink-900/70 p-3 space-y-3">
              <div>
                <div className="label mb-1.5">Negative marking scheme</div>
                <div className="flex flex-wrap gap-1.5">
                  {EXAM_PRESET_OPTS.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setExamPreset(p.key)}
                      className={cx(
                        'rounded-lg border-2 px-2.5 py-1 text-xs font-bold transition',
                        examPreset === p.key ? 'border-mauve bg-mauve text-peach' : 'border-mauve/30 text-slate-300 hover:border-mauve',
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Independent practice scoring patterns only; NewsQuest does not represent UPSC, SSC, or any government body.{' '}
                  <Link to="/sources" className="underline hover:text-white">
                    Official sources
                  </Link>
                </p>
              </div>
              <div>
                <div className="label mb-1.5">Paper length</div>
                <div className="flex flex-wrap gap-1.5">
                  {[15, 25, 50, 100].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCount(n)}
                      className={cx(
                        'rounded-lg border-2 px-3 py-1 font-mono text-xs font-bold transition',
                        count === n ? 'border-mauve bg-bronze text-mauve' : 'border-mauve/30 text-slate-300 hover:border-mauve',
                      )}
                    >
                      {n} Qs
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="label mb-1.5">Sections {sections.length ? `(${sections.length})` : '(all)'}</div>
            <div className="flex flex-wrap gap-1.5">
              {SECTION_ORDER.map((k) => (
                <Toggle
                  key={k}
                  active={sections.includes(k)}
                  onClick={() => toggle(sections, k, setSections)}
                  color={SECTION_STYLE[k].color}
                  count={countForSection(k)}
                >
                  {sectionLabel(k)}
                </Toggle>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-mauve/20 pt-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className="flex items-center gap-2 text-xs font-bold text-slate-300 hover:text-white"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-bronze" />
                <span>
                  Difficulty &amp; Formats {(diffs.length || types.length) ? `(${diffs.length + types.length} active)` : '(all mixed)'}
                </span>
                <ChevronDown className={cx('h-3.5 w-3.5 transition-transform', showFilters && 'rotate-180')} />
              </button>

              {user && (
                <button
                  type="button"
                  onClick={async () => {
                    const next = await api.setAutoSaveWrong(!autoSaveWrong);
                    setAutoSaveWrong(next);
                  }}
                  className={cx(
                    'flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition',
                    autoSaveWrong ? 'border-mauve bg-bronze/35 text-white' : 'border-mauve/30 text-slate-400',
                  )}
                  title="Automatically save wrong answers to your Vault for spaced repetition"
                >
                  <Bookmark className="h-3 w-3 text-bronze" /> Auto-save mistakes: {autoSaveWrong ? 'ON' : 'OFF'}
                </button>
              )}
            </div>

            {mode === 'classic' && (
              <div className="flex items-center gap-3">
                <span className="label">Questions: <b className="text-white">{count}</b></span>
                <input
                  type="range"
                  min={5}
                  max={30}
                  step={5}
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-28 accent-mauve sm:w-36"
                />
              </div>
            )}
          </div>

          <AnimatePresence initial={false}>
            {showFilters && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="space-y-4 rounded-xl border-2 border-mauve/25 bg-ink-900/50 p-3.5">
                  <div>
                    <div className="label mb-1.5">Difficulty {diffs.length ? '' : '(mixed)'}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['easy', 'medium', 'hard', 'expert'] as Difficulty[]).map((d) => (
                        <Toggle
                          key={d}
                          active={diffs.includes(d)}
                          onClick={() => toggle(diffs, d, setDiffs)}
                          color={DIFFICULTY_STYLE[d].color}
                          count={countForDiff(d)}
                        >
                          {DIFFICULTY_STYLE[d].label}
                        </Toggle>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="label mb-1.5">Question types {types.length ? `(${types.length})` : '(all)'}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {catalog ? (
                        Object.entries(catalog.types).map(([k, label]) => (
                          <Toggle
                            key={k}
                            active={types.includes(k)}
                            onClick={() => toggle(types, k, setTypes)}
                            color={PALETTE.bronze}
                            count={countForType(k)}
                          >
                            {label}
                          </Toggle>
                        ))
                      ) : (
                        <Skeleton className="h-8 w-full" />
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="-mx-5 -mb-5 mt-5 flex flex-wrap items-center justify-between gap-3 border-t-2 border-mauve bg-sage px-5 py-3.5 sm:-mx-6 sm:-mb-6 sm:px-6">
          <div className="flex flex-col gap-0.5">
            <div className="text-sm text-slate-300">
              Pool: <b className={cx('font-display text-lg', matchingPool === 0 ? 'text-red-400' : 'text-white')}>{matchingPool}</b> Qs
            </div>
            {matchingPool === 0 && (
              <span className="text-xs font-semibold text-red-400">Clear or adjust filters before starting.</span>
            )}
          </div>
          <button
            onClick={() =>
              start({
                mode,
                sections: sections.length ? sections : undefined,
                difficulties: diffs.length ? diffs : undefined,
                types: types.length ? types : undefined,
                count: mode === 'classic' || mode === 'mock' ? Math.min(count, matchingPool) : undefined,
                examPreset: mode === 'mock' ? examPreset : undefined,
              })
            }
            disabled={starting || matchingPool === 0}
            className="btn-cta ml-auto disabled:cursor-not-allowed disabled:opacity-50"
          >
            {starting ? <Spinner className="h-5 w-5" /> : <Swords className="h-5 w-5" />}{' '}
            {matchingPool === 0
              ? 'No matching questions'
              : `Start ${catalog?.modes[mode]?.label ?? mode}${mode === 'classic' || mode === 'mock' ? ` (${Math.min(count, matchingPool)})` : ''}`}
          </button>
        </div>
      </motion.div>

      {/* Collapsible Power-ups & Scoring reference */}
      <div className="card p-4">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <span className="flex items-center gap-2 font-display text-base font-bold text-white">
            <Coins className="h-4 w-4 text-amber-300" /> Power-ups &amp; Scoring Guide
          </span>
          <ChevronDown className={cx('h-4 w-4 text-slate-400 transition-transform', showGuide && 'rotate-180')} />
        </button>

        <AnimatePresence initial={false}>
          {showGuide && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="mt-4 grid gap-4 border-t border-mauve/20 pt-4 md:grid-cols-2">
                <div className="space-y-2">
                  <div className="label">Power-ups</div>
                  {[
                    { icon: Divide, k: 'fifty' as const, text: 'Remove two wrong options' },
                    { icon: TimerReset, k: 'time' as const, text: 'Add 15 seconds to the clock' },
                    { icon: SkipForward, k: 'skip' as const, text: 'Skip without losing a life or combo' },
                  ].map((p) => (
                    <div key={p.k} className="flex items-center gap-3 rounded-xl border-2 border-mauve bg-ink-900 p-2.5">
                      <p.icon className="h-4 w-4 text-violet-300" />
                      <div className="flex-1">
                        <div className="text-xs font-semibold text-white">{catalog?.powerups[p.k].label ?? p.k}</div>
                        <div className="text-[11px] text-slate-500">{p.text}</div>
                      </div>
                      <span className="flex items-center gap-1 text-xs font-semibold text-amber-300">
                        <Coins className="h-3.5 w-3.5" /> {catalog?.powerups[p.k].cost ?? '8'}
                      </span>
                    </div>
                  ))}
                </div>
                <div>
                  <div className="label mb-2 flex items-center gap-1.5">
                    <Timer className="h-3.5 w-3.5 text-sky-300" /> Scoring
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-400">
                    <li>
                      Base XP: <b className="text-emerald-300">10</b> easy · <b className="text-sky-300">15</b> medium · <b className="text-amber-300">25</b> hard · <b className="text-rose-300">40</b> expert
                    </li>
                    <li>Combo multiplier: +10% per streak answer (up to 2x)</li>
                    <li>Speed bonus: +5 XP under 5s, +2 XP under 10s</li>
                    <li>Coins: 2 per correct answer, +5 per quiz, +10 for a perfect run</li>
                    <li className="flex items-center gap-1">
                      <InfinityIcon className="h-3.5 w-3.5" /> Fresh questions arrive with every news cycle
                    </li>
                  </ul>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
