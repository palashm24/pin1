import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api, { setToken, clearToken, getToken } from './api';
import { registerPushToken } from './push';

export type User = {
  id: string;
  username: string;
  credits: number;
  available: boolean;
  lat: number | null;
  lng: number | null;
  rating_avg: number;
  rating_count: number;
  tasks_done: number;
};

type Ctx = {
  user: User | null;
  loading: boolean;
  signIn: (u: string, p: string) => Promise<void>;
  signUp: (u: string, p: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthCtx = createContext<Ctx>({} as Ctx);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const t = await getToken();
      if (!t) { setUser(null); return; }
      const { data } = await api.get('/auth/me');
      setUser(data);
      registerPushToken().catch(() => {});
    } catch {
      setUser(null);
      await clearToken();
    }
  }, []);

  useEffect(() => {
    (async () => {
      await refresh();
      setLoading(false);
    })();
  }, [refresh]);

  const signIn = async (username: string, password: string) => {
    const { data } = await api.post('/auth/login', { username, password });
    await setToken(data.token);
    setUser(data.user);
  };
  const signUp = async (username: string, password: string) => {
    const { data } = await api.post('/auth/signup', { username, password });
    await setToken(data.token);
    setUser(data.user);
  };
  const signOut = async () => {
    await clearToken();
    setUser(null);
  };

  return (
    <AuthCtx.Provider value={{ user, loading, signIn, signUp, signOut, refresh }}>
      {children}
    </AuthCtx.Provider>
  );
}
