'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import { createTchoplyApiClient, TchoplyApiError } from '@tchoply/api-contracts';

export interface WebActor {
  userId: string;
  email: string;
  fullName: string;
  sessionId: string;
  roleCodes: string[];
  permissions: string[];
}

export interface InstanceBootstrap {
  displayName: string;
  brandAccentColor: string;
  currencyCode: string;
  currencyExponent: number;
  currencySymbol: string;
  timezone: string;
  locale: string;
  enabledModules: string[];
}

interface SessionContextValue {
  loading: boolean;
  actor: WebActor | null;
  csrfToken: string | null;
  bootstrap: InstanceBootstrap;
  apiBaseUrl: string;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  apiRequest: <T>(path: string, init?: RequestInit & { idempotencyKey?: string }) => Promise<T>;
}

const DEFAULT_BOOTSTRAP: InstanceBootstrap = {
  displayName: 'Tchoply',
  brandAccentColor: '#1d4ed8',
  currencyCode: 'XXX',
  currencyExponent: 0,
  currencySymbol: '¤',
  timezone: 'UTC',
  locale: 'fr',
  enabledModules: ['M01', 'M02', 'M04', 'M05', 'M15']
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({
  apiBaseUrl,
  children
}: {
  apiBaseUrl: string;
  children: ReactNode;
}) {
  const [loading, setLoading] = useState(true);
  const [actor, setActor] = useState<WebActor | null>(null);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [bootstrap, setBootstrap] = useState<InstanceBootstrap>(DEFAULT_BOOTSTRAP);

  const client = useMemo(
    () =>
      createTchoplyApiClient({
        baseUrl: apiBaseUrl,
        csrfToken: csrfToken ?? undefined
      }),
    [apiBaseUrl, csrfToken]
  );

  const refreshSession = useCallback(async () => {
    setLoading(true);
    try {
      const publicBoot = await client
        .request<InstanceBootstrap>('/api/v1/settings/bootstrap')
        .catch(() => DEFAULT_BOOTSTRAP);
      setBootstrap(publicBoot);

      if (typeof document !== 'undefined' && /^#[0-9a-fA-F]{6}$/.test(publicBoot.brandAccentColor)) {
        document.documentElement.style.setProperty(
          '--tchoply-brand-accent',
          publicBoot.brandAccentColor
        );
      }

      const me = await client.request<WebActor>('/api/v1/auth/me');
      const csrf = await client.request<{ csrfToken: string }>('/api/v1/auth/csrf');
      setActor(me);
      setCsrfToken(csrf.csrfToken);
    } catch (error) {
      if (error instanceof TchoplyApiError && error.status === 401) {
        setActor(null);
        setCsrfToken(null);
      } else {
        setActor(null);
      }
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await client.request<{
        actor: WebActor;
        csrfToken: string;
        expiresAt: string;
      }>('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, deviceContext: 'web-backoffice' })
      });
      setActor(res.actor);
      setCsrfToken(res.csrfToken);
    },
    [client]
  );

  const logout = useCallback(async () => {
    try {
      await client.request<void>('/api/v1/auth/logout', { method: 'POST' });
    } finally {
      setActor(null);
      setCsrfToken(null);
    }
  }, [client]);

  const apiRequest = useCallback(
    <T,>(path: string, init?: RequestInit & { idempotencyKey?: string }) =>
      client.request<T>(path, init),
    [client]
  );

  const value = useMemo<SessionContextValue>(
    () => ({
      loading,
      actor,
      csrfToken,
      bootstrap,
      apiBaseUrl,
      login,
      logout,
      refreshSession,
      apiRequest
    }),
    [loading, actor, csrfToken, bootstrap, apiBaseUrl, login, logout, refreshSession, apiRequest]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error('useSession doit être utilisé à l’intérieur de SessionProvider.');
  }
  return ctx;
}
