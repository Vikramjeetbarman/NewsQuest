import { Languages } from 'lucide-react';
import { useLive } from '../contexts/LiveContext';
import { cx } from '../lib/format';
import type { LanguageFilter } from '../lib/types';

const OPTIONS: { key: LanguageFilter; short: string; label: string; title: string }[] = [
  { key: 'en', short: 'EN', label: 'English', title: 'Show English news only' },
  { key: 'hi', short: 'हि', label: 'हिन्दी', title: 'Show Hindi news only' },
  { key: 'all', short: 'All', label: 'All', title: 'Show English & Hindi news' },
];

export function LanguageSwitch({ variant = 'compact', className }: { variant?: 'compact' | 'pill'; className?: string }) {
  const { language, setLanguage } = useLive();

  if (variant === 'pill') {
    return (
      <div className={cx('flex flex-wrap items-center gap-2', className)} role="group" aria-label="News language filter">
        <span className="flex items-center gap-1.5 font-condensed text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
          <Languages className="h-3.5 w-3.5 text-mauve" /> Language
        </span>
        <div className="inline-flex border-2 border-mauve bg-sage shadow-hard-sm">
          {OPTIONS.map((opt, idx) => {
            const active = language === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                title={opt.title}
                aria-pressed={active}
                onClick={() => setLanguage(opt.key)}
                className={cx(
                  'px-3 py-1.5 font-condensed text-xs font-semibold uppercase tracking-[0.12em] transition',
                  idx > 0 && 'border-l-2 border-mauve',
                  active ? 'bg-mauve text-peach' : 'text-mauve hover:bg-peach',
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label="News language filter"
      className={cx('inline-flex shrink-0 border-2 border-mauve bg-sage shadow-hard-sm', className)}
    >
      {OPTIONS.map((opt, idx) => {
        const active = language === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            title={opt.title}
            aria-pressed={active}
            onClick={() => setLanguage(opt.key)}
            className={cx(
              'px-2 py-1 font-condensed text-[11px] font-bold uppercase tracking-[0.08em] transition',
              idx > 0 && 'border-l border-mauve/40',
              active ? 'bg-mauve text-peach' : 'text-mauve hover:bg-peach',
            )}
          >
            {opt.short}
          </button>
        );
      })}
    </div>
  );
}
