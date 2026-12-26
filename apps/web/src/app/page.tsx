import { createTchoplyApiClient } from '@tchoply/api-contracts';
import { parseWebConfig } from '@tchoply/config';
import { InlineAlert, StatusBadge, SurfaceCard } from '@tchoply/ui';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const webConfig = parseWebConfig({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME
  });

  // Vérifie que le client OpenAPI typé s'initialise proprement depuis @tchoply/api-contracts.
  const apiClient = createTchoplyApiClient({
    baseUrl: webConfig.NEXT_PUBLIC_API_BASE_URL
  });

  return (
    <main
      style={{
        maxWidth: '56rem',
        margin: '0 auto',
        padding: '2.5rem 1.25rem',
        display: 'grid',
        gap: '1.25rem'
      }}
    >
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.65rem' }}>{webConfig.NEXT_PUBLIC_APP_NAME}</h1>
          <p style={{ margin: '0.25rem 0 0', color: 'var(--tchoply-ink-secondary)' }}>
            Socle applicatif J0 initialisé — instance dédiée isolée
          </p>
        </div>
        <StatusBadge tone="info" label="Jalon J0 — Fondations" />
      </header>

      <SurfaceCard
        title="Architecture active"
        subtitle="Monolithe modulaire TypeScript (ADR-0001 à ADR-0011)"
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
          <StatusBadge tone="success" label="Web Next.js + PWA" />
          <StatusBadge tone="success" label="API NestJS /api/v1" />
          <StatusBadge tone="success" label="Worker BullMQ / Outbox" />
          <StatusBadge tone="success" label="PostgreSQL + S3 privé" />
        </div>
        <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--tchoply-ink-secondary)' }}>
          Endpoint API configuré :{' '}
          <code style={{ fontFamily: 'var(--tchoply-font-mono)' }}>
            {webConfig.NEXT_PUBLIC_API_BASE_URL}
          </code>{' '}
          (client typé prêt : {typeof apiClient.getHealthReady === 'function' ? 'actif' : 'inactif'}).
        </p>
      </SurfaceCard>

      <InlineAlert tone="neutral" title="Prochaine étape : Jalon J1">
        L&apos;authentification par sessions PostgreSQL (ADR-0011), le RBAC configurable,
        l&apos;administration d&apos;instance, le catalogue et le grand livre de stock append-only
        (EP-02 à EP-04) s&apos;appuieront directement sur ce socle.
      </InlineAlert>
    </main>
  );
}
