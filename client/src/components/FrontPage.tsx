import { AnimatePresence, motion, useReducedMotion, type PanInfo } from 'framer-motion';
import { ArrowRight, BrainCircuit, ChevronLeft, ChevronRight, Hand } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLive } from '../contexts/LiveContext';
import { cx, timeAgo } from '../lib/format';
import { SECTION_STYLE } from '../lib/sections';
import type { ArticleCard } from '../lib/types';
import { useStartQuiz } from '../lib/useStartQuiz';
import { SaveStoryButton } from './SaveStoryButton';
import { StarStoryButton } from './StarStoryButton';
import { StoryArt } from './StoryArt';
import { SectionBadge, SourceBadge, Spinner, sectionLabel } from './ui';

const ROTATE_MS = 9000;
const TICK_MS = 250;

export function FrontPage({ stories }: { stories: ArticleCard[] | null }) {
  const { status } = useLive();
  const { start, starting } = useStartQuiz();
  const reduced = useReducedMotion();
  const [idx, setIdx] = useState(0);
  const [dir, setDir] = useState(1);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const dragged = useRef(false);

  const pages = stories ?? [];
  const n = pages.length;
  const firstId = pages[0]?.id ?? 'empty';

  useEffect(() => {
    setIdx(0);
    setDir(1);
    setElapsed(0);
  }, [firstId]);

  useEffect(() => {
    if (n > 0 && idx >= n) setIdx(n - 1);
  }, [n, idx]);

  const auto = !reduced && n > 1;
  const cur = n ? idx % n : 0;
  const lead = n ? pages[cur] : null;
  const nextLead = n > 1 ? pages[(cur + 1) % n] : null;
  const more = n > 2 ? [pages[(cur + 1) % n], pages[(cur + 2) % n]] : n === 2 ? [pages[(cur + 1) % n]] : [];

  useEffect(() => {
    if (!auto || paused) return;
    const t = window.setInterval(() => {
      if (!document.hidden) setElapsed((e) => e + TICK_MS);
    }, TICK_MS);
    return () => window.clearInterval(t);
  }, [auto, paused]);

  useEffect(() => {
    if (elapsed < ROTATE_MS || n <= 1) return;
    setDir(1);
    setIdx((i) => (i + 1) % n);
    setElapsed(0);
  }, [elapsed, n]);

  const step = (delta: number) => {
    if (n <= 1) return;
    setDir(delta > 0 ? 1 : -1);
    setIdx((i) => (i + delta + n) % n);
    setElapsed(0);
  };

  const onDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const swipedLeft = info.offset.x < -55 || info.velocity.x < -300;
    const swipedRight = info.offset.x > 55 || info.velocity.x > 300;
    if (swipedLeft) step(1);
    else if (swipedRight) step(-1);
    window.setTimeout(() => {
      dragged.current = false;
    }, 90);
  };

  const deckVariants = {
    enter: (d: number) =>
      reduced ? { opacity: 0 } : { x: d > 0 ? 240 : -240, opacity: 0, rotate: d > 0 ? 5 : -5, scale: 0.96 },
    center: { x: 0, opacity: 1, rotate: 0, scale: 1 },
    exit: (d: number) =>
      reduced ? { opacity: 0 } : { x: d > 0 ? -240 : 240, opacity: 0, rotate: d > 0 ? -6 : 6, scale: 0.94 },
  };

  const date = new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const style = lead ? SECTION_STYLE[lead.section] : null;

  return (
    <div
      className="space-y-3"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className="relative overflow-visible pb-3 pr-2">
        {n > 2 && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 translate-x-2 translate-y-2.5 rotate-[1.4deg] border-2 border-mauve bg-bronze"
          />
        )}
        {n > 1 && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 translate-x-1 translate-y-1.5 -rotate-[0.7deg] border-2 border-mauve bg-sage p-4 opacity-90 sm:p-5"
          >
            {nextLead && (
              <div className="opacity-25">
                <div className="dateline border-b border-mauve pb-1 !text-[11px]">Up next</div>
                <div className="mt-2 font-display text-xl font-black text-mauve line-clamp-2">{nextLead.title}</div>
              </div>
            )}
          </div>
        )}

        {!lead ? (
          <article aria-label="Latest editions" className="relative border-2 border-mauve bg-sage p-4 shadow-hard-lg sm:p-5">
            <div className="dateline flex justify-between gap-2 whitespace-nowrap border-b border-mauve pb-1 !text-[11px] !tracking-wider">
              <span>Latest editions</span>
              <span className="hidden sm:inline">{date}</span>
              <span>
                <span className="hidden sm:inline">{status?.mode === 'live' ? 'Live wires' : 'Ready'} · </span>
                {status?.intervalMinutes ?? 15} min
              </span>
            </div>
            <div className="py-1.5 text-center">
              <span className="nameplate text-[length:clamp(1.5rem,8vw,2.6rem)] sm:text-5xl">The NewsQuest</span>
            </div>
            <div className="border-t-[3px] border-mauve" />
            <div className="mt-[2px] border-t border-mauve" />
            {stories === null ? (
              <div className="mt-4 space-y-3" aria-hidden>
                <div className="skeleton h-4 w-28" />
                <div className="skeleton h-7 w-full" />
                <div className="skeleton h-40 w-full" />
              </div>
            ) : (
              <p className="py-16 text-center italic text-slate-500">Connect to the internet or tap Refresh in Sources to load live stories.</p>
            )}
          </article>
        ) : (
          <div className="relative overflow-hidden p-1 -m-1">
            <AnimatePresence mode="wait" custom={dir} initial={false}>
              <motion.article
                key={lead.id}
                aria-label="Latest editions"
                custom={dir}
                variants={deckVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ type: 'spring', stiffness: 320, damping: 27 }}
                drag={n > 1 ? 'x' : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.45}
                whileDrag={{ rotate: -1.5, scale: 0.985 }}
                onDragStart={() => {
                  dragged.current = true;
                  setPaused(true);
                }}
                onDragEnd={(ev, info) => {
                  setPaused(false);
                  onDragEnd(ev, info);
                }}
                onClickCapture={(e) => {
                  if (dragged.current) {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
                className={cx(
                  'relative border-2 border-mauve bg-sage p-4 shadow-hard-lg sm:p-5',
                  n > 1 && 'cursor-grab touch-pan-y active:cursor-grabbing',
                )}
              >
                <div className="dateline flex justify-between gap-2 whitespace-nowrap border-b border-mauve pb-1 !text-[11px] !tracking-wider">
                  <span>Latest editions</span>
                  <span className="hidden sm:inline">{date}</span>
                  <span>
                    <span className="hidden sm:inline">{status?.mode === 'live' ? 'Live wires' : 'Ready'} · </span>
                    {status?.intervalMinutes ?? 15} min
                  </span>
                </div>

                <div className="py-1.5 text-center">
                  <span className="nameplate text-[length:clamp(1.5rem,8vw,2.6rem)] sm:text-5xl">The NewsQuest</span>
                </div>

                <div className="border-t-[3px] border-mauve" />
                <div className="mt-[2px] border-t border-mauve" />

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <SectionBadge section={lead.section} />
                  <SourceBadge source={lead.source} />
                  <span className="dateline ml-auto !text-[11px]">{timeAgo(lead.publishedAt)}</span>
                  <StarStoryButton articleId={lead.id} variant="icon" />
                </div>

                <Link to={`/article/${lead.id}`} className="group mt-2 block">
                  <h2 className="line-clamp-3 font-display text-2xl font-black leading-[1.08] text-mauve sm:text-[1.75rem]">
                    <span className="headline-link">{lead.title}</span>
                  </h2>
                </Link>

                <div className="mt-3 grid gap-3 sm:grid-cols-[44%_1fr]">
                  <figure className="group relative h-36 overflow-hidden border-2 border-mauve bg-ink-900 sm:h-36">
                    {lead.image && !broken.has(lead.id) ? (
                      <img
                        src={lead.image}
                        alt=""
                        draggable={false}
                        referrerPolicy="no-referrer"
                        className="photo h-full w-full object-cover"
                        onError={() => setBroken((b) => new Set(b).add(lead.id))}
                      />
                    ) : (
                      <StoryArt seed={lead.id} section={lead.section} title={lead.title} />
                    )}
                    <figcaption className="absolute bottom-1.5 left-1.5 max-w-[90%] bg-mauve px-1.5 py-0.5 font-condensed text-[11px] font-semibold uppercase leading-tight tracking-wider text-peach">
                      {style?.subject}
                    </figcaption>
                  </figure>

                  <div className="flex min-w-0 flex-col justify-between">
                    <p className="line-clamp-4 text-[13.5px] leading-relaxed text-slate-300">
                      {lead.tldr || lead.description}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-1">
                      <Link to={`/article/${lead.id}`} className="dateline !text-[11px] !tracking-wider !text-mauve hover:underline">
                        Read full brief →
                      </Link>
                      {lead.questionCount > 0 && <SaveStoryButton articleId={lead.id} variant="card" />}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-3 bg-mauve px-3 py-2.5 text-peach">
                  <BrainCircuit className="h-6 w-6 shrink-0" />
                  <div className="min-w-0 flex-1 overflow-hidden leading-tight">
                    <div className="font-display text-lg font-black sm:text-xl">
                      {lead.questionCount} {lead.questionCount === 1 ? 'question' : 'questions'}
                    </div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-peach/90 sm:text-[11px]">printed from this story</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => start({ mode: 'article', articleId: lead.id })}
                    disabled={starting || !lead.questionCount}
                    className="btn-cta-invert shrink-0 !min-h-0 !px-4 !py-2 !text-sm"
                  >
                    {starting && <Spinner className="h-4 w-4" />} Quiz me <ArrowRight className="cta-arrow h-4 w-4" />
                  </button>
                </div>

                {more.length > 0 && (
                  <div className={cx('mt-3 grid border-t border-mauve pt-2', more.length > 1 && 'grid-cols-2 divide-x divide-mauve')}>
                    {more.map((m, i) => (
                      <Link key={m.id} to={`/article/${m.id}`} className={cx('group block py-1', i ? 'pl-3' : 'pr-3')}>
                        <div className="font-condensed text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          {sectionLabel(m.section)} · {timeAgo(m.publishedAt)}
                        </div>
                        <div className="mt-0.5 line-clamp-2 font-display text-[13.5px] font-bold leading-snug text-mauve">
                          <span className="headline-link">{m.title}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </motion.article>
            </AnimatePresence>
          </div>
        )}
      </div>

      {n > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={n <= 1}
              aria-label="Previous story"
              className="btn-ghost !px-2.5 !py-1.5 !text-xs"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              disabled={n <= 1}
              aria-label="Next story"
              className="btn-primary !px-2.5 !py-1.5 !text-xs"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {auto && (
            <div className="h-1 flex-1 bg-mauve/10" aria-hidden>
              <div className="h-full bg-mauve transition-[width] duration-200" style={{ width: `${Math.min(100, (elapsed / ROTATE_MS) * 100)}%` }} />
            </div>
          )}

          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-1 font-condensed text-[11px] uppercase tracking-[0.14em] text-slate-500 sm:inline-flex">
              <Hand className="h-3 w-3" /> Swipe card
            </span>
            <span className="chip !py-0.5 font-mono text-[11px]">
              {cur + 1} / {n}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
