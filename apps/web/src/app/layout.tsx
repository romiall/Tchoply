import '@tchoply/ui/tokens.css';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { parseWebConfig } from '@tchoply/config';
import { SessionProvider } from '@/lib/session-provider';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter'
});

export const metadata: Metadata = {
  title: 'Tchoply — Gestion commerciale et opérations',
  description: 'Gestion commerciale, relation client, stocks, livraisons et pilotage opérationnel.',
  manifest: '/manifest.webmanifest'
};

export const viewport: Viewport = {
  themeColor: '#4338ca',
  width: 'device-width',
  initialScale: 1
};

// Rendu dynamique requis pour injecter la configuration d'instance (API_PUBLIC_URL, APP_PUBLIC_NAME)
// au démarrage du conteneur OCI sans reconstruire l'image par client (ADR-0001 / ADR-0008).
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: ReactNode }) {
  const resolvedApiBaseUrl =
    process.env.API_PUBLIC_URL ??
    process.env.NEXT_PUBLIC_API_BASE_URL ??
    (process.env.API_INTERNAL_URL ? '' : undefined);

  const webConfig = parseWebConfig({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_API_BASE_URL: resolvedApiBaseUrl,
    NEXT_PUBLIC_APP_NAME:
      process.env.APP_PUBLIC_NAME ?? process.env.NEXT_PUBLIC_APP_NAME
  });

  return (
    <html lang="fr" className={inter.variable}>
      <body className="min-h-screen bg-canvas text-ink-primary antialiased">
        <SessionProvider apiBaseUrl={webConfig.NEXT_PUBLIC_API_BASE_URL}>
          {children}
        </SessionProvider>
      </body>
    </html>
  );
}
