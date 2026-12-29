'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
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
  brandAccentColor: '#4338ca',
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

  const csrfTokenRef = useRef<string | null>(null);
  const authSeqRef = useRef(0);

  const updateCsrfToken = useCallback((token: string | null) => {
    csrfTokenRef.current = token;
    setCsrfToken(token);
  }, []);

  const apiRequest = useCallback(
    <T,>(path: string, init?: RequestInit & { idempotencyKey?: string }) => {
      const client = createTchoplyApiClient({
        baseUrl: apiBaseUrl,
        csrfToken: csrfTokenRef.current ?? undefined
      });
      return client.request<T>(path, init);
    },
    [apiBaseUrl]
  );

  const refreshSession = useCallback(async () => {
    const seq = ++authSeqRef.current;
    setLoading(true);
    try {
      const baseClient = createTchoplyApiClient({ baseUrl: apiBaseUrl });
      const publicBoot = await baseClient
        .request<InstanceBootstrap>('/api/v1/settings/bootstrap')
        .catch(() => DEFAULT_BOOTSTRAP);
      if (seq !== authSeqRef.current) return;
      setBootstrap(publicBoot);

      if (typeof document !== 'undefined' && /^#[0-9a-fA-F]{6}$/.test(publicBoot.brandAccentColor)) {
        // Préserver l'accent indigo par défaut si l'instance est restée sur l'ancien bleu générique seedé
        const resolvedAccent =
          publicBoot.brandAccentColor.toLowerCase() === '#1d4ed8'
            ? '#4338ca'
            : publicBoot.brandAccentColor;
        document.documentElement.style.setProperty('--tchoply-brand-accent', resolvedAccent);
      }

      const me = await baseClient.request<WebActor>('/api/v1/auth/me');
      const csrf = await baseClient.request<{ csrfToken: string }>('/api/v1/auth/csrf');
      if (seq !== authSeqRef.current) return;
      setActor(me);
      updateCsrfToken(csrf.csrfToken);
    } catch (error) {
      if (seq !== authSeqRef.current) return;
      if (error instanceof TchoplyApiError && error.status === 401) {
        setActor(null);
        updateCsrfToken(null);
      } else {
        setActor(null);
      }
    } finally {
      if (seq === authSeqRef.current) {
        setLoading(false);
      }
    }
  }, [apiBaseUrl, updateCsrfToken]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const seq = ++authSeqRef.current;
      const baseClient = createTchoplyApiClient({ baseUrl: apiBaseUrl });
      const res = await baseClient.request<{
        actor: WebActor;
        csrfToken: string;
        expiresAt: string;
      }>('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, deviceContext: 'web-backoffice' })
      });
      if (seq !== authSeqRef.current) return;
      setActor(res.actor);
      updateCsrfToken(res.csrfToken);
      setLoading(false);
    },
    [apiBaseUrl, updateCsrfToken]
  );

  const logout = useCallback(async () => {
    authSeqRef.current += 1;
    try {
      await apiRequest<void>('/api/v1/auth/logout', { method: 'POST' });
    } finally {
      setActor(null);
      updateCsrfToken(null);
      setLoading(false);
    }
  }, [apiRequest, updateCsrfToken]);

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
