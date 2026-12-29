/**
 * Pont natif typé pour l'application mobile Tchoply Terrain (Capacitor 7 Android / iOS).
 * Détecte automatiquement les plugins natifs Capacitor (`window.Capacitor.Plugins`)
 * et bascule gracieusement sur les API Web/PWA standard hors conteneur natif.
 */

export interface CapturedProofPhoto {
  base64Data: string;
  mimeType: string;
  source: 'capacitor_camera' | 'web_fallback';
  capturedAt: string;
}

export interface GpsFix {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  source: 'capacitor_geolocation' | 'web_geolocation';
  capturedAt: string;
}

export interface NetworkSnapshot {
  connected: boolean;
  connectionType: string;
  source: 'capacitor_network' | 'web_navigator';
}

export interface CapacitorRuntimeWindow {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      Camera?: {
        getPhoto: (opts: {
          quality: number;
          resultType: 'base64';
          source: 'CAMERA' | 'PROMPT';
          width?: number;
        }) => Promise<{ base64String?: string; format?: string }>;
      };
      Geolocation?: {
        getCurrentPosition: (opts?: {
          enableHighAccuracy?: boolean;
          timeout?: number;
        }) => Promise<{
          coords: { latitude: number; longitude: number; accuracy?: number };
        }>;
      };
      Preferences?: {
        get: (opts: { key: string }) => Promise<{ value: string | null }>;
        set: (opts: { key: string; value: string }) => Promise<void>;
        remove: (opts: { key: string }) => Promise<void>;
      };
      Network?: {
        getStatus: () => Promise<{ connected: boolean; connectionType: string }>;
      };
      PushNotifications?: {
        requestPermissions: () => Promise<{ receive: string }>;
        register: () => Promise<void>;
      };
    };
  };
}

function getRuntimeWindow(): (Window & CapacitorRuntimeWindow) | undefined {
  if (typeof globalThis === 'undefined') return undefined;
  return (globalThis as unknown as { window?: Window & CapacitorRuntimeWindow }).window;
}

export function isRunningInNativeShell(): boolean {
  const win = getRuntimeWindow();
  return Boolean(win?.Capacitor?.isNativePlatform?.());
}

export function getMobilePlatformName(): 'ios' | 'android' | 'web' {
  const win = getRuntimeWindow();
  const raw = win?.Capacitor?.getPlatform?.();
  if (raw === 'ios' || raw === 'android') {
    return raw;
  }
  return 'web';
}

export async function captureNativeProofPhoto(options: {
  quality?: number;
  maxWidthPx?: number;
} = {}): Promise<CapturedProofPhoto | null> {
  const win = getRuntimeWindow();
  const camera = win?.Capacitor?.Plugins?.Camera;
  if (!camera) {
    return null;
  }

  const photo = await camera.getPhoto({
    quality: options.quality ?? 80,
    resultType: 'base64',
    source: 'CAMERA',
    width: options.maxWidthPx ?? 1280
  });

  if (!photo.base64String) {
    return null;
  }

  const format = (photo.format ?? 'jpeg').toLowerCase();
  return {
    base64Data: photo.base64String,
    mimeType: format === 'png' ? 'image/png' : 'image/jpeg',
    source: 'capacitor_camera',
    capturedAt: new Date().toISOString()
  };
}

export async function getCurrentGpsFix(timeoutMs = 10000): Promise<GpsFix | null> {
  const win = getRuntimeWindow();
  const geoPlugin = win?.Capacitor?.Plugins?.Geolocation;

  if (geoPlugin) {
    const pos = await geoPlugin.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: timeoutMs
    });
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracyMeters: pos.coords.accuracy ?? null,
      source: 'capacitor_geolocation',
      capturedAt: new Date().toISOString()
    };
  }

  const webGeo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
  if (!webGeo) {
    return null;
  }

  return new Promise((resolve) => {
    webGeo.getCurrentPosition(
      (pos) =>
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy ?? null,
          source: 'web_geolocation',
          capturedAt: new Date().toISOString()
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs }
    );
  });
}

export async function getNetworkSnapshot(): Promise<NetworkSnapshot> {
  const win = getRuntimeWindow();
  const net = win?.Capacitor?.Plugins?.Network;
  if (net) {
    const status = await net.getStatus();
    return {
      connected: status.connected,
      connectionType: status.connectionType,
      source: 'capacitor_network'
    };
  }

  const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
  return {
    connected: online,
    connectionType: online ? 'wifi_or_cellular' : 'none',
    source: 'web_navigator'
  };
}

export async function saveOfflinePreference(key: string, value: string): Promise<void> {
  const win = getRuntimeWindow();
  const prefs = win?.Capacitor?.Plugins?.Preferences;
  if (prefs) {
    await prefs.set({ key, value });
    return;
  }
  win?.localStorage?.setItem(key, value);
}

export async function readOfflinePreference(key: string): Promise<string | null> {
  const win = getRuntimeWindow();
  const prefs = win?.Capacitor?.Plugins?.Preferences;
  if (prefs) {
    const res = await prefs.get({ key });
    return res.value ?? null;
  }
  return win?.localStorage?.getItem(key) ?? null;
}

export async function requestNativePushRegistration(): Promise<'granted' | 'denied' | 'unsupported'> {
  const win = getRuntimeWindow();
  const push = win?.Capacitor?.Plugins?.PushNotifications;
  if (!push) {
    return 'unsupported';
  }
  const perm = await push.requestPermissions();
  if (perm.receive === 'granted') {
    await push.register();
    return 'granted';
  }
  return 'denied';
}
