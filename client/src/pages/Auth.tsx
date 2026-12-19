import { AnimatePresence, motion } from 'framer-motion';
import { Eye, EyeOff, KeyRound, Lock, LogIn, LogOut, Upload, UserPlus, Users } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Logo } from '../components/Navbar';
import { Spinner } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, type LocalAccountSummary } from '../lib/api';
import { cx } from '../lib/format';

const USERNAME = /^[a-zA-Z0-9_.@+-]{3,64}$/;

export function AuthPage() {
  const [sp, setSp] = useSearchParams();
  const mode = sp.get('mode') === 'register' ? 'register' : 'login';
  const { user, login, register, switchAccount, logout, importBackup } = useAuth();
  const { toast } = useToast();
  const nav = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [profiles, setProfiles] = useState<LocalAccountSummary[]>([]);
  const [unlockTarget, setUnlockTarget] = useState<LocalAccountSummary | null>(null);
  const [unlockPin, setUnlockPin] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api.profiles().then(setProfiles).catch(() => {});
  }, [user?.id]);

  const setMode = (m: 'login' | 'register') => {
    setError(null);
    setSp(m === 'register' ? { mode: 'register' } : {}, { replace: true });
  };

  const validate = () => {
    if (!USERNAME.test(username.trim())) return 'Username or email must be 3-64 characters: letters, numbers, _ . @ + -';
    if (mode === 'register' && password.length > 0 && password.length < 4) return 'PIN/password must be at least 4 characters (or leave empty)';
    if (password.length > 128) return 'Password is too long';
    return null;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = validate();
    if (v) return setError(v);
    setBusy(true);
    setError(null);
    try {
      if (mode === 'register') {
        await register(username.trim(), password, displayName.trim() || undefined);
        toast('Local profile created on this device!', 'success');
      } else {
        await login(username.trim(), password);
        toast('Signed in!', 'success');
      }
      nav('/profile');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickSwitch = async (p: LocalAccountSummary) => {
    setError(null);
    if (p.hasPin) {
      setUnlockTarget(p);
      setUnlockPin('');
      return;
    }
    setBusy(true);
    try {
      await switchAccount(p.id);
      toast(`Switched to ${p.displayName}`, 'success');
      nav('/profile');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!unlockTarget) return;
    setBusy(true);
    setError(null);
    try {
      await switchAccount(unlockTarget.id, unlockPin);
      toast(`Welcome back, ${unlockTarget.displayName}!`, 'success');
      nav('/profile');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const onRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const text = await file.text();
      await importBackup(text);
      toast('Account & Vault restored on this device!', 'success');
      nav('/profile');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-10 lg:grid-cols-2">
      <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="hidden lg:block">
        <Logo />
        <h1 className="mt-6 font-display text-6xl font-black leading-tight text-white">
          Read today.
          <br />
          <span className="text-accent">Master tomorrow.</span>
        </h1>
        <p className="mt-4 max-w-md text-slate-400">
          Create local profiles stored directly in your phone’s database. Each account keeps its own solved question history, XP, streaks, achievements, and starred Vault.
        </p>
        <div className="mt-8 grid max-w-sm grid-cols-3 gap-3">
          {['On-Device', 'Solved Qs', 'Vault'].map((t, i) => (
            <motion.div key={t} animate={{ y: [0, -8, 0] }} transition={{ duration: 3, repeat: Infinity, delay: i * 0.4 }} className={cx('rounded-2xl border-2 border-mauve px-3 py-4 text-center text-sm font-bold shadow-hard-sm', ['bg-bronze text-mauve', 'bg-mauve text-peach', 'bg-sage text-mauve'][i])}>
              {t}
            </motion.div>
          ))}
        </div>
      </motion.div>

      <div className="mx-auto w-full max-w-md space-y-6">
        {user && (
          <div className="card p-6 text-center">
            <div className="text-5xl">{user.avatar}</div>
            <h2 className="mt-2 font-display text-xl font-bold text-white">Active: {user.displayName}</h2>
            <p className="text-xs text-slate-400">@{user.username} · Level {user.level.level}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link to="/profile" className="btn-primary !py-2 text-xs">
                Open profile
              </Link>
              <button
                onClick={async () => {
                  await logout();
                  toast('Signed out', 'info');
                }}
                className="btn-ghost !py-2 text-xs"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
            </div>
          </div>
        )}

        {profiles.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card p-5">
            <div className="mb-3 flex items-center gap-2 font-condensed text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
              <Users className="h-4 w-4 text-mauve" /> Saved profiles on this device
            </div>
            <div className="space-y-2">
              {profiles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleQuickSwitch(p)}
                  className={cx(
                    'flex w-full items-center gap-3 rounded-xl border-2 p-3 text-left transition',
                    user?.id === p.id ? 'border-mauve bg-bronze text-mauve' : 'border-mauve/40 bg-ink-900 hover:border-mauve',
                  )}
                >
                  <span className="text-3xl">{p.avatar}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display font-bold text-white">{p.displayName}</div>
                    <div className="text-xs text-slate-400">
                      @{p.username} · Lv {p.level.level} · {p.xp} XP
                    </div>
                  </div>
                  {p.hasPin && <Lock className="h-4 w-4 shrink-0 text-slate-400" />}
                </button>
              ))}
            </div>

            {unlockTarget && (
              <form onSubmit={handleUnlock} className="mt-4 space-y-3 border-t-2 border-mauve/20 pt-4">
                <div className="text-xs font-semibold text-white">Enter PIN / password for {unlockTarget.displayName}</div>
                <div className="flex gap-2">
                  <input
                    className="input"
                    type="password"
                    value={unlockPin}
                    onChange={(e) => setUnlockPin(e.target.value)}
                    placeholder="PIN or password"
                    autoFocus
                  />
                  <button type="submit" disabled={busy} className="btn-primary shrink-0">
                    Unlock
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        )}

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="card p-6 sm:p-8">
          <div className="relative mb-6 grid grid-cols-2 rounded-xl border-2 border-mauve bg-ink-900 p-1 text-sm">
            {(['login', 'register'] as const).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} className={cx('relative z-10 rounded-lg py-2 font-bold transition-colors', mode === m ? 'text-peach' : 'text-slate-300')}>
                {mode === m && <motion.span layoutId="auth-tab" className="absolute inset-0 -z-10 rounded-lg bg-mauve" />}
                {m === 'login' ? 'Sign in' : 'Create profile'}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-4" noValidate>
            <label className="block">
              <span className="label mb-1.5 block">Username or email</span>
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" maxLength={64} />
            </label>
            <AnimatePresence initial={false}>
              {mode === 'register' && (
                <motion.label initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="block overflow-hidden">
                  <span className="label mb-1.5 block">Display name (optional)</span>
                  <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={32} />
                </motion.label>
              )}
            </AnimatePresence>
            <label className="block">
              <span className="label mb-1.5 block">
                {mode === 'register' ? 'PIN / Password (optional, 4+ chars)' : 'PIN / Password (leave blank if none)'}
              </span>
              <div className="relative">
                <input
                  className="input pr-10"
                  type={show ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  maxLength={128}
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                  aria-label={show ? 'Hide password' : 'Show password'}
                >
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <AnimatePresence>
              {error && (
                <motion.p initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: [0, -6, 6, -3, 0] }} exit={{ opacity: 0 }} className="rounded-xl border-2 border-mauve bg-danger p-3 text-sm font-semibold text-black" role="alert">
                  {error}
                </motion.p>
              )}
            </AnimatePresence>

            <button type="submit" disabled={busy} className="btn-primary w-full !py-3">
              {busy ? <Spinner className="h-4 w-4" /> : mode === 'login' ? <LogIn className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
              {mode === 'login' ? 'Sign in' : 'Create local profile'}
            </button>
          </form>

          <div className="mt-5 border-t-2 border-mauve/20 pt-4">
            <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onRestoreFile} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="btn-ghost w-full !py-2.5 text-xs">
              <Upload className="h-4 w-4" /> Restore account from backup (.json)
            </button>
          </div>

          <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-slate-500">
            <KeyRound className="h-3.5 w-3.5 shrink-0" /> Stored safely on your device. Export a backup anytime in Profile.
          </p>
        </motion.div>
      </div>
    </div>
  );
}
