import { AnimatePresence, motion, type PanInfo } from 'framer-motion';
import { ChevronLeft, ChevronRight, Hand } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cx } from '../lib/format';
import type { ArticleCard as Card } from '../lib/types';
import { ArticleCard } from './ArticleCard';

interface SwipeStoryDeckProps {
  items: Card[];
  emptyMessage?: string;
  hasMore?: boolean;
  onReachEnd?: () => void;
}

export function SwipeStoryDeck({ items, hasMore = false, onReachEnd }: SwipeStoryDeckProps) {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const dragged = useRef(false);

  useEffect(() => {
    setIndex(0);
    setDir(1);
  }, [items.length > 0 ? items[0]?.id : 'empty']);

  useEffect(() => {
    if (index >= items.length && items.length > 0) {
      setIndex(items.length - 1);
    }
  }, [items.length, index]);

  useEffect(() => {
    if (hasMore && onReachEnd && items.length > 0 && index >= items.length - 3) {
      onReachEnd();
    }
  }, [index, items.length, hasMore, onReachEnd]);

  if (!items.length) return null;

  const safeIndex = Math.min(index, items.length - 1);
  const current = items[safeIndex];
  const nextCard = items[(safeIndex + 1) % items.length];

  const step = (delta: number) => {
    if (items.length <= 1) return;
    setDir(delta > 0 ? 1 : -1);
    setIndex((prev) => {
      const next = prev + delta;
      if (next < 0) return items.length - 1;
      if (next >= items.length) return 0;
      return next;
    });
  };

  const onDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const swipedLeft = info.offset.x < -55 || info.velocity.x < -320;
    const swipedRight = info.offset.x > 55 || info.velocity.x > 320;
    if (swipedLeft) step(1);
    else if (swipedRight) step(-1);
    window.setTimeout(() => {
      dragged.current = false;
    }, 80);
  };

  const variants = {
    enter: (d: number) => ({ x: d > 0 ? 240 : -240, opacity: 0, rotate: d > 0 ? 4 : -4, scale: 0.96 }),
    center: { x: 0, opacity: 1, rotate: 0, scale: 1 },
    exit: (d: number) => ({ x: d > 0 ? -240 : 240, opacity: 0, rotate: d > 0 ? -5 : 5, scale: 0.95 }),
  };

  return (
    <div className="space-y-4">
      <div className="relative mx-auto max-w-2xl pb-3 pr-2">
        {items.length > 1 && (
          <div
            aria-hidden
            className="card pointer-events-none absolute inset-0 translate-x-2 translate-y-2 border-mauve/60 bg-ink-900 opacity-75"
          >
            <div className="p-5 opacity-30">
              <div className="font-display text-lg font-bold text-white line-clamp-1">{nextCard.title}</div>
            </div>
          </div>
        )}

        <div className="relative overflow-hidden">
          <AnimatePresence mode="wait" custom={dir}>
            <motion.div
              key={current.id}
              custom={dir}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              drag={items.length > 1 ? 'x' : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.45}
              onDragStart={() => {
                dragged.current = true;
              }}
              onDragEnd={onDragEnd}
              onClickCapture={(e) => {
                if (dragged.current) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              className="cursor-grab touch-pan-y active:cursor-grabbing"
            >
              <ArticleCard a={current} featured />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={items.length <= 1}
            aria-label="Previous story"
            className="btn-ghost !px-3 !py-2"
          >
            <ChevronLeft className="h-4 w-4" /> Prev
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            disabled={items.length <= 1}
            aria-label="Next story"
            className="btn-primary !px-3 !py-2"
          >
            Next <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1 font-condensed text-xs uppercase tracking-[0.14em] text-slate-500 sm:inline-flex">
            <Hand className="h-3.5 w-3.5" /> Swipe card
          </span>
          <span className="chip !py-1 font-mono text-xs">
            {safeIndex + 1} / {items.length}
          </span>
        </div>
      </div>

      {items.length > 1 && items.length <= 16 && (
        <div className="mx-auto flex max-w-2xl justify-center gap-1.5">
          {items.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              aria-label={`Story ${idx + 1}`}
              onClick={() => {
                setDir(idx > safeIndex ? 1 : -1);
                setIndex(idx);
              }}
              className={cx(
                'h-2 transition-all',
                idx === safeIndex ? 'w-6 bg-mauve' : 'w-2 bg-mauve/25 hover:bg-mauve/60',
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
}
