import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { ApiConfig } from '@tchoply/config';
import type {
  MediaStorageAdapter,
  StorageSignedUrlOptions,
  StorageUploadInput
} from './media-storage.adapter';

export class S3MediaStorageAdapter implements MediaStorageAdapter {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: Pick<
    ApiConfig,
    'S3_ENDPOINT' | 'S3_REGION' | 'S3_BUCKET' | 'S3_ACCESS_KEY_ID' | 'S3_SECRET_ACCESS_KEY' | 'S3_FORCE_PATH_STYLE'
  >) {
    this.bucket = config.S3_BUCKET;
    this.client = new S3Client({
      region: config.S3_REGION,
      endpoint: config.S3_ENDPOINT,
      forcePathStyle: config.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: config.S3_ACCESS_KEY_ID,
        secretAccessKey: config.S3_SECRET_ACCESS_KEY
      }
    });
  }

  async putPrivateObject(input: StorageUploadInput): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.objectKey,
        Body: input.body,
        ContentType: input.contentType,
        Metadata: input.metadata
      })
    );
  }

  async getSignedReadUrl(options: StorageSignedUrlOptions): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: options.objectKey,
      ...(options.downloadFilename
        ? {
            ResponseContentDisposition: `inline; filename="${options.downloadFilename.replace(/"/g, '')}"`
          }
        : {})
    });
    return getSignedUrl(this.client, command, {
      expiresIn: options.expiresInSeconds
    });
  }

  async deleteObject(objectKey: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: objectKey
      })
    );
  }

  async checkHealth(): Promise<{ status: 'up' | 'down'; latencyMs: number; error?: string }> {
    const start = Date.now();
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return { status: 'up', latencyMs: Date.now() - start };
    } catch (error) {
      return {
        status: 'down',
        latencyMs: Date.now() - start,
        error: error instanceof Error ? error.name : 'S3_UNREACHABLE'
      };
    }
  }
}

/**
 * Adaptateur mémoire utilisé exclusivement en tests unitaires et CI hors S3.
 * Interdit en production par @tchoply/config.
 */
export class InMemoryMediaStorageAdapter implements MediaStorageAdapter {
  private readonly store = new Map<string, { body: Buffer; contentType: string }>();

  async putPrivateObject(input: StorageUploadInput): Promise<void> {
    this.store.set(input.objectKey, {
      body: Buffer.from(input.body),
      contentType: input.contentType
    });
  }

  async getSignedReadUrl(options: StorageSignedUrlOptions): Promise<string> {
    if (!this.store.has(options.objectKey)) {
      throw new Error(`Objet introuvable en mémoire : ${options.objectKey}`);
    }
    const exp = Math.floor(Date.now() / 1000) + options.expiresInSeconds;
    return `https://signed.local/${encodeURIComponent(options.objectKey)}?exp=${exp}`;
  }

  async deleteObject(objectKey: string): Promise<void> {
    this.store.delete(objectKey);
  }

  async checkHealth(): Promise<{ status: 'up' | 'down'; latencyMs: number }> {
    return { status: 'up', latencyMs: 0 };
  }

  public hasObject(objectKey: string): boolean {
    return this.store.has(objectKey);
  }
}
