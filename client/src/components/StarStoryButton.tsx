import { Star } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import { useLive } from '../contexts/LiveContext';
import { cx } from '../lib/format';
import { Spinner } from './ui';

interface StarStoryButtonProps {
  articleId: string;
  variant?: 'card' | 'ghost' | 'icon';
  disabled?: boolean;
  className?: string;
}

/** Stars or unstars a news story into the user's Vault for offline reading & revision notes. */
export function StarStoryButton({ articleId, variant = 'ghost', disabled = false, className }: StarStoryButtonProps) {
  const { starredIds, toggleStar } = useLive();
  const [busy, setBusy] = useState(false);
  const starred = starredIds.has(articleId);

  const onToggle = async (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy || disabled) return;
    setBusy(true);
    try {
      await toggleStar(articleId);
    } finally {
      setBusy(false);
    }
  };

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onToggle}
        disabled={busy || disabled}
        aria-label={starred ? 'Unstar news from Vault' : 'Star news to Vault'}
        title={starred ? 'Starred in Vault' : 'Star news in Vault'}
        className={cx(
          'grid h-7 w-7 shrink-0 place-items-center border transition disabled:opacity-60',
          starred
            ? 'border-amber-400/50 bg-amber-400/20 text-amber-300'
            : 'border-mauve/35 bg-bronze/35 text-slate-300 hover:border-amber-400/50 hover:text-amber-200',
          className,
        )}
      >
        {busy ? <Spinner className="h-3.5 w-3.5" /> : <Star className={cx('h-3.5 w-3.5', starred && 'fill-current')} />}
      </button>
    );
  }

  if (variant === 'card') {
    return (
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onToggle}
        disabled={busy || disabled}
        title={starred ? 'Starred in Vault (tap to unstar)' : 'Star this news story in Vault'}
        className={cx(
          'flex items-center gap-1 border px-2 py-0.5 font-condensed text-[11px] font-semibold uppercase tracking-wider transition disabled:opacity-60',
          starred
            ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
            : 'border-mauve/40 bg-bronze/40 text-peach hover:border-amber-400/50 hover:bg-amber-400/15 hover:text-amber-200',
          className,
        )}
      >
        {busy ? <Spinner className="h-3 w-3" /> : <Star className={cx('h-3 w-3', starred && 'fill-current')} />}
        {starred ? 'Starred' : 'Star'}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={busy || disabled}
      title={starred ? 'Remove from Starred News in Vault' : 'Star this news story in your Vault'}
      className={cx('btn-ghost', starred && '!border-amber-400/50 !text-amber-300', className)}
    >
      {busy ? <Spinner className="h-4 w-4" /> : <Star className={cx('h-4 w-4', starred && 'fill-current')} />}
      {starred ? 'Starred in Vault' : 'Star news'}
    </button>
  );
}
