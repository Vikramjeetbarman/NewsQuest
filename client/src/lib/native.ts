import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';

export const isNativeApp = () => Capacitor.isNativePlatform();

export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return /^https?:\/\/[^\s"<>]+$/i.test(trimmed) ? trimmed : null;
}

export function openInDefaultBrowser(url: string) {
  const safe = safeExternalUrl(url);
  if (!safe) return;
  window.open(safe, '_blank', 'noopener,noreferrer');
}

export async function hapticTap(kind: 'light' | 'success' | 'error' = 'light') {
  if (!isNativeApp()) return;
  try {
    if (kind === 'success') await Haptics.notification({ type: NotificationType.Success });
    else if (kind === 'error') await Haptics.notification({ type: NotificationType.Error });
    else await Haptics.impact({ style: ImpactStyle.Light });
  } catch {}
}

export async function exportTextFile(filename: string, content: string, mimeType = 'application/json') {
  if (isNativeApp()) {
    const saved = await Filesystem.writeFile({
      path: filename,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: filename,
      text: 'NewsQuest export',
      url: saved.uri,
      dialogTitle: 'Save or share export',
    });
    return;
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportBinaryFile(filename: string, base64Data: string, mimeType = 'application/pdf') {
  const cleanB64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  if (isNativeApp()) {
    const saved = await Filesystem.writeFile({
      path: filename,
      data: cleanB64,
      directory: Directory.Cache,
    });
    await Share.share({
      title: filename,
      text: 'NewsQuest Study PDF',
      url: saved.uri,
      dialogTitle: 'Save or share PDF',
    });
    return;
  }

  const bin = atob(cleanB64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareStudyText(title: string, text: string): Promise<'shared' | 'copied'> {
  if (isNativeApp()) {
    await Share.share({ title, text, dialogTitle: title });
    return 'shared';
  }
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch {}
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return 'copied';
  }
  return 'copied';
}
