'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { TchoplyApiError } from '@tchoply/api-contracts';
import { InlineAlert, SurfaceCard } from '@tchoply/ui';
import { useSession } from '@/lib/session-provider';

/**
 * Écran de connexion mono-instance (US-02.04, UX/UI §5.1).
 * Aucun sélecteur multi-client : l'URL appartient à une seule entreprise dédiée.
 */
export default function LoginPage() {
  const router = useRouter();
  const { bootstrap, login } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      router.push('/');
    } catch (err) {
      if (err instanceof TchoplyApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Service temporairement indisponible. Veuillez réessayer.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main style={{ maxWidth: '26rem', margin: '4rem auto', padding: '1rem' }}>
      <SurfaceCard
        title={bootstrap.displayName}
        subtitle="Connexion à votre espace d’instance dédiée"
      >
        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'grid', gap: '0.9rem' }}>
          {errorMessage && (
            <InlineAlert tone="danger" title="Authentification refusée">
              {errorMessage}
            </InlineAlert>
          )}

          <div style={{ display: 'grid', gap: '0.3rem' }}>
            <label htmlFor="login-email" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
              Adresse e-mail
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{
                padding: '0.55rem 0.7rem',
                borderRadius: 'var(--tchoply-radius-sm)',
                border: '1px solid var(--tchoply-border-strong)'
              }}
            />
          </div>

          <div style={{ display: 'grid', gap: '0.3rem' }}>
            <label htmlFor="login-password" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
              Mot de passe
            </label>
            <input
              id="login-password"
              type="password"
              required
              minLength={8}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{
                padding: '0.55rem 0.7rem',
                borderRadius: 'var(--tchoply-radius-sm)',
                border: '1px solid var(--tchoply-border-strong)'
              }}
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            style={{
              padding: '0.6rem 1rem',
              borderRadius: 'var(--tchoply-radius-sm)',
              border: 'none',
              backgroundColor: 'var(--tchoply-brand-accent)',
              color: 'var(--tchoply-ink-inverse)',
              fontWeight: 600,
              cursor: submitting ? 'wait' : 'pointer'
            }}
          >
            {submitting ? 'Authentification en cours…' : 'Se connecter'}
          </button>
        </form>
      </SurfaceCard>
    </main>
  );
}
