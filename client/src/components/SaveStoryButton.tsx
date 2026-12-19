import { BookmarkCheck, BookmarkPlus } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { cx } from '../lib/format';
import { Spinner } from './ui';

interface SaveStoryButtonProps {
  articleId: string;
  variant?: 'card' | 'ghost' | 'sidebar';
  saved?: boolean;
  onSaved?: () => void;
  disabled?: boolean;
  className?: string;
}

/** Saves all quiz MCQs linked to a story into the user's spaced-review Vault. */
export function SaveStoryButton({
  articleId,
  variant = 'ghost',
  saved: controlledSaved,
  onSaved,
  disabled = false,
  className,
}: SaveStoryButtonProps) {
  const { toast, achievements } = useToast();
  const [localSaved, setLocalSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const saved = controlledSaved ?? localSaved;

  const handleSave = async (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (saving || disabled) return;
    setSaving(true);
    try {
      const res = await api.saveArticleQuestions(articleId);
      setLocalSaved(true);
      onSaved?.();
      achievements(res.achievements);
      toast(
        res.added > 0
          ? `Saved ${res.added} ${res.added === 1 ? 'question' : 'questions'} to Vault.`
          : 'Already in your Vault — ready for spaced review.',
        'success',
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save questions to Vault.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (variant === 'card') {
    return (
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={handleSave}
        disabled={saving || disabled}
        title={saved ? 'Saved in Vault' : 'Save story questions to Vault'}
        className={cx(
          'flex items-center gap-1 border px-2 py-0.5 font-condensed text-[11px] font-semibold uppercase tracking-wider transition disabled:opacity-60',
          saved
            ? 'border-mauve bg-mauve text-peach hover:bg-mauve/90'
            : 'border-mauve/50 bg-peach text-mauve hover:border-mauve hover:bg-mauve hover:text-peach',
          className,
        )}
      >
        {saving ? (
          <Spinner className="h-3 w-3" />
        ) : saved ? (
          <BookmarkCheck className="h-3 w-3" />
        ) : (
          <BookmarkPlus className="h-3 w-3" />
        )}
        {saving ? 'Saving…' : saved ? 'Saved' : 'Save'}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleSave}
      disabled={saving || disabled}
      title="Save this story's MCQs to your Vault for spaced review"
      className={cx(
        variant === 'sidebar' ? 'btn-subtle w-full justify-center' : 'btn-ghost',
        saved && '!border-mauve !bg-mauve !text-peach',
        className,
      )}
    >
      {saving ? (
        <Spinner className="h-4 w-4" />
      ) : saved ? (
        <BookmarkCheck className="h-4 w-4" />
      ) : (
        <BookmarkPlus className="h-4 w-4" />
      )}
      {saving ? 'Saving…' : saved ? 'Saved to Vault' : variant === 'sidebar' ? 'Save story MCQs to Vault' : 'Save MCQs to Vault'}
    </button>
  );
}
