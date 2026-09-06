import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import * as AppleAuthentication from 'expo-apple-authentication';
import api, { setToken, clearToken, getToken } from './api';
import { registerPushToken } from './push';

export type User = {
  id: string;
  username: string;
  email?: string;
  name?: string;
  picture?: string;
  auth_provider?: string;
  promo_balance?: number;
  cash_balance?: number;
  available: boolean;
  lat: number | null;
  lng: number | null;
  rating_avg: number;
  rating_count: number;
  tasks_done: number;
  is_admin?: boolean;
};

type AuthMode = 'loading' | 'guest' | 'user';

type Ctx = {
  user: User | null;
  loading: boolean;
  isGuest: boolean;
  mode: AuthMode;
  signIn: (u: string, p: string) => Promise<void>;
  signUp: (u: string, p: string, countryCode?: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  continueAsGuest: () => void;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthCtx = createContext<Ctx>({} as Ctx);
export const useAuth = () => useContext(AuthCtx);

const GUEST_FLAG = 'pin1_is_guest_v1';

function readGuestFlag(): boolean {
  if (Platform.OS !== 'web') return false;
  try { return globalThis?.localStorage?.getItem(GUEST_FLAG) === '1'; } catch { return false; }
}
function writeGuestFlag(v: boolean) {
  if (Platform.OS !== 'web') return;
  try {
    if (v) globalThis?.localStorage?.setItem(GUEST_FLAG, '1');
    else globalThis?.localStorage?.removeItem(GUEST_FLAG);
  } catch {}
}

function extractSessionIdFromUrl(url: string): string | null {
  if (!url) return null;
  // Supports both #session_id=... and ?session_id=...
  const hash = url.split('#')[1] || '';
  const query = url.split('?')[1]?.split('#')[0] || '';
  for (const blob of [hash, query]) {
    if (!blob) continue;
    const params = new URLSearchParams(blob);
    const sid = params.get('session_id');
    if (sid) return sid;
  }
  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const handlingRef = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const t = await getToken();
      if (!t) { setUser(null); return; }
      const { data } = await api.get('/auth/me');
      setUser(data);
      writeGuestFlag(false);
      setIsGuest(false);
      registerPushToken().catch(() => {});
    } catch {
      setUser(null);
      await clearToken();
    }
  }, []);

  // Exchange a one-time session_id for our persistent token + user
  const exchangeSessionId = useCallback(async (sessionId: string) => {
    const { data } = await api.post('/auth/google/session', { session_id: sessionId });
    await setToken(data.token);
    setUser(data.user);
    writeGuestFlag(false);
    setIsGuest(false);
    registerPushToken().catch(() => {});
  }, []);

  useEffect(() => {
    (async () => {
      // On WEB: if we just came back from Google OAuth, the URL has session_id.
      if (Platform.OS === 'web' && typeof window !== 'undefined' && !handlingRef.current) {
        const sid = extractSessionIdFromUrl(window.location.href);
        if (sid) {
          handlingRef.current = true;
          try {
            await exchangeSessionId(sid);
            // Clean up URL so refresh doesn't re-process
            try { window.history.replaceState(null, '', window.location.pathname); } catch {}
            setLoading(false);
            return;
          } catch {
            handlingRef.current = false;
          }
        }
      }

      // Mobile cold-start deep link
      if (Platform.OS !== 'web') {
        try {
          const initial = await Linking.getInitialURL();
          const sid = initial ? extractSessionIdFromUrl(initial) : null;
          if (sid && !handlingRef.current) {
            handlingRef.current = true;
            try { await exchangeSessionId(sid); setLoading(false); return; } catch { handlingRef.current = false; }
          }
        } catch {}
      }

      // Otherwise restore session from storage
      await refresh();
      // If no real user, fall back to remembered guest mode
      if (!await getToken()) {
        setIsGuest(readGuestFlag());
      }
      setLoading(false);
    })();

    // Live deep-link listener for hot links on mobile
    let sub: any = null;
    if (Platform.OS !== 'web') {
      sub = Linking.addEventListener('url', async ({ url }) => {
        const sid = extractSessionIdFromUrl(url);
        if (sid && !handlingRef.current) {
          handlingRef.current = true;
          try { await exchangeSessionId(sid); } catch {} finally { handlingRef.current = false; }
        }
      });
    }
    return () => { sub?.remove?.(); };
  }, [refresh, exchangeSessionId]);

  const signIn = async (username: string, password: string) => {
    const { data } = await api.post('/auth/login', { username, password });
    await setToken(data.token);
    setUser(data.user);
    writeGuestFlag(false);
    setIsGuest(false);
  };
  const signUp = async (username: string, password: string, countryCode?: string) => {
    const { data } = await api.post('/auth/signup', { username, password, country_code: countryCode });
    await setToken(data.token);
    setUser(data.user);
    writeGuestFlag(false);
    setIsGuest(false);
  };

  const signInWithGoogle = async () => {
    // Build platform-specific redirect URL
    let redirectUrl: string;
    if (Platform.OS === 'web') {
      // Must point to an existing route — the root will be handled by AuthProvider
      // on mount via window.location parsing.
      // @ts-ignore
      redirectUrl = window.location.origin + '/';
    } else {
      redirectUrl = Linking.createURL('auth');
    }
    const authUrl = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;

    if (Platform.OS === 'web') {
      // Full-page redirect — when we return, the useEffect above parses session_id
      // @ts-ignore
      window.location.href = authUrl;
      return;
    }
    // Mobile: in-app secure browser session
    const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);
    if (result.type !== 'success' || !result.url) {
      // User cancelled — silently ignore
      return;
    }
    const sid = extractSessionIdFromUrl(result.url);
    if (!sid) throw new Error('No session_id returned from auth');
    await exchangeSessionId(sid);
  };

  const signInWithApple = async () => {
    const cred = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
    if (!cred.identityToken) throw new Error('No identity token from Apple');
    // Apple returns fullName/email ONLY on the first sign-in — pass them along
    const fullName = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(' ') || null;
    const { data } = await api.post('/auth/apple', {
      identity_token: cred.identityToken,
      full_name: fullName,
      email: cred.email || null,
    });
    await setToken(data.token);
    setUser(data.user);
    writeGuestFlag(false);
    setIsGuest(false);
    registerPushToken().catch(() => {});
  };

  const continueAsGuest = () => {
    writeGuestFlag(true);
    setIsGuest(true);
  };

  const signOut = async () => {
    try { await api.post('/auth/logout', {}); } catch {}
    await clearToken();
    writeGuestFlag(false);
    setUser(null);
    setIsGuest(false);
  };

  const mode: AuthMode = loading ? 'loading' : (user ? 'user' : (isGuest ? 'guest' : 'loading'));

  return (
    <AuthCtx.Provider value={{ user, loading, isGuest, mode, signIn, signUp, signInWithGoogle, signInWithApple, continueAsGuest, signOut, refresh }}>
      {children}
    </AuthCtx.Provider>
  );
}
