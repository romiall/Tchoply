'use client';

import { PageHeader, StatusBadge, SurfaceCard } from '@tchoply/ui';
import { BackofficeFrame } from '@/components/BackofficeFrame';
import { useSession } from '@/lib/session-provider';

const QUICK_MODULES = [
  { href: '/rapports', title: 'Tableau de bord', desc: 'CA confirmé, stocks, livraisons, finances et coûts IA' },
  { href: '/discussions', title: 'Discussions WhatsApp', desc: 'Conversations temps réel SSE, reprise humaine et notes internes' },
  { href: '/commercial/contacts', title: 'CRM & Contacts', desc: 'Contacts normalisés, consentements opt-out et pipeline commercial' },
  { href: '/commandes', title: 'Commandes', desc: 'Brouillons, récapitulatif serveur, confirmation atomique et retours' },
  { href: '/catalogue', title: 'Catalogue & Tarifs', desc: 'Produits, variantes, promotions UTC et masquage des coûts' },
  { href: '/stocks', title: 'Stocks & Inventaires', desc: 'Grand livre append-only, réservations et inventaires approuvés' },
  { href: '/livraisons', title: 'Livraisons Back-Office', desc: 'Missions, preuves, incidents et arbitrage des conflits PWA' },
  { href: '/terrain', title: 'PWA Livreur Terrain', desc: 'Mode hors-ligne IndexedDB, preuves terrain et soumission de remise' },
  { href: '/finances', title: 'Finances & Caisse', desc: 'Encaissements déclarés vs vérifiés, remises et écarts tracés' },
  { href: '/automatisations', title: 'Automatisations', desc: 'Règles événementielles bornées et relances revalidées' },
  { href: '/administration/ia', title: 'Administration IA', desc: 'Capacités dissociées, plafonds mensuels et consignes versionnées' },
  { href: '/imports-exports', title: 'Imports & Portabilité', desc: 'Import CSV staging et export intégral des données client' }
];

export default function HomePage() {
  const { actor, bootstrap } = useSession();

  return (
    <BackofficeFrame>
      <PageHeader
        title={`Bienvenue sur ${bootstrap.displayName}`}
        subtitle="Socle opérationnel V1 Core actif — instance dédiée isolée"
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
            Modules activés ({bootstrap.enabledModules.length}) : {bootstrap.enabledModules.join(', ')}.
          </p>
        </SurfaceCard>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(17rem, 1fr))',
            gap: '0.85rem'
          }}
        >
          {QUICK_MODULES.map((mod) => (
            <a
              key={mod.href}
              href={mod.href}
              style={{ textDecoration: 'none', color: 'inherit' }}
            >
              <SurfaceCard title={mod.title}>
                <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--tchoply-ink-secondary)' }}>
                  {mod.desc}
                </p>
              </SurfaceCard>
            </a>
          ))}
        </div>
      </div>
    </BackofficeFrame>
  );
}
