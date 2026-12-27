'use client';

/**
 * Stockage local IndexedDB de la PWA Livreur (ADR-0006 & ADR-0011).
 * - Conserve uniquement les données minimales des missions affectées et la file d'opérations locales.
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
    codeValue?: string;
    notes?: string;
    capturedAt: string;
  }>;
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
