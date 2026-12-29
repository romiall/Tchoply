import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCapacitorConfig } from '../capacitor.config';
import {
  captureNativeProofPhoto,
  getCurrentGpsFix,
  getMobilePlatformName,
  getNetworkSnapshot,
  isRunningInNativeShell,
  readOfflinePreference,
  requestNativePushRegistration,
  saveOfflinePreference
} from '../native-bridge';

describe('@tchoply/mobile — Socle Natif Capacitor 7 & Fallback PWA', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).window;
  });

  it('construit la config Capacitor avec HTTPS obligatoire par défaut et chemin /terrain', () => {
    const cfg = buildCapacitorConfig({
      TCHOP_INSTANCE_URL: 'https://app.entreprise-a.example/',
      TCHOP_MOBILE_APP_ID: 'com.entreprisea.tchoply',
      TCHOP_MOBILE_APP_NAME: 'Entreprise A Terrain'
    });
    expect(cfg.appId).toBe('com.entreprisea.tchoply');
    expect(cfg.server.url).toBe('https://app.entreprise-a.example/terrain');
    expect(cfg.server.cleartext).toBe(false);

    expect(() =>
      buildCapacitorConfig({ TCHOP_INSTANCE_URL: 'http://insecure.example' })
    ).toThrow(/HTTPS/);
  });

  it('bascule gracieusement sur le mode Web/PWA hors shell natif Capacitor', async () => {
    const store = new Map<string, string>();
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        }
      }
    };

    expect(isRunningInNativeShell()).toBe(false);
    expect(getMobilePlatformName()).toBe('web');
    expect(await captureNativeProofPhoto()).toBeNull();
    expect(await requestNativePushRegistration()).toBe('unsupported');

    await saveOfflinePreference('tchoply_courier_id', 'usr-42');
    expect(await readOfflinePreference('tchoply_courier_id')).toBe('usr-42');
    const net = await getNetworkSnapshot();
    expect(net.source).toBe('web_navigator');
  });

  it('délègue caméra, GPS, réseau, stockage et push aux plugins natifs Capacitor lorsqu’ils sont présents', async () => {
    const setMock = vi.fn().mockResolvedValue(undefined);
    const registerMock = vi.fn().mockResolvedValue(undefined);

    (globalThis as Record<string, unknown>).window = {
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        Plugins: {
          Camera: {
            getPhoto: vi.fn().mockResolvedValue({ base64String: 'ZmFrZS1qcGVn', format: 'jpeg' })
          },
          Geolocation: {
            getCurrentPosition: vi.fn().mockResolvedValue({
              coords: { latitude: 4.0511, longitude: 9.7679, accuracy: 8 }
            })
          },
          Network: {
            getStatus: vi.fn().mockResolvedValue({ connected: true, connectionType: '4g' })
          },
          Preferences: {
            get: vi.fn().mockResolvedValue({ value: 'queued-ops-json' }),
            set: setMock,
            remove: vi.fn()
          },
          PushNotifications: {
            requestPermissions: vi.fn().mockResolvedValue({ receive: 'granted' }),
            register: registerMock
          }
        }
      }
    };

    expect(isRunningInNativeShell()).toBe(true);
    expect(getMobilePlatformName()).toBe('android');

    const photo = await captureNativeProofPhoto({ quality: 75 });
    expect(photo?.source).toBe('capacitor_camera');
    expect(photo?.mimeType).toBe('image/jpeg');

    const gps = await getCurrentGpsFix();
    expect(gps?.source).toBe('capacitor_geolocation');
    expect(gps?.latitude).toBe(4.0511);

    const net = await getNetworkSnapshot();
    expect(net).toEqual({ connected: true, connectionType: '4g', source: 'capacitor_network' });

    await saveOfflinePreference('queue', '[]');
    expect(setMock).toHaveBeenCalledWith({ key: 'queue', value: '[]' });
    expect(await readOfflinePreference('queue')).toBe('queued-ops-json');

    expect(await requestNativePushRegistration()).toBe('granted');
    expect(registerMock).toHaveBeenCalledOnce();
  });
});
