'use client';

import { InlineAlert, PageHeader, StatusBadge, SurfaceCard } from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { useSession } from '@/lib/session-provider';

export default function HomePage() {
  const { actor, bootstrap } = useSession();

  return (
    <BackofficeFrame>
      <PageHeader
        title={`Bienvenue sur ${bootstrap.displayName}`}
        subtitle="Socle opérationnel J1 actif — instance dédiée isolée"
      />

      <div style={{ display: 'grid', gap: '1rem' }}>
        <SurfaceCard
          title="Votre session et périmètre actif"
          subtitle="Permissions évaluées côté serveur (ADR-0011)"
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
            {actor?.roleCodes.map((code) => (
              <StatusBadge key={code} tone="info" label={`Rôle : ${code}`} />
            ))}
            <StatusBadge
              tone="success"
              label={`Devise instance : ${bootstrap.currencyCode} (${bootstrap.currencySymbol})`}
            />
            <StatusBadge tone="neutral" label={`Fuseau : ${bootstrap.timezone}`} />
          </div>
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--tchoply-ink-secondary)' }}>
            Modules activés : {bootstrap.enabledModules.join(', ')}.
          </p>
        </SurfaceCard>

        <InlineAlert tone="neutral" title="Modules J1 disponibles">
          Utilisez la navigation ci-dessus pour accéder au Catalogue, au Grand Livre de Stock, à
          l’Administration et au Journal d’audit selon vos permissions.
        </InlineAlert>
      </div>
    </BackofficeFrame>
  );
}
