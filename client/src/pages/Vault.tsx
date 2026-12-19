import { AnimatePresence, motion } from 'framer-motion';
import {
  Bookmark,
  CheckCircle2,
  ChevronDown,
  Circle,
  Download,
  ExternalLink,
  Filter,
  GraduationCap,
  Newspaper,
  Play,
  Star,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { QuestionBody, QuestionOptions as Options } from '../components/QuestionView';
import { SaveStoryButton } from '../components/SaveStoryButton';
import {
  DifficultyBadge,
  EmptyState,
  PageHeader,
  ProgressRing,
  SectionBadge,
  Skeleton,
  SourceBadge,
  Spinner,
  sectionLabel,
  sourceHome,
} from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useLive } from '../contexts/LiveContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { cx, timeAgo } from '../lib/format';
import { openInDefaultBrowser, safeExternalUrl } from '../lib/native';
import { DIFFICULTY_STYLE, PALETTE, SECTION_ORDER } from '../lib/sections';
import type { Difficulty, SectionKey, StarredNewsItem, VaultItem } from '../lib/types';
import { useStartQuiz } from '../lib/useStartQuiz';

type Filters = { section?: SectionKey; difficulty?: Difficulty; type?: string; mastered?: '0' | '1' | 'due' };

function Item({ it, index, onChange, onRemove }: { it: VaultItem; index: number; onChange: (it: VaultItem) => void; onRemove: () => void }) {
  const { toast, achievements } = useToast();
  const { meta } = useLive();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(it.note);
  const [savingNote, setSavingNote] = useState(false);
  const q = it.question;
  const link = safeExternalUrl(q?.source?.link);
  const portal = q?.source ? sourceHome(q.source.source) : '';

  const patch = async (p: { note?: string; mastered?: boolean }) => {
    try {
      const r = await api.updateSaved(it.questionId, p);
      onChange({ ...it, ...p });
      achievements(r.achievements);
      return true;
    } catch (e) {
      toast((e as Error).message, 'error');
      return false;
    }
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -40, transition: { duration: 0.2 } }}
      transition={{ delay: Math.min(index * 0.03, 0.3) }}
      className={cx('card overflow-hidden', it.mastered && '!border-emerald-400/25')}
    >
      <div className="flex items-center gap-3 p-4">
        <button
          onClick={() => patch({ mastered: !it.mastered })}
          aria-label={it.mastered ? 'Mark as not mastered' : 'Mark as mastered'}
          className="shrink-0 text-slate-500 transition hover:text-emerald-300"
        >
          {it.mastered ? <CheckCircle2 className="h-6 w-6 text-emerald-400" /> : <Circle className="h-6 w-6" />}
        </button>
        <button onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className={cx('line-clamp-2 flex-1 text-sm', it.mastered ? 'text-slate-400' : 'text-slate-100')}>
            {q?.prompt ?? 'This question is no longer available.'}
          </span>
          <span className="hidden shrink-0 items-center gap-2 md:flex">
            <SectionBadge section={it.section} />
            <DifficultyBadge d={it.difficulty} />
          </span>
          <motion.span animate={{ rotate: open ? 180 : 0 }}>
            <ChevronDown className="h-4 w-4 text-slate-500" />
          </motion.span>
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open && q && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
            <div className="space-y-4 border-t-2 border-mauve p-5">
              <div className="flex flex-wrap gap-2 text-[11px] text-slate-500">
                <span className="chip !py-0.5 !text-[11px]">{meta?.questionTypes[q.type] ?? q.type}</span>
                <span>Saved {timeAgo(it.savedAt)}</span>
                {it.attempts > 0 && (
                  <span>
                    • Practised ({it.attempts}) ({it.correct} correct)
                  </span>
                )}
              </div>
              <QuestionBody q={q} compact />
              <Options q={q} answer={q.answer} compact />
              <div className="rounded-xl border-2 border-mauve bg-success p-3 text-sm text-mauve">
                <b>Why:</b> <span className="whitespace-pre-line">{q.explanation}</span>
              </div>
              <div>
                <label className="label mb-1.5 flex items-center gap-1.5" htmlFor={`note-${it.questionId}`}>
                  <StickyNote className="h-3.5 w-3.5" /> Your note
                </label>
                <textarea
                  id={`note-${it.questionId}`}
                  value={note}
                  maxLength={500}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="Mnemonic, related fact, page reference..."
                  className="input resize-y"
                />
                {note !== it.note && (
                  <button
                    onClick={async () => {
                      setSavingNote(true);
                      if (await patch({ note })) toast('Note saved', 'success');
                      setSavingNote(false);
                    }}
                    className="btn-subtle mt-2 text-xs"
                  >
                    {savingNote && <Spinner className="h-3 w-3" />} Save note
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/article/${q.articleId}`} className="btn-ghost !py-1.5 text-xs">
                  Read the story
                </Link>
                {link && (
                  <button
                    type="button"
                    onClick={() => openInDefaultBrowser(link)}
                    className="btn-ghost !py-1.5 text-xs"
                  >
                    Source <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                )}
                {portal && (
                  <a
                    href={portal}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-ghost !py-1.5 font-mono text-[11px]"
                  >
                    {portal.replace(/^https?:\/\//, '')} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  onClick={async () => {
                    try {
                      await api.unsave(it.questionId);
                      onRemove();
                    } catch (e) {
                      toast((e as Error).message, 'error');
                    }
                  }}
                  className="btn-ghost ml-auto !py-1.5 text-xs hover:!bg-danger hover:!text-black"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function StarredNewsCard({
  item,
  index,
  onNoteSave,
  onUnstar,
}: {
  item: StarredNewsItem;
  index: number;
  onNoteSave: (articleId: string, note: string) => void;
  onUnstar: (articleId: string) => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(item.note);
  const [savingNote, setSavingNote] = useState(false);
  const link = safeExternalUrl(item.link);
  const portal = sourceHome(item.source);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -40, transition: { duration: 0.2 } }}
      transition={{ delay: Math.min(index * 0.03, 0.3) }}
      className="card overflow-hidden border-amber-400/25"
    >
      <div className="flex items-center gap-3 p-4">
        <button
          type="button"
          onClick={() => onUnstar(item.articleId)}
          aria-label="Unstar news from Vault"
          title="Remove star"
          className="shrink-0 text-amber-300 transition hover:text-amber-200"
        >
          <Star className="h-5 w-5 fill-current" />
        </button>
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <div className="min-w-0 flex-1">
            <div className="line-clamp-2 font-display text-sm font-bold text-white">{item.title}</div>
            {(item.tldr || item.description) && (
              <div className="mt-1 line-clamp-1 text-xs text-slate-400">{item.tldr || item.description}</div>
            )}
          </div>
          <span className="hidden shrink-0 items-center gap-2 md:flex">
            <SectionBadge section={item.section} />
            <SourceBadge source={item.source} />
          </span>
          <motion.span animate={{ rotate: open ? 180 : 0 }}>
            <ChevronDown className="h-4 w-4 text-slate-500" />
          </motion.span>
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
            <div className="space-y-4 border-t-2 border-mauve p-5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <SectionBadge section={item.section} />
                <SourceBadge source={item.source} />
                <span>Published {timeAgo(item.publishedAt)}</span>
                <span>• Starred {timeAgo(item.savedAt)}</span>
              </div>
              {item.tldr && (
                <div className="rounded-xl border-2 border-mauve bg-ink-900 p-3 text-sm text-slate-200">
                  <b>60-second brief:</b> {item.tldr}
                </div>
              )}
              {item.bullets.length > 0 && (
                <ul className="space-y-1.5 text-sm text-slate-300">
                  {item.bullets.slice(0, 5).map((b, bi) => (
                    <li key={bi} className="flex gap-2">
                      <span className="font-mono text-xs font-bold text-mauve">{bi + 1}.</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}
              {!item.bullets.length && item.description && (
                <p className="text-sm leading-relaxed text-slate-300">{item.description}</p>
              )}
              <div>
                <label className="label mb-1.5 flex items-center gap-1.5" htmlFor={`news-note-${item.articleId}`}>
                  <StickyNote className="h-3.5 w-3.5" /> Your revision note
                </label>
                <textarea
                  id={`news-note-${item.articleId}`}
                  value={note}
                  maxLength={500}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="Prelims/Mains takeaway, linked article, syllabus tag..."
                  className="input resize-y"
                />
                {note !== item.note && (
                  <button
                    type="button"
                    disabled={savingNote}
                    onClick={async () => {
                      setSavingNote(true);
                      try {
                        await api.updateStarredNews(item.articleId, { note });
                        onNoteSave(item.articleId, note);
                        toast('Note saved', 'success');
                      } catch (e) {
                        toast((e as Error).message, 'error');
                      } finally {
                        setSavingNote(false);
                      }
                    }}
                    className="btn-subtle mt-2 text-xs"
                  >
                    {savingNote && <Spinner className="h-3 w-3" />} Save note
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/article/${item.articleId}`} className="btn-primary !py-1.5 text-xs">
                  Read full brief
                </Link>
                {item.questionCount > 0 && <SaveStoryButton articleId={item.articleId} variant="ghost" className="!py-1.5 text-xs" />}
                {link && (
                  <button
                    type="button"
                    onClick={() => openInDefaultBrowser(link)}
                    className="btn-ghost !py-1.5 text-xs"
                  >
                    Source <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                )}
                {portal && (
                  <a
                    href={portal}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-ghost !py-1.5 font-mono text-[11px]"
                  >
                    {portal.replace(/^https?:\/\//, '')} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onUnstar(item.articleId)}
                  className="btn-ghost ml-auto !py-1.5 text-xs hover:!bg-danger hover:!text-black"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export function VaultPage() {
  const { user, loading: authLoading, continueInstant } = useAuth();
  const { meta, starredIds, toggleStar } = useLive();
  const { start, starting } = useStartQuiz();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') === 'news' ? 'news' : 'questions';
  const setTab = (next: 'questions' | 'news') => {
    const p = new URLSearchParams(sp);
    if (next === 'news') p.set('tab', 'news');
    else p.delete('tab');
    setSp(p, { replace: true });
  };

  const [filters, setFilters] = useState<Filters>({});
  const [data, setData] = useState<{ items: VaultItem[]; total: number; mastered: number; due?: number } | null>(null);
  const [loading, setLoading] = useState(false);

  const [newsSection, setNewsSection] = useState<SectionKey | ''>('');
  const [newsQuery, setNewsQuery] = useState('');
  const [starredData, setStarredData] = useState<{ items: StarredNewsItem[]; total: number } | null>(null);
  const [loadingNews, setLoadingNews] = useState(false);

  const [autoSaveWrong, setAutoSaveWrong] = useState(() => api.autoSaveWrong());

  useEffect(() => {
    if (!user) return;
    const ac = new AbortController();
    setLoading(true);
    api
      .vault(filters, { signal: ac.signal })
      .then((d) => setData(d))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setData({ items: [], total: 0, mastered: 0 });
      })
      .finally(() => setLoading(false));
    return () => {
      ac.abort();
    };
  }, [user?.id, filters]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setLoadingNews(true);
    api
      .starredNews({ section: newsSection || undefined, q: newsQuery || undefined })
      .then((d) => {
        if (!cancelled) setStarredData(d);
      })
      .catch(() => {
        if (!cancelled) setStarredData({ items: [], total: 0 });
      })
      .finally(() => {
        if (!cancelled) setLoadingNews(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, newsSection, newsQuery, starredIds.size]);

  const practiceIds = useMemo(() => (data?.items ?? []).filter((i) => i.question && !i.mastered).map((i) => i.questionId), [data]);
  const dueIds = useMemo(() => {
    const now = Date.now();
    return (data?.items ?? [])
      .filter((i) => i.question && !i.mastered && (i.nextReviewAt ?? i.savedAt) <= now)
      .map((i) => i.questionId);
  }, [data]);
  const set = (k: keyof Filters, v: string) => setFilters((f) => ({ ...f, [k]: v || undefined }));

  if (!authLoading && !user) {
    return (
      <EmptyState icon={<Bookmark className="h-6 w-6" />} title="No active local profile selected">
        Your Study Vault stores saved MCQs and starred news offline on this device. Open your local Reader profile in one tap or switch profiles.
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => void continueInstant()} className="btn-primary">
            Open Study Vault
          </button>
          <Link to="/login" className="btn-ghost">
            Switch profile
          </Link>
        </div>
      </EmptyState>
    );
  }
  if (authLoading) {
    return (
      <div className="space-y-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-16 w-full rounded-2xl" />
        ))}
      </div>
    );
  }

  const masteredFrac = data && data.total ? data.mastered / data.total : 0;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Revision deck"
        title={
          <>
            Study <span className="text-accent">Vault</span>
          </>
        }
        actions={
          tab === 'questions' ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void api.exportVault('pdf')} className="btn-primary text-sm">
                <Download className="h-4 w-4" /> PDF
              </button>
              <button type="button" onClick={() => void api.exportVault('csv')} className="btn-ghost text-sm">
                <Download className="h-4 w-4" /> CSV
              </button>
              <button type="button" onClick={() => void api.exportVault('json')} className="btn-ghost text-sm">
                <Download className="h-4 w-4" /> JSON
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void api.exportStarredNews('pdf')} className="btn-primary text-sm">
                <Download className="h-4 w-4" /> PDF
              </button>
              <button type="button" onClick={() => void api.exportStarredNews('json')} className="btn-ghost text-sm">
                <Download className="h-4 w-4" /> JSON
              </button>
            </div>
          )
        }
      >
        Saved questions and starred news briefs stored locally on your device for offline exam revision.
      </PageHeader>

      <div className="flex flex-wrap gap-2 border-b-2 border-mauve/25 pb-3">
        <button
          type="button"
          onClick={() => setTab('questions')}
          className={cx('btn-ghost !py-2 text-xs sm:text-sm', tab === 'questions' && '!bg-mauve !text-peach')}
        >
          <Bookmark className="h-4 w-4" /> Questions ({data?.total ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('news')}
          className={cx('btn-ghost !py-2 text-xs sm:text-sm', tab === 'news' && '!bg-mauve !text-peach')}
        >
          <Star className={cx('h-4 w-4', tab === 'news' && 'fill-current')} /> Starred News ({starredData?.total ?? starredIds.size})
        </button>
      </div>

      {tab === 'questions' ? (
        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside className="space-y-6">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card flex flex-col items-center p-6 text-center">
            <ProgressRing value={masteredFrac} size={140} stroke={14} color={PALETTE.mauve} />
            <div>
              <div className="font-display text-4xl font-black text-white">{data?.mastered ?? 0}</div>
              <div className="text-[11px] font-medium text-slate-400">of {data?.total ?? 0} mastered</div>
            </div>
          </motion.div>
          <button
            disabled={!(dueIds.length || practiceIds.length) || starting}
            onClick={() => start({ mode: 'practice', questionIds: (dueIds.length ? dueIds : practiceIds).slice(0, 30) })}
            className="btn-cta mt-6 w-full !px-4 !text-sm !tracking-[0.12em]"
          >
            {starting ? <Spinner className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {dueIds.length ? `Review (${Math.min(dueIds.length, 30)}) due now` : `Practise (${Math.min(practiceIds.length, 30)}) unmastered`}
          </button>
          <p className="mt-2 text-[11px] text-slate-500">Spaced intervals (1d → 3d → 7d) + your filters below.</p>
          <button
            type="button"
            onClick={async () => {
              const next = await api.setAutoSaveWrong(!autoSaveWrong);
              setAutoSaveWrong(next);
            }}
            className={cx(
              'mt-3 w-full rounded-xl border-2 px-3 py-2 text-xs font-bold transition',
              autoSaveWrong ? 'border-mauve bg-bronze/30 text-white' : 'border-mauve/30 text-slate-400',
            )}
          >
            Auto-save quiz mistakes: {autoSaveWrong ? 'ON' : 'OFF'}
          </button>

          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="card space-y-4 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Filter className="h-4 w-4 text-violet-300" /> Filters
            </div>
            <div>
              <label className="block">
                <span className="label mb-1 block">Section</span>
                <select className="input" value={filters.section ?? ''} onChange={(e) => set('section', e.target.value)}>
                  <option value="">All sections</option>
                  {SECTION_ORDER.map((k) => (
                    <option key={k} value={k}>
                      {sectionLabel(k)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div>
              <label className="block">
                <span className="label mb-1 block">Difficulty</span>
                <select className="input" value={filters.difficulty ?? ''} onChange={(e) => set('difficulty', e.target.value)}>
                  <option value="">Any</option>
                  {(Object.keys(DIFFICULTY_STYLE) as Difficulty[]).map((d) => (
                    <option key={d} value={d}>
                      {DIFFICULTY_STYLE[d].label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div>
              <label className="block">
                <span className="label mb-1 block">Question type</span>
                <select className="input" value={filters.type ?? ''} onChange={(e) => set('type', e.target.value)}>
                  <option value="">All types</option>
                  {Object.entries(meta?.questionTypes ?? {}).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div>
              <span className="label mb-1 block">Status</span>
              <div className="grid grid-cols-2 gap-1 rounded-xl border-2 border-mauve bg-ink-900 p-1 text-xs">
                {(
                  [
                    ['due', `Due (${data?.due ?? 0})`],
                    ['', 'All'],
                    ['0', 'Learning'],
                    ['1', 'Mastered'],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={v}
                    onClick={() => set('mastered', v)}
                    className={cx('rounded-lg py-1.5 font-bold transition', (filters.mastered ?? '') === v ? 'bg-mauve text-peach' : 'text-slate-300 hover:bg-sage hover:text-white')}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        </aside>

        <section className="space-y-3">
          {loading && !data ? (
            Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16 w-full rounded-2xl" />)
          ) : data && data.items.length ? (
            <AnimatePresence initial={false}>
              {data.items.map((it, i) => (
                <Item
                  key={it.questionId}
                  it={it}
                  index={i}
                  onChange={(n) =>
                    setData((d) =>
                      d
                        ? {
                            ...d,
                            items: d.items.map((x) => (x.questionId === n.questionId ? n : x)),
                            mastered: d.mastered + (n.mastered === it.mastered ? 0 : n.mastered ? 1 : -1),
                          }
                        : d
                    )
                  }
                  onRemove={() =>
                    setData((d) =>
                      d
                        ? {
                            ...d,
                            items: d.items.filter((x) => x.questionId !== it.questionId),
                            total: d.total - 1,
                            mastered: d.mastered - (it.mastered ? 1 : 0),
                          }
                        : d
                    )
                  }
                />
              ))}
            </AnimatePresence>
          ) : (
            <EmptyState icon={<GraduationCap className="h-6 w-6" />} title={Object.keys(filters).some((k) => filters[k as keyof Filters]) ? 'Nothing matches these filters' : 'Nothing saved yet'}>
              Save questions from any quiz review to revise them here.{' '}
              <Link to="/arena" className="text-violet-300 hover:underline">
                Play a quiz
              </Link>
            </EmptyState>
          )}
        </section>
      </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="space-y-4">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card flex flex-col items-center p-6 text-center">
              <div className="grid h-14 w-14 place-items-center border-2 border-mauve bg-amber-400/20 text-amber-300">
                <Star className="h-7 w-7 fill-current" />
              </div>
              <div className="mt-3 font-display text-4xl font-black text-white">{starredData?.total ?? starredIds.size}</div>
              <div className="text-[11px] font-medium text-slate-400">starred stories saved offline</div>
            </motion.div>
            <div className="card space-y-4 p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Filter className="h-4 w-4 text-amber-300" /> Filters
              </div>
              <label className="block">
                <span className="label mb-1 block">Search</span>
                <input
                  type="search"
                  value={newsQuery}
                  onChange={(e) => setNewsQuery(e.target.value)}
                  placeholder="Headline, keyword, note..."
                  className="input"
                />
              </label>
              <label className="block">
                <span className="label mb-1 block">Section</span>
                <select className="input" value={newsSection} onChange={(e) => setNewsSection((e.target.value || '') as SectionKey | '')}>
                  <option value="">All sections</option>
                  {SECTION_ORDER.map((k) => (
                    <option key={k} value={k}>
                      {sectionLabel(k)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </aside>

          <section className="space-y-3">
            {loadingNews && !starredData ? (
              Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-20 w-full rounded-2xl" />)
            ) : starredData && starredData.items.length ? (
              <AnimatePresence initial={false}>
                {starredData.items.map((item, idx) => (
                  <StarredNewsCard
                    key={item.articleId}
                    item={item}
                    index={idx}
                    onNoteSave={(articleId, note) =>
                      setStarredData((prev) =>
                        prev
                          ? {
                              ...prev,
                              items: prev.items.map((x) => (x.articleId === articleId ? { ...x, note } : x)),
                            }
                          : prev,
                      )
                    }
                    onUnstar={(articleId) => {
                      void toggleStar(articleId).then((stillStarred) => {
                        if (!stillStarred) {
                          setStarredData((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  items: prev.items.filter((x) => x.articleId !== articleId),
                                  total: Math.max(0, prev.total - 1),
                                }
                              : prev,
                          );
                        }
                      });
                    }}
                  />
                ))}
              </AnimatePresence>
            ) : (
              <EmptyState
                icon={<Newspaper className="h-6 w-6 text-amber-300" />}
                title={newsSection || newsQuery ? 'No starred news matches these filters' : 'No starred news yet'}
              >
                Tap the <b>Star</b> icon on any headline card or story brief to save it here for offline reading and revision notes.{' '}
                <Link to="/news" className="text-violet-300 hover:underline">
                  Browse Latest News
                </Link>
              </EmptyState>
            )}
          </section>
        </div>
      )}
    </div>
  );
}