import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { isNativeApp } from './native';

let activeToken = 0;

export function isSpeechSupported(): boolean {
  if (isNativeApp()) return true;
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export async function stopSpeaking(): Promise<void> {
  activeToken++;
  if (isNativeApp()) {
    try {
      await TextToSpeech.stop();
    } catch {}
    return;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

export async function speakLines(lines: string[], rate = 1.0, onFinish?: () => void): Promise<void> {
  await stopSpeaking();
  const clean = lines.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!clean.length) {
    onFinish?.();
    return;
  }
  const token = ++activeToken;
  const fullText = clean.join('. ');

  if (isNativeApp()) {
    try {
      // Chunk into ~1800-char blocks to stay safely inside Android TTS utterance length limits
      const chunks: string[] = [];
      let cur = '';
      for (const line of clean) {
        if (cur.length + line.length + 2 > 1800 && cur) {
          chunks.push(cur);
          cur = line;
        } else {
          cur = cur ? `${cur}. ${line}` : line;
        }
      }
      if (cur) chunks.push(cur);

      for (const chunk of chunks) {
        if (token !== activeToken) return;
        await TextToSpeech.speak({
          text: chunk,
          lang: 'en-IN',
          rate,
          pitch: 1.0,
          volume: 1.0,
          category: 'ambient',
        });
      }
    } catch {
      // Ignore user-cancelled TTS interruptions
    } finally {
      if (token === activeToken) onFinish?.();
    }
    return;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    const utter = new SpeechSynthesisUtterance(fullText);
    utter.lang = 'en-IN';
    utter.rate = rate;
    utter.onend = () => {
      if (token === activeToken) onFinish?.();
    };
    utter.onerror = () => {
      if (token === activeToken) onFinish?.();
    };
    window.speechSynthesis.speak(utter);
    return;
  }

  onFinish?.();
}
