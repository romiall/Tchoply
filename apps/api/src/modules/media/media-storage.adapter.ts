export interface StorageUploadInput {
  objectKey: string;
  body: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
}

export interface StorageSignedUrlOptions {
  objectKey: string;
  expiresInSeconds: number;
  downloadFilename?: string;
}

/**
 * Interface interne d'abstraction du stockage objet privé (ADR-0007).
 * Aucun module métier ne dépend directement du SDK S3.
 */
export interface MediaStorageAdapter {
  putPrivateObject(input: StorageUploadInput): Promise<void>;
  getSignedReadUrl(options: StorageSignedUrlOptions): Promise<string>;
  deleteObject(objectKey: string): Promise<void>;
  checkHealth(): Promise<{ status: 'up' | 'down'; latencyMs: number; error?: string }>;
}

export const MEDIA_STORAGE_ADAPTER_TOKEN = Symbol('MEDIA_STORAGE_ADAPTER_TOKEN');
