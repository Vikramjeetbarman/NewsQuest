import { LocalNotifications } from '@capacitor/local-notifications';
import { getSetting, setSetting } from '../storage/localDb';
import { isNativeApp } from './native';

export interface StudyReminderConfig {
  enabled: boolean;
  hour: number;
  minute: number;
}

const REMINDER_KEY = 'studyReminder';
const REMINDER_NOTIF_ID = 101;
const DEFAULT_REMINDER: StudyReminderConfig = { enabled: false, hour: 8, minute: 0 };

export async function getStudyReminder(): Promise<StudyReminderConfig> {
  const raw = await getSetting(REMINDER_KEY);
  if (!raw) return { ...DEFAULT_REMINDER };
  try {
    const parsed = JSON.parse(raw) as Partial<StudyReminderConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      hour: typeof parsed.hour === 'number' && parsed.hour >= 0 && parsed.hour <= 23 ? parsed.hour : 8,
      minute: typeof parsed.minute === 'number' && parsed.minute >= 0 && parsed.minute <= 59 ? parsed.minute : 0,
    };
  } catch {
    return { ...DEFAULT_REMINDER };
  }
}

export async function applyStudyReminder(cfg: StudyReminderConfig): Promise<{ ok: boolean; config: StudyReminderConfig; message: string }> {
  await setSetting(REMINDER_KEY, JSON.stringify(cfg));

  if (!isNativeApp()) {
    return {
      ok: true,
      config: cfg,
      message: cfg.enabled
        ? `Reminder preference saved (${String(cfg.hour).padStart(2, '0')}:${String(cfg.minute).padStart(2, '0')}). Native alerts run automatically on Android.`
        : 'Daily study reminder disabled.',
    };
  }

  try {
    await LocalNotifications.cancel({ notifications: [{ id: REMINDER_NOTIF_ID }] });
  } catch {}

  if (!cfg.enabled) {
    return { ok: true, config: cfg, message: 'Daily study reminder disabled.' };
  }

  const perm = await LocalNotifications.checkPermissions();
  let status = perm.display;
  if (status !== 'granted') {
    const req = await LocalNotifications.requestPermissions();
    status = req.display;
  }
  if (status !== 'granted') {
    const offCfg = { ...cfg, enabled: false };
    await setSetting(REMINDER_KEY, JSON.stringify(offCfg));
    return { ok: false, config: offCfg, message: 'Enable notification permission in Android settings to get daily study reminders.' };
  }

  await LocalNotifications.schedule({
    notifications: [
      {
        id: REMINDER_NOTIF_ID,
        title: "NewsQuest · Today's Brief & Quiz Ready",
        body: 'Catch your 60-second current affairs brief and play the 10-question Daily Challenge to keep your streak alive.',
        schedule: {
          on: { hour: cfg.hour, minute: cfg.minute },
          repeats: true,
          allowWhileIdle: false,
        },
      },
    ],
  });

  const hh = String(cfg.hour).padStart(2, '0');
  const mm = String(cfg.minute).padStart(2, '0');
  return { ok: true, config: cfg, message: `Daily study reminder set for ${hh}:${mm}.` };
}
