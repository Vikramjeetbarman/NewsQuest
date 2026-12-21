import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Bookmark,
  ChevronDown,
  Coins,
  Crown,
  Download,
  Flame,
  Gamepad2,
  LogIn,
  LogOut,
  Pencil,
  Radio,
  Settings,
  ShieldCheck,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  UserRound,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AchievementCard } from '../components/AchievementBadge';
import { BarList, Heatmap, RadarChart } from '../components/charts';
import {
  AnimatedNumber,
  EmptyState,
  Modal,
  ProgressRing,
  SectionBadge,
  Skeleton,
  Spinner,
  XPBar,
  sectionLabel,
} from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useLive } from '../contexts/LiveContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { cx, fmtDuration, pct, timeAgo } from '../lib/format';
import { applyStudyReminder, DEFAULT_REMINDER, getStudyReminder, reminderSlotHours, type StudyReminderConfig } from '../lib/reminders';
import {
  DIFFICULTY_STYLE,
  PALETTE,
  PRINT_FILLS,
  SECTION_ORDER,
  SECTION_STYLE,
} from '../lib/sections';
import type { Profile } from '../lib/types';

type ProfilePanel = 'stats' | 'saved' | 'achievements' | 'matches' | 'settings';
type ChartView = 'radar' | 'activity' | 'types';

export function ProfilePage() {
  const { user, loading: authLoading, setUser, logout, deleteAccount, importBackup } = useAuth();
  const { meta } = useLive();
  const { toast } = useToast();
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [p, setP] = useState<Profile | null>(null);
  const [pickAvatar, setPickAvatar] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [activePanel, setActivePanel] = useState<ProfilePanel | null>(null);
  const [chartView, setChartView] = useState<ChartView>('radar');
  const [reminder, setReminder] = useState<StudyReminderConfig>({ ...DEFAULT_REMINDER });
  const [autoSaveWrong, setAutoSaveWrong] = useState(() => api.autoSaveWrong());

  useEffect(() => {
    void getStudyReminder().then(setReminder).catch(() => {});
    setAutoSaveWrong(api.autoSaveWrong());
  }, []);

  useEffect(() => {
    if (!user) return;
    const ac = new AbortController();
    api.profile({ signal: ac.signal }).then(setP, (e) => {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      toast((e as Error).message, 'error');
    });
    return () => ac.abort();
  }, [user?.id, user?.xp]);

  const onImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      await importBackup(await file.text());
      toast('Account backup restored!', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  if (!authLoading && !user)
    return (
      <EmptyState icon={<UserRound className="h-6 w-6" />} title="Sign in to view your profile">
        Sign in with your account or create a new profile stored locally on this device to save progress, streaks, XP, and your Vault.
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to="/login" className="btn-primary">
            <LogIn className="h-4 w-4" /> Sign in
          </Link>
          <Link to="/login?mode=register" className="btn-ghost">
            Create account
          </Link>
        </div>
      </EmptyState>
    );

  if (!p || !user)
    return (
      <div className="space-y-4">
        <Skeleton className="h-44 w-full rounded-3xl" />
        <Skeleton className="h-16 w-full rounded-2xl" />
      </div>
    );

  const u = p.user;
  const accuracy = u.stats.answered ? u.stats.correct / u.stats.answered : 0;
  const unlocked = p.achievements.filter((a) => a.unlockedAt).length;

  const update = async (patch: { displayName?: string; avatar?: string }) => {
    setBusy(true);
    try {
      const r = await api.updateProfile(patch);
      setUser(r.user);
      setP((x) => (x ? { ...x, user: r.user } : x));
      return true;
    } catch (e) {
      toast((e as Error).message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submitName = async (e: FormEvent) => {
    e.preventDefault();
    if (await update({ displayName: name.trim() })) setEditing(false);
  };

  const radar = SECTION_ORDER.map((k) => {
    const row = p.bySection.find((r) => r.section === k);
    return {
      label: sectionLabel(k).split(' ')[0],
      value: row && row.total ? row.correct / row.total : 0,
      color: SECTION_STYLE[k].color,
      sub: row ? `${row.correct}/${row.total}` : '0/0',
    };
  });

  const compactTiles = [
    { icon: Target, label: 'Solved', value: u.stats.answered, color: 'text-sky-300' },
    { icon: Gamepad2, label: 'Quizzes', value: u.stats.quizzes, color: 'text-violet-300' },
    { icon: BookOpen, label: 'Read', value: p.reads, color: 'text-emerald-300' },
    { icon: ShieldCheck, label: 'Mastered', value: p.vault.mastered, color: 'text-lime-300' },
  ];

  const extraTiles = [
    { icon: Flame, label: 'Best streak', value: u.bestStreak, color: 'text-orange-300', suffix: 'd' },
    { icon: Zap, label: 'Max combo', value: u.stats.maxCombo, color: 'text-amber-300', prefix: '⚡' },
    { icon: Crown, label: 'Perfect', value: u.stats.perfects, color: 'text-fuchsia-300' },
    { icon: Bookmark, label: 'In vault', value: p.vault.total, color: 'text-cyan-300' },
  ];

  const togglePanel = (id: ProfilePanel) => setActivePanel((cur) => (cur === id ? null : id));

  return (
    <div className="space-y-4">
      {/* Compact Hero Card */}
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="card relative overflow-hidden p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <button onClick={() => setPickAvatar(true)} className="group relative" aria-label="Change avatar">
                <ProgressRing value={u.level.progress} size={86} stroke={6}>
                  <span className="text-4xl">{u.avatar}</span>
                </ProgressRing>
              </button>
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap bg-mauve px-2 py-0.5 font-condensed text-[10px] font-semibold uppercase tracking-[0.14em] text-peach">
                Lvl {u.level.level}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              {editing ? (
                <form onSubmit={submitName} className="flex flex-wrap gap-1.5">
                  <input className="input !py-1.5 text-sm" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} autoFocus aria-label="Display name" />
                  <button className="btn-primary !px-3 !py-1.5 text-xs" disabled={busy || !name.trim()}>Save</button>
                  <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setEditing(false)}>Cancel</button>
                </form>
              ) : (
                <h1 className="flex items-center gap-2 font-display text-2xl font-black text-white sm:text-3xl">
                  <span className="truncate">{u.displayName}</span>
                  <button
                    onClick={() => {
                      setName(u.displayName);
                      setEditing(true);
                    }}
                    className="text-slate-500 transition hover:text-white"
                    aria-label="Edit display name"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </h1>
              )}
              <div className="mt-0.5 text-xs text-slate-400">
                <span className="rounded border border-mauve bg-bronze px-1.5 py-0.5 font-bold text-mauve">{u.level.title}</span>{' '}
                {u.username.includes('@') ? u.username : `@${u.username}`}
              </div>
              <div className="mt-2.5 max-w-sm">
                <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                  <span>{u.xp.toLocaleString('en-IN')} XP</span>
                  <span>
                    {u.level.xpIntoLevel}/{u.level.xpForNext} to Lvl {u.level.level + 1}
                  </span>
                </div>
                <XPBar progress={u.level.progress} />
              </div>
            </div>
          </div>

          {/* Right compact badges + streak action */}
          <div className="flex items-center justify-between gap-2 border-t border-mauve/20 pt-3 sm:ml-auto sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
            <div className="flex gap-2 text-center">
              {[
                { icon: Award, label: 'Accuracy', value: pct(accuracy), tone: 'bg-bronze text-mauve' },
                { icon: Flame, label: 'Streak', value: `${u.streak}d`, tone: 'bg-mauve text-peach' },
                { icon: Coins, label: 'Coins', value: u.coins, tone: 'bg-peach text-mauve' },
              ].map((x) => (
                <div key={x.label} className={cx('rounded-xl border-2 border-mauve px-2.5 py-1.5 shadow-hard-sm', x.tone)}>
                  <div className="font-display text-base font-black leading-tight">{x.value}</div>
                  <div className="font-condensed text-[9px] font-semibold uppercase tracking-wider">{x.label}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!u.activeToday ? (
                <button onClick={() => nav('/arena?mode=daily')} className="btn-cta !min-h-0 !px-3.5 !py-1.5 !text-xs">
                  <Flame className="h-3.5 w-3.5" /> Play today
                </button>
              ) : (
                <span className="text-[11px] font-semibold text-emerald-300">Streak done today ({u.streak}d)</span>
              )}
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  toast('Signed out', 'info');
                  nav('/login');
                }}
                className="btn-ghost !min-h-0 !px-3 !py-1.5 !text-xs"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
            </div>
          </div>
        </div>

        {/* 4 compact overview tiles */}
        <div className="mt-4 grid grid-cols-4 gap-2 border-t border-mauve/20 pt-3 text-center">
          {compactTiles.map((t) => (
            <div key={t.label} className="rounded-xl border border-mauve/25 bg-ink-900/60 px-2 py-2">
              <div className="flex items-center justify-center gap-1 font-display text-lg font-black text-white sm:text-xl">
                <t.icon className={cx('h-3.5 w-3.5', t.color)} />
                <AnimatedNumber value={t.value} />
              </div>
              <div className="text-[10px] font-medium text-slate-400">{t.label}</div>
            </div>
          ))}
        </div>
      </motion.div>

      {/* Compact Section Toggles — Zero Scroll Bloat */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'stats' as const, label: 'Charts & Stats', icon: BarChart3, badge: pct(accuracy) },
          { id: 'saved' as const, label: 'Saved', icon: Bookmark, badge: `${p.vault.total}` },
          { id: 'achievements' as const, label: 'Badges', icon: Award, badge: `${unlocked}/${p.achievements.length}` },
          { id: 'matches' as const, label: 'Matches', icon: TrendingUp, badge: `${p.recent.length}` },
          { id: 'settings' as const, label: 'Backup & Settings', icon: Settings, badge: 'Device' },
        ].map((tab) => {
          const active = activePanel === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => togglePanel(tab.id)}
              className={cx(
                'flex items-center gap-1.5 rounded-xl border-2 px-3 py-2 text-xs font-bold transition',
                active
                  ? 'border-mauve bg-mauve text-peach shadow-hard-sm'
                  : 'border-mauve/40 bg-ink-900 text-slate-200 hover:border-mauve hover:text-white',
              )}
            >
              <tab.icon className="h-3.5 w-3.5 text-bronze" />
              <span>{tab.label}</span>
              <span className={cx('rounded px-1.5 py-0.5 font-mono text-[10px]', active ? 'bg-peach/20 text-peach' : 'bg-bronze/25 text-slate-300')}>
                {tab.badge}
              </span>
              <ChevronDown className={cx('h-3.5 w-3.5 transition-transform', active && 'rotate-180')} />
            </button>
          );
        })}
      </div>

      {/* Expandable Active Drawer */}
      <AnimatePresence mode="wait">
        {activePanel === 'stats' && (
          <motion.div
            key="stats"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="card space-y-4 p-4 sm:p-5"
          >
            <div className="grid grid-cols-4 gap-2 text-center">
              {extraTiles.map((t) => (
                <div key={t.label} className="rounded-xl border border-mauve/25 bg-ink-900/60 px-2 py-2">
                  <div className="font-display text-lg font-black text-white">
                    {t.prefix}
                    <AnimatedNumber value={t.value} />
                    {t.suffix}
                  </div>
                  <div className="text-[10px] text-slate-400">{t.label}</div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5 border-t border-mauve/20 pt-3">
              {[
                { id: 'radar' as const, label: 'Section mastery' },
                { id: 'activity' as const, label: 'Activity & Difficulty' },
                { id: 'types' as const, label: 'Question types' },
              ].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setChartView(c.id)}
                  className={cx(
                    'rounded-lg border px-3 py-1 text-xs font-bold transition',
                    chartView === c.id ? 'border-mauve bg-bronze text-mauve' : 'border-mauve/30 text-slate-300 hover:border-mauve',
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {chartView === 'radar' && (
              <div className="flex justify-center">
                <RadarChart axes={radar} size={300} />
              </div>
            )}

            {chartView === 'activity' && (
              <div className="space-y-5">
                <div>
                  <div className="label mb-2">Activity</div>
                  <Heatmap data={p.heatmap} weeks={20} />
                </div>
                <div>
                  <div className="label mb-2">Accuracy by difficulty</div>
                  <BarList
                    rows={(Object.keys(DIFFICULTY_STYLE) as (keyof typeof DIFFICULTY_STYLE)[]).map((d) => {
                      const r = p.byDifficulty.find((x) => x.difficulty === d);
                      return { label: DIFFICULTY_STYLE[d].label, value: r?.correct ?? 0, total: r?.total ?? 0, color: DIFFICULTY_STYLE[d].color };
                    })}
                  />
                </div>
              </div>
            )}

            {chartView === 'types' && (
              <div>
                <div className="label mb-3">Question-type accuracy</div>
                {p.byType.length > 0 ? (
                  <div className="grid gap-x-8 md:grid-cols-2">
                    <BarList
                      rows={[...p.byType]
                        .sort((a, b) => b.total - a.total)
                        .map((r, i) => ({
                          label: meta?.questionTypes[r.type] ?? r.type,
                          value: r.correct,
                          total: r.total,
                          color: PRINT_FILLS[i % PRINT_FILLS.length],
                        }))}
                    />
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">Play quizzes to see breakdown across question formats.</p>
                )}
              </div>
            )}
          </motion.div>
        )}

        {activePanel === 'saved' && (
          <motion.div
            key="saved"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="card space-y-3 p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-display text-lg font-bold text-white">Saved questions</div>
              <Link to="/vault" className="btn-ghost !py-1.5 text-xs">
                Open vault ({p.vault.total})
              </Link>
            </div>
            {p.vault.recent.length ? (
              <div className="divide-y divide-mauve/15 rounded-xl border border-mauve/25">
                {p.vault.recent.map((s) => (
                  <Link key={s.questionId} to="/vault" className="flex items-center gap-3 px-3.5 py-2.5 text-xs transition hover:bg-bronze/30">
                    {s.mastered ? (
                      <ShieldCheck className="h-4 w-4 shrink-0 text-mauve" aria-label="Mastered" />
                    ) : (
                      <Bookmark className="h-4 w-4 shrink-0 text-mauve" aria-label="Saved" />
                    )}
                    <span className="line-clamp-1 flex-1 text-slate-200">{s.prompt}</span>
                    <SectionBadge section={s.section} className="hidden sm:inline-flex" />
                    <span className="shrink-0 text-[11px] text-slate-500">{timeAgo(s.savedAt)}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">After answering a question in a quiz, press Save to Vault to keep it for revision.</p>
            )}
          </motion.div>
        )}

        {activePanel === 'achievements' && (
          <motion.div
            key="achievements"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="card space-y-3 p-4 sm:p-5"
          >
            <div className="flex items-center justify-between">
              <div className="font-display text-lg font-bold text-white">Achievements</div>
              <span className="text-xs text-slate-400">{unlocked}/{p.achievements.length} unlocked</span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {[...p.achievements]
                .sort((a, b) => Number(Boolean(b.unlockedAt)) - Number(Boolean(a.unlockedAt)))
                .map((a, i) => (
                  <AchievementCard key={a.id} a={a} index={i} />
                ))}
            </div>
          </motion.div>
        )}

        {activePanel === 'matches' && (
          <motion.div
            key="matches"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="card space-y-3 p-4 sm:p-5"
          >
            <div className="flex items-center justify-between">
              <div className="font-display text-lg font-bold text-white">Recent matches</div>
              <Link to="/arena" className="btn-subtle !py-1 text-xs">Play quiz</Link>
            </div>
            {p.recent.length ? (
              <div className="divide-y divide-mauve/15 rounded-xl border border-mauve/25">
                {p.recent.map((r) => {
                  const acc = r.total ? r.correct / r.total : 0;
                  return (
                    <div key={r.id} className="flex flex-wrap items-center gap-3 px-3.5 py-2.5 text-xs">
                      <ProgressRing value={acc} size={34} stroke={4} color={PALETTE.wood}>
                        <span className="text-[10px] font-bold text-white">{pct(acc)}</span>
                      </ProgressRing>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-white">{r.label}</div>
                        <div className="text-[11px] text-slate-500">
                          {timeAgo(r.createdAt)} • {fmtDuration(r.durationMs)}
                        </div>
                      </div>
                      <span className="text-slate-300">{r.correct}/{r.total}</span>
                      <span className="flex items-center gap-0.5 text-violet-300">
                        <Zap className="h-3 w-3" />+{r.xp}
                      </span>
                      <span className="flex items-center gap-0.5 text-orange-300">
                        <Flame className="h-3 w-3" />{r.maxCombo}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No matches yet — start a quiz in the Arena.</p>
            )}
          </motion.div>
        )}

        {activePanel === 'settings' && (
          <motion.div
            key="settings"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="card space-y-4 p-4 sm:p-5"
          >
            <div className="space-y-3 rounded-xl border-2 border-mauve/30 bg-ink-900/50 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display text-sm font-bold text-white">
                  <Bell className="h-4 w-4 text-bronze" /> Daily Study Reminder
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await applyStudyReminder({ ...reminder, enabled: !reminder.enabled });
                    setReminder(res.config);
                    toast(res.message, res.ok ? 'success' : 'error');
                  }}
                  className={cx(
                    'rounded-lg border-2 px-3 py-1 text-xs font-bold transition',
                    reminder.enabled ? 'border-mauve bg-mauve text-peach' : 'border-mauve/40 text-slate-300',
                  )}
                >
                  {reminder.enabled ? 'Enabled' : 'Off'}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>Start:</span>
                {[
                  { label: '6:00 AM', hour: 6, minute: 0 },
                  { label: '7:00 AM', hour: 7, minute: 0 },
                  { label: '8:00 AM', hour: 8, minute: 0 },
                  { label: '9:00 AM', hour: 9, minute: 0 },
                ].map((slot) => {
                  const selectedSlot = reminder.hour === slot.hour && reminder.minute === slot.minute;
                  return (
                    <button
                      key={slot.label}
                      type="button"
                      onClick={async () => {
                        const res = await applyStudyReminder({ ...reminder, enabled: true, hour: slot.hour, minute: slot.minute });
                        setReminder(res.config);
                        toast(res.message, res.ok ? 'success' : 'error');
                      }}
                      className={cx(
                        'rounded-lg border px-2.5 py-1 text-xs font-semibold transition',
                        selectedSlot && reminder.enabled ? 'border-mauve bg-bronze text-mauve' : 'border-mauve/30 text-slate-300 hover:border-mauve',
                      )}
                    >
                      {slot.label}
                    </button>
                  );
                })}
                <div className="flex items-center gap-1">
                  {[
                    { key: 6 as const, label: 'Every 6h' },
                    { key: 24 as const, label: 'Once daily' },
                  ].map((freq) => (
                    <button
                      key={freq.key}
                      type="button"
                      onClick={async () => {
                        const res = await applyStudyReminder({ ...reminder, enabled: true, intervalHours: freq.key });
                        setReminder(res.config);
                        toast(res.message, res.ok ? 'success' : 'error');
                      }}
                      className={cx(
                        'rounded-lg border px-2.5 py-1 text-xs font-semibold transition',
                        reminder.intervalHours === freq.key && reminder.enabled
                          ? 'border-mauve bg-mauve text-peach'
                          : 'border-mauve/30 text-slate-300 hover:border-mauve',
                      )}
                    >
                      {freq.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = await api.setAutoSaveWrong(!autoSaveWrong);
                    setAutoSaveWrong(next);
                    toast(`Auto-save wrong answers: ${next ? 'ON' : 'OFF'}`, 'info');
                  }}
                  className={cx(
                    'ml-auto rounded-lg border px-2.5 py-1 text-xs font-semibold transition',
                    autoSaveWrong ? 'border-mauve bg-bronze/35 text-white' : 'border-mauve/30 text-slate-400',
                  )}
                >
                  Auto-save mistakes: {autoSaveWrong ? 'ON' : 'OFF'}
                </button>
              </div>
              {reminder.enabled && (
                <p className="text-[11px] text-slate-500">
                  {reminder.intervalHours === 6 ? 'Rotating motivational reminders at: ' : 'Daily motivational reminder at: '}
                  {reminderSlotHours(reminder).map((h) => `${String(h).padStart(2, '0')}:${String(reminder.minute).padStart(2, '0')}`).join(' · ')}
                </p>
              )}
            </div>

            <div className="font-display text-lg font-bold text-white">Device storage, backup &amp; settings</div>
            <p className="text-xs text-slate-400">
              Your solved questions, XP, and starred Vault stay on this phone. Export a JSON backup anytime to transfer your profile.
            </p>
            <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onImport} />
            <div className="flex flex-wrap gap-2">
              <button
                onClick={async () => {
                  try {
                    await api.exportBackup();
                    toast('Backup exported!', 'success');
                  } catch (e) {
                    toast((e as Error).message, 'error');
                  }
                }}
                className="btn-primary text-xs"
              >
                <Download className="h-4 w-4" /> Export backup (.json)
              </button>
              <button onClick={() => fileRef.current?.click()} disabled={busy} className="btn-ghost text-xs">
                <Upload className="h-4 w-4" /> Import backup
              </button>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  toast('Signed out', 'info');
                  nav('/login');
                }}
                className="btn-ghost text-xs"
              >
                <LogOut className="h-4 w-4" /> Sign out
              </button>
              <Link to="/sources" className="btn-ghost text-xs">
                <Radio className="h-4 w-4" /> News sources
              </Link>
              <Link to="/privacy" className="btn-ghost text-xs">
                <ShieldCheck className="h-4 w-4" /> Privacy Policy
              </Link>
              <button
                onClick={() => setConfirmDelete(true)}
                className="btn-ghost ml-auto text-xs hover:!bg-danger hover:!text-black"
              >
                <Trash2 className="h-4 w-4" /> Delete profile
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <p className="px-1 text-center text-xs text-slate-500">
        All progress is stored in your device&apos;s local storage. Uninstalling the app or clearing app data removes saved data — export a backup in Backup &amp; Settings anytime.
      </p>

      <Modal open={pickAvatar} onClose={() => setPickAvatar(false)}>
        <h2 className="mb-4 font-display text-xl font-bold text-white">Pick your avatar</h2>
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-8">
          {p.avatars.map((a) => (
            <motion.button
              key={a}
              whileHover={{ scale: 1.15, rotate: 6 }}
              whileTap={{ scale: 0.9 }}
              disabled={busy}
              onClick={async () => {
                if (await update({ avatar: a })) setPickAvatar(false);
              }}
              className={cx(
                'grid aspect-square place-items-center rounded-2xl border-2 text-3xl transition',
                a === u.avatar ? 'border-mauve bg-bronze shadow-hard-sm' : 'border-mauve/20 bg-ink-900 hover:border-mauve',
              )}
            >
              {a}
            </motion.button>
          ))}
        </div>
        {busy && <Spinner className="mx-auto mt-4 h-5 w-5" />}
      </Modal>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <h2 className="font-display text-xl font-bold text-white">Delete {u.username.includes('@') ? u.username : `@${u.username}`}?</h2>
        <p className="mt-2 text-sm text-slate-400">
          This permanently removes this local profile, its solved-question history, and its Vault from this device. Export a backup first if you might want it later.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <button onClick={() => setConfirmDelete(false)} className="btn-ghost">
            Cancel
          </button>
          <button
            onClick={async () => {
              setConfirmDelete(false);
              await deleteAccount(u.id);
              toast('Profile deleted from device', 'info');
              nav('/login');
            }}
            className="btn-primary !bg-danger !text-black"
          >
            Delete permanently
          </button>
        </div>
      </Modal>
    </div>
  );
}
