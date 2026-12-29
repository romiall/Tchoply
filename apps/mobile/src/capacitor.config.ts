export interface TchoplyCapacitorConfig {
  appId: string;
  appName: string;
  webDir: string;
  server: {
    url?: string;
    androidScheme: 'https' | 'http';
    cleartext: boolean;
  };
  plugins: {
    SplashScreen: {
      launchShowDuration: number;
      backgroundColor: string;
    };
    PushNotifications: {
      presentationOptions: string[];
    };
  };
}

/**
 * Construit dynamiquement la configuration Capacitor 7 pour une instance dédiée cliente.
 * L'URL cible (`/terrain`) est injectée par variable d'environnement `TCHOP_INSTANCE_URL`
 * lors du build Android/iOS afin qu'aucune instance cliente ne soit codée en dur.
 */
export function buildCapacitorConfig(env: Record<string, string | undefined> = process.env): TchoplyCapacitorConfig {
  const rawBaseUrl = env.TCHOP_INSTANCE_URL?.trim();
  const normalizedBase = rawBaseUrl ? rawBaseUrl.replace(/\/+$/, '') : undefined;
  const allowCleartext = env.TCHOP_MOBILE_ALLOW_HTTP === 'true';

  if (normalizedBase && !normalizedBase.startsWith('https://') && !allowCleartext) {
    throw new Error(
      'TCHOP_INSTANCE_URL doit utiliser HTTPS en production (ou définir TCHOP_MOBILE_ALLOW_HTTP=true en développement local).'
    );
  }

  return {
    appId: env.TCHOP_MOBILE_APP_ID?.trim() || 'com.tchoply.terrain',
    appName: env.TCHOP_MOBILE_APP_NAME?.trim() || 'Tchoply Terrain',
    webDir: '../web/public',
    server: {
      ...(normalizedBase ? { url: `${normalizedBase}/terrain` } : {}),
      androidScheme: allowCleartext ? 'http' : 'https',
      cleartext: allowCleartext
    },
    plugins: {
      SplashScreen: {
        launchShowDuration: 1200,
        backgroundColor: '#0f172a'
      },
      PushNotifications: {
        presentationOptions: ['badge', 'sound', 'alert']
      }
    }
  };
}

export default buildCapacitorConfig();
