import '@tchoply/ui/tokens.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Tchoply — Instance dédiée',
  description: 'Gestion commerciale, relation client, stocks, livraisons et pilotage opérationnel.',
  manifest: '/manifest.webmanifest'
};

export const viewport: Viewport = {
  themeColor: '#1d4ed8',
  width: 'device-width',
  initialScale: 1
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
