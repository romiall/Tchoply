'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { TchoplyApiError } from '@tchoply/api-contracts';
import { Button, InlineAlert, Input, Label } from '@tchoply/ui';
import { sanitizeBrandName } from '@/lib/formatters';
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
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const brandName = sanitizeBrandName(bootstrap.displayName);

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
    <main className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-[26rem]">
        {/* En-tête de marque sobre */}
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-brand text-lg font-semibold text-ink-inverse shadow-card">
            {brandName.slice(0, 1).toUpperCase()}
          </div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            {brandName}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Connectez-vous à votre espace de gestion dédié
          </p>
        </div>

        {/* Carte de connexion */}
        <section className="rounded-xl border border-line-subtle bg-surface p-6 shadow-card sm:p-7">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
            {errorMessage ? (
              <InlineAlert tone="danger" title="Connexion impossible">
                {errorMessage}
              </InlineAlert>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="login-email">Adresse e-mail</Label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <Input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="username"
                  placeholder="nom@entreprise.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-10 pl-9"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-password">Mot de passe</Label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <Input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="current-password"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-10 pl-9 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-1 text-ink-muted hover:text-ink-primary cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" loading={submitting} size="lg" className="w-full">
              {submitting ? 'Connexion en cours…' : 'Se connecter'}
            </Button>
          </form>
        </section>

        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-ink-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-ink-secondary" aria-hidden="true" />
          <span>Accès sécurisé par session dédiée et contrôle des rôles</span>
        </div>
      </div>
    </main>
  );
}
