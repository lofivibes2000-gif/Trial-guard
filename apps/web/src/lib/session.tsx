'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiFetch, apiPost } from './api';

export interface SessionUser {
  id: string;
  email: string;
  forwarding_address: string;
  premium_status: 'free' | 'premium' | 'cancelled';
}

interface SessionState {
  status: 'loading' | 'ready' | 'error';
  user: SessionUser | null;
  premium: boolean;
  error: string | null;
}

interface SessionContextValue extends SessionState {
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue>({
  status: 'loading',
  user: null,
  premium: false,
  error: null,
  refresh: async () => {},
  signOut: async () => {},
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({
    status: 'loading',
    user: null,
    premium: false,
    error: null,
  });

  const refresh = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: SessionUser; subscription: { premium: boolean } }>('/api/auth/me');
      setState({
        status: 'ready',
        user: data.user,
        premium: Boolean(data.subscription?.premium),
        error: null,
      });
    } catch {
      setState({ status: 'ready', user: null, premium: false, error: null });
    }
  }, []);

  const signOut = useCallback(async () => {
    await apiPost('/api/auth/logout').catch(() => undefined);
    setState({ status: 'ready', user: null, premium: false, error: null });
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<SessionContextValue>(
    () => ({ ...state, refresh, signOut }),
    [state, refresh, signOut],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  return useContext(SessionContext);
}
