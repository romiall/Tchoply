'use client';

/**
 * Stockage local IndexedDB de la PWA Livreur (ADR-0006 & ADR-0011).
 * - Conserve uniquement les données minimales des missions affectées, les photos compressées en attente
 *   et la file d'opérations locales.
 * - Zéro secret ni jeton d'authentification stocké.
 * - Cloisonné par userId : purge immédiate en cas de changement de compte ou révocation serveur (QA-WF-17).
 */

export interface CachedMissionRecord {
  id: string;
  missionNumber: string;
  status: string;
  version: number;
  deliveryAddress: string | null;
  requiredProofTypes: string[];
  order: {
    id: string;
    orderNumber: string | null;
    totalMinor: number;
    currencyCode: string;
    contact: { fullName: string };
  };
  cachedAtIso: string;
}

export interface PendingOfflinePhoto {
  filename: string;
  mimeType: string;
  dataBase64: string;
  sizeBytes: number;
}

export interface QueuedDeliveryOperation {
  clientOperationUuid: string;
  ownerUserId: string;
  missionId: string;
  missionNumber: string;
  expectedVersion: number;
  toStatus: 'in_transit' | 'arrived' | 'delivered' | 'failed' | 'rescheduled';
  reason?: string;
  reasonCode?: string;
  proofs?: Array<{
    proofType: 'photo' | 'recipient_code' | 'signature' | 'note';
    mediaAssetId?: string;
    codeValue?: string;
    notes?: string;
    capturedAt: string;
  }>;
  pendingPhoto?: PendingOfflinePhoto;
  declaredPayment?: {
    paymentMethodCode: string;
    amountMinor: number;
    reference?: string;
  };
  syncState: 'pending' | 'failed_temp' | 'conflict';
  lastError?: string;
  createdAtIso: string;
}

const DB_NAME = 'tchoply_pwa_offline_v1';
const DB_VERSION = 1;
const STORE_MISSIONS = 'missions_cache';
const STORE_OPS = 'pending_ops';
const OWNER_KEY = 'tchoply_pwa_owner_user_id';

/**
 * Compresse une photo capturée sur smartphone (max 1280px, JPEG 0.78) pour le stockage IndexedDB
 * et un téléversement rapide sur connexion 3G dégradée (Doc 08 §5.2).
 */
export async function compressPhotoFileToBase64(file: File): Promise<PendingOfflinePhoto> {
  const safeName = (file.name || `preuve-${Date.now()}.jpg`).replace(/[^a-zA-Z0-9._-]/g, '_');

  const readRawBase64 = async (blob: Blob, filename: string, mimeType: string): Promise<PendingOfflinePhoto> => {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error ?? new Error('FILE_READ_ERROR'));
      reader.readAsDataURL(blob);
    });
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] ?? '' : dataUrl;
    return { filename, mimeType, dataBase64: base64, sizeBytes: blob.size };
  };

  if (typeof document === 'undefined' || !file.type.startsWith('image/')) {
    return readRawBase64(file, safeName, file.type || 'image/jpeg');
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('IMAGE_DECODE_ERROR'));
        el.src = objectUrl;
      });
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return readRawBase64(file, safeName, file.type || 'image/jpeg');
      ctx.drawImage(img, 0, 0, width, height);

      const compressedBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.78)
      );
      if (!compressedBlob) return readRawBase64(file, safeName, file.type || 'image/jpeg');
      const jpegName = safeName.replace(/\.[^.]+$/, '') + '.jpg';
      return readRawBase64(compressedBlob, jpegName, 'image/jpeg');
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return readRawBase64(file, safeName, file.type || 'image/jpeg');
  }
}

export function base64ToBlob(dataBase64: string, mimeType: string): Blob {
  const binary = atob(dataBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function openPwaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('INDEXEDDB_UNAVAILABLE'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MISSIONS)) {
        db.createObjectStore(STORE_MISSIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_OPS)) {
        db.createObjectStore(STORE_OPS, { keyPath: 'clientOperationUuid' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('INDEXEDDB_OPEN_ERROR'));
  });
}

export async function purgePwaOfflineCache(): Promise<void> {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(OWNER_KEY);
  }
  try {
    const db = await openPwaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_MISSIONS, STORE_OPS], 'readwrite');
      tx.objectStore(STORE_MISSIONS).clear();
      tx.objectStore(STORE_OPS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback silencieux si IndexedDB indisponible
  }
}

export async function ensurePwaCacheOwner(userId: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const previous = window.localStorage.getItem(OWNER_KEY);
  if (previous && previous !== userId) {
    await purgePwaOfflineCache();
  }
  window.localStorage.setItem(OWNER_KEY, userId);
}

export async function saveMissionsCache(userId: string, missions: CachedMissionRecord[]): Promise<void> {
  await ensurePwaCacheOwner(userId);
  try {
    const db = await openPwaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MISSIONS, 'readwrite');
      const store = tx.objectStore(STORE_MISSIONS);
      store.clear();
      for (const m of missions) {
        store.put(m);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback sans crash hors IndexedDB
  }
}

export async function loadMissionsCache(userId: string): Promise<CachedMissionRecord[]> {
  await ensurePwaCacheOwner(userId);
  try {
    const db = await openPwaDb();
    const rows = await new Promise<CachedMissionRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_MISSIONS, 'readonly');
      const req = tx.objectStore(STORE_MISSIONS).getAll();
      req.onsuccess = () => resolve((req.result as CachedMissionRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows;
  } catch {
    return [];
  }
}

export async function enqueueOfflineOperation(op: QueuedDeliveryOperation): Promise<void> {
  await ensurePwaCacheOwner(op.ownerUserId);
  const db = await openPwaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_OPS, 'readwrite');
    tx.objectStore(STORE_OPS).put(op);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listQueuedOperations(userId: string): Promise<QueuedDeliveryOperation[]> {
  await ensurePwaCacheOwner(userId);
  try {
    const db = await openPwaDb();
    const rows = await new Promise<QueuedDeliveryOperation[]>((resolve, reject) => {
      const tx = db.transaction(STORE_OPS, 'readonly');
      const req = tx.objectStore(STORE_OPS).getAll();
      req.onsuccess = () =>
        resolve(
          ((req.result as QueuedDeliveryOperation[]) ?? [])
            .filter((r) => r.ownerUserId === userId)
            .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso))
        );
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows;
  } catch {
    return [];
  }
}

export async function removeQueuedOperation(clientOperationUuid: string): Promise<void> {
  try {
    const db = await openPwaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_OPS, 'readwrite');
      tx.objectStore(STORE_OPS).delete(clientOperationUuid);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // noop
  }
}
