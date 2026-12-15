import { ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useToast } from '../contexts/ToastContext';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('input, textarea, select, [contenteditable="true"], .allow-select')) return true;
  return false;
}

/**
 * Defense-in-depth UI shield that works alongside Android OS FLAG_SECURE:
 * - Blocks right-click/long-press copy, drag, PrintScreen, and browser print shortcuts on content
 * - Displays an opaque privacy curtain whenever Android reports an active screen-recording/sharing session
 */
export function ScreenShield() {
  const { toast } = useToast();
  const [recordingActive, setRecordingActive] = useState(false);

  useEffect(() => {
    const notifyBlocked = (msg = 'Screenshots, screen sharing, and printing are blocked in NewsQuest.') => {
      toast(msg, 'info');
    };

    const onRecordingEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ active?: boolean }>).detail;
      const active = Boolean(detail?.active);
      setRecordingActive(active);
      if (active) {
        notifyBlocked('Screen recording or sharing detected — NewsQuest content is hidden.');
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
    };

    const onDragStart = (e: DragEvent) => {
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
    };

    const onClipboardBlock = (e: ClipboardEvent) => {
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
      notifyBlocked('Copying quiz content is disabled in NewsQuest.');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'PrintScreen') {
        e.preventDefault();
        void navigator.clipboard?.writeText?.('').catch(() => {});
        notifyBlocked();
        return;
      }
      if (mod && (key === 'p' || key === 's')) {
        e.preventDefault();
        notifyBlocked('Page printing and saving are disabled. Use Export PDF inside a brief when needed.');
        return;
      }
      if (mod && e.shiftKey && (key === 's' || key === '3' || key === '4' || key === '5')) {
        e.preventDefault();
        notifyBlocked();
      }
    };

    const onBeforePrint = () => {
      notifyBlocked('Printing is disabled in NewsQuest.');
    };

    try {
      const devices = navigator.mediaDevices as (MediaDevices & { getDisplayMedia?: unknown }) | undefined;
      if (devices && 'getDisplayMedia' in devices) {
        Object.defineProperty(devices, 'getDisplayMedia', {
          configurable: true,
          value: async () => {
            notifyBlocked('Screen sharing is blocked in NewsQuest.');
            throw new DOMException('Screen sharing is disabled in NewsQuest.', 'NotAllowedError');
          },
        });
      }
    } catch {
      // Browser does not allow overriding MediaDevices; Android FLAG_SECURE handles OS capture natively.
    }

    window.addEventListener('newsquest:screen-recording', onRecordingEvent);
    window.addEventListener('beforeprint', onBeforePrint);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('dragstart', onDragStart);
    document.addEventListener('copy', onClipboardBlock);
    document.addEventListener('cut', onClipboardBlock);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      window.removeEventListener('newsquest:screen-recording', onRecordingEvent);
      window.removeEventListener('beforeprint', onBeforePrint);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('dragstart', onDragStart);
      document.removeEventListener('copy', onClipboardBlock);
      document.removeEventListener('cut', onClipboardBlock);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [toast]);

  if (!recordingActive) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-ink-950/98 p-6 text-center"
      role="alertdialog"
      aria-modal="true"
      aria-label="Screen protection active"
    >
      <div className="card max-w-md space-y-3 border-mauve p-6">
        <div className="mx-auto grid h-12 w-12 place-items-center border-2 border-mauve bg-mauve text-peach">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h2 className="font-display text-2xl font-black text-white">Screen Shield Active</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          Screen recording, casting, and screen sharing are blocked in NewsQuest. Stop screen sharing or recording to resume studying.
        </p>
      </div>
    </div>
  );
}
