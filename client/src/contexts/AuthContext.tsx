import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import type { User } from '../lib/types';

interface AuthApi {
  user: User | null;
  loading: boolean;
  refresh: () => Promise<User | null>;
  continueInstant: () => Promise<void>;
  login: (u: string, p: string) => Promise<void>;
  register: (u: string, p: string, displayName?: string) => Promise<void>;
  switchAccount: (id: string, p?: string) => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: (id?: string) => Promise<void>;
  importBackup: (jsonText: string) => Promise<void>;
  setUser: (u: User | null) => void;
}

const Ctx = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const { user } = await api.me();
      setUser(user);
      return user;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const value = useMemo<AuthApi>(
    () => ({
      user,
      loading,
      refresh,
      setUser,
      continueInstant: async () => setUser((await api.ensureProfile()).user),
      login: async (u, p) => setUser((await api.login(u, p)).user),
      register: async (u, p, d) => setUser((await api.register(u, p, d)).user),
      switchAccount: async (id, p = '') => setUser((await api.switchAccount(id, p)).user),
      logout: async () => {
        await api.logout();
        setUser(null);
      },
      deleteAccount: async (id?: string) => {
        await api.deleteAccount(id);
        const { user: next } = await api.me();
        setUser(next);
      },
      importBackup: async (jsonText: string) => setUser((await api.importBackup(jsonText)).user),
    }),
    [user, loading, refresh],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}
