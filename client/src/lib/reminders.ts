import { LocalNotifications } from '@capacitor/local-notifications';
import { getSetting, setSetting } from '../storage/localDb';
import { isNativeApp } from './native';

export interface StudyReminderConfig {
  enabled: boolean;
  hour: number;
  minute: number;
  intervalHours: 6 | 24;
}

const REMINDER_KEY = 'studyReminder';
const REMINDER_IDS = [101, 102, 103, 104];
export const DEFAULT_REMINDER: StudyReminderConfig = { enabled: true, hour: 8, minute: 0, intervalHours: 6 };

const MOTIVATIONAL_SLOTS: { title: string; body: string }[] = [
  {
    title: 'NewsQuest · Morning Brief Ready',
    body: "Start strong today: read the 60-second digest and solve 10 quick current-affairs MCQs before everyone else wakes up.",
  },
  {
    title: 'NewsQuest · Midday Momentum Check',
    body: 'Six focused minutes turns today’s headlines into lasting exam recall. Protect your daily streak!',
  },
  {
    title: 'NewsQuest · Evening Revision Push',
    body: 'Consistency wins tough exams. Revisit your saved Vault cards or take one rapid quiz before wrapping up.',
  },
  {
    title: 'NewsQuest · Night-Owl Edge',
    body: 'Quiet hours lock in facts best—catch up on a key storyline and keep your preparation unstoppable.',
  },
];

const fmtHour = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

export function reminderSlotHours(cfg: Pick<StudyReminderConfig, 'hour' | 'intervalHours'>): number[] {
  if (cfg.intervalHours === 24) return [cfg.hour];
  return [0, 6, 12, 18].map((offset) => (cfg.hour + offset) % 24);
}

export async function getStudyReminder(): Promise<StudyReminderConfig> {
  const raw = await getSetting(REMINDER_KEY);
  if (!raw) return { ...DEFAULT_REMINDER };
  try {
    const parsed = JSON.parse(raw) as Partial<StudyReminderConfig>;
    return {
      enabled: parsed.enabled !== false,
      hour: typeof parsed.hour === 'number' && parsed.hour >= 0 && parsed.hour <= 23 ? parsed.hour : 8,
      minute: typeof parsed.minute === 'number' && parsed.minute >= 0 && parsed.minute <= 59 ? parsed.minute : 0,
      intervalHours: parsed.intervalHours === 24 ? 24 : 6,
    };
  } catch {
    return { ...DEFAULT_REMINDER };
  }
}

export async function applyStudyReminder(cfg: StudyReminderConfig): Promise<{ ok: boolean; config: StudyReminderConfig; message: string }> {
  await setSetting(REMINDER_KEY, JSON.stringify(cfg));
  const hours = reminderSlotHours(cfg);
  const slotLabels = hours.map((h) => fmtHour(h, cfg.minute)).join(', ');

  if (!isNativeApp()) {
    return {
      ok: true,
      config: cfg,
      message: cfg.enabled
        ? cfg.intervalHours === 6
          ? `6-hour motivational reminders saved (${slotLabels}). Native alerts run on Android.`
          : `Daily reminder saved (${slotLabels}). Native alerts run on Android.`
        : 'Study reminders turned off.',
    };
  }

  try {
    await LocalNotifications.cancel({ notifications: REMINDER_IDS.map((id) => ({ id })) });
  } catch {}

  if (!cfg.enabled) {
    return { ok: true, config: cfg, message: 'Study reminders turned off.' };
  }

  const perm = await LocalNotifications.checkPermissions();
  let status = perm.display;
  if (status !== 'granted') {
    const req = await LocalNotifications.requestPermissions();
    status = req.display;
  }
  if (status !== 'granted') {
    const offCfg: StudyReminderConfig = { ...cfg, enabled: false };
    await setSetting(REMINDER_KEY, JSON.stringify(offCfg));
    return { ok: false, config: offCfg, message: 'Enable notification permission in Android settings to get study reminders.' };
  }

  await LocalNotifications.schedule({
    notifications: hours.map((hour, idx) => {
      const copy = MOTIVATIONAL_SLOTS[idx % MOTIVATIONAL_SLOTS.length];
      return {
        id: REMINDER_IDS[idx],
        title: copy.title,
        body: copy.body,
        schedule: {
          on: { hour, minute: cfg.minute },
          repeats: true,
          allowWhileIdle: false,
        },
      };
    }),
  });

  return {
    ok: true,
    config: cfg,
    message:
      cfg.intervalHours === 6
        ? `Motivational reminders scheduled every 6h (${slotLabels}).`
        : `Daily motivational reminder set for ${slotLabels}.`,
  };
}

let defaultInitRan = false;
export async function ensureDefaultStudyReminder(): Promise<void> {
  if (defaultInitRan || !isNativeApp()) return;
  defaultInitRan = true;
  try {
    const existing = await getSetting(REMINDER_KEY);
    if (existing !== null) return;
    await applyStudyReminder({ ...DEFAULT_REMINDER });
  } catch {}
}
