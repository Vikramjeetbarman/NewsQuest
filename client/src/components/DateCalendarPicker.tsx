import { AnimatePresence, motion } from 'framer-motion';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { cx } from '../lib/format';

interface DateItem {
  day: string;
  count: number;
}

interface DateCalendarPickerProps {
  availableDates: DateItem[];
  selectedDay: string | null;
  onSelectDay: (day: string | null) => void;
  rightSlot?: ReactNode;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function fmtHumanDate(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function dayAgeDays(day: string, todayStr: string): number {
  const targetMs = Date.parse(`${day}T00:00:00Z`);
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  if (Number.isNaN(targetMs) || Number.isNaN(todayMs)) return 0;
  return Math.floor((todayMs - targetMs) / 86_400_000);
}

function fmtShort(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function DateCalendarPicker({ availableDates, selectedDay, onSelectDay, rightSlot }: DateCalendarPickerProps) {
  const [open, setOpen] = useState(false);
  const todayStr = useMemo(
    () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now()),
    [],
  );

  const countMap = useMemo(() => new Map(availableDates.map((d) => [d.day, d.count])), [availableDates]);

  const initialYm = useMemo(() => {
    const ref = selectedDay || availableDates[0]?.day || new Date().toISOString().slice(0, 10);
    const [y, m] = ref.split('-').map(Number);
    return { year: y, month: m - 1 };
  }, [selectedDay, availableDates]);

  const [ym, setYm] = useState(initialYm);

  useEffect(() => {
    if (!selectedDay) return;
    const [y, m] = selectedDay.split('-').map(Number);
    if (y && m) setYm({ year: y, month: m - 1 });
  }, [selectedDay]);

  const monthCells = useMemo(() => {
    const first = new Date(Date.UTC(ym.year, ym.month, 1));
    const startWeekday = first.getUTCDay();
    const daysInMonth = new Date(Date.UTC(ym.year, ym.month + 1, 0)).getUTCDate();
    const cells: ({ day: string; num: number; count: number } | null)[] = [];
    for (let i = 0; i < startWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${ym.year}-${String(ym.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: iso, num: d, count: countMap.get(iso) || 0 });
    }
    return cells;
  }, [ym, countMap]);

  const monthLabel = new Date(Date.UTC(ym.year, ym.month, 1)).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const shiftMonth = (delta: number) => {
    setYm((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className={cx('btn-ghost !py-1.5 !px-3 text-xs', selectedDay && '!bg-mauve !text-peach')}
          >
            <CalendarIcon className="h-3.5 w-3.5" />
            {selectedDay ? fmtHumanDate(selectedDay) : 'Exam calendar'}
          </button>

          {selectedDay && (
            <button
              type="button"
              onClick={() => {
                onSelectDay(null);
                setOpen(false);
              }}
              className="btn-subtle !px-2 !py-1 text-xs"
            >
              <X className="h-3.5 w-3.5" /> All dates
            </button>
          )}

          {availableDates.slice(0, 3).map((d) => {
            const active = selectedDay === d.day;
            return (
              <button
                key={d.day}
                type="button"
                onClick={() => onSelectDay(active ? null : d.day)}
                className={cx(
                  'rounded-lg border-2 px-2 py-1 font-condensed text-[11px] font-semibold uppercase tracking-wider transition',
                  active
                    ? 'border-mauve bg-bronze text-mauve shadow-hard-sm'
                    : 'border-mauve/30 bg-ink-900 text-slate-300 hover:border-mauve hover:text-white',
                )}
              >
                {fmtShort(d.day)} <span className="opacity-70">({d.count})</span>
              </button>
            );
          })}
        </div>

        {rightSlot}
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="card max-w-sm p-4">
              <div className="mb-3 flex items-center justify-between">
                <button type="button" onClick={() => shiftMonth(-1)} className="btn-subtle !p-1.5" aria-label="Previous month">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="font-display text-base font-bold text-white">{monthLabel}</div>
                <button type="button" onClick={() => shiftMonth(1)} className="btn-subtle !p-1.5" aria-label="Next month">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="mb-1 grid grid-cols-7 text-center font-condensed text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {WEEKDAYS.map((w) => (
                  <div key={w} className="py-1">
                    {w}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {monthCells.map((cell, i) => {
                  if (!cell) return <div key={`empty-${i}`} />;
                  const isSelected = selectedDay === cell.day;
                  const isFuture = cell.day > todayStr;
                  const isTooOld = dayAgeDays(cell.day, todayStr) > 365;
                  const hasNews = cell.count > 0;
                  return (
                    <button
                      key={cell.day}
                      type="button"
                      disabled={isFuture}
                      onClick={() => {
                        if (isFuture) return;
                        onSelectDay(isSelected ? null : cell.day);
                        setOpen(false);
                      }}
                      title={
                        isFuture
                          ? `${cell.day} (upcoming)`
                          : isTooOld
                          ? `${cell.day}: coming soon`
                          : hasNews
                          ? `${cell.day}: ${cell.count} stories`
                          : `${cell.day}: tap to fetch news & quiz`
                      }
                      className={cx(
                        'relative flex h-10 flex-col items-center justify-center rounded-lg border text-xs font-semibold transition',
                        isFuture
                          ? 'cursor-not-allowed border-transparent text-slate-700 opacity-50'
                          : isSelected
                          ? 'border-mauve bg-mauve text-peach shadow-hard-sm'
                          : isTooOld
                          ? 'border-transparent text-slate-500/80 hover:border-mauve/25 hover:text-slate-300'
                          : hasNews
                          ? 'border-mauve/50 bg-bronze/35 text-white hover:border-mauve hover:bg-bronze'
                          : 'border-transparent text-slate-400 hover:border-mauve/35 hover:text-white',
                      )}
                    >
                      <span>{cell.num}</span>
                      {hasNews && (
                        <span
                          className={cx(
                            'mt-0.5 h-1 w-1 rounded-full',
                            isSelected ? 'bg-peach' : 'bg-mauve',
                          )}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-mauve/20 pt-2 text-[11px] text-slate-400">
                <span>Last 12 months ready · Older dates coming soon</span>
                {selectedDay && (
                  <span className="font-mono font-bold text-white">{selectedDay}</span>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
