import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import type { ApiConfig } from '@tchoply/config';
import { API_CONFIG_TOKEN } from '../../common/config/app-config.module';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  MEDIA_STORAGE_ADAPTER_TOKEN,
  MediaStorageAdapter
} from '../media/media-storage.adapter';
import type { DependencyHealthDto, ReadinessResponseDto } from './health.dto';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(MEDIA_STORAGE_ADAPTER_TOKEN) private readonly storage: MediaStorageAdapter,
    @Inject(API_CONFIG_TOKEN) private readonly config: ApiConfig
  ) {}

  async checkReadiness(): Promise<ReadinessResponseDto> {
    const [postgres, redis, storage] = await Promise.all([
      this.checkPostgres(),
      this.checkRedis(),
      this.storage.checkHealth()
    ]);

    const allUp =
      postgres.status === 'up' && redis.status === 'up' && storage.status === 'up';

    return {
      status: allUp ? 'ready' : 'degraded',
      timestamp: new Date().toISOString(),
      checks: {
        postgres,
        redis,
        storage
      }
    };
  }

  private async checkPostgres(): Promise<DependencyHealthDto> {
    try {
      const latencyMs = await this.prisma.ping();
      return { status: 'up', latencyMs };
    } catch (error) {
      return {
        status: 'down',
        error: error instanceof Error ? error.name : 'POSTGRES_UNREACHABLE'
      };
    }
  }

  private async checkRedis(): Promise<DependencyHealthDto> {
    const start = Date.now();
    const client = new Redis(this.config.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      enableOfflineQueue: false
    });
    try {
      await client.connect();
      await client.ping();
      return { status: 'up', latencyMs: Date.now() - start };
    } catch (error) {
      return {
        status: 'down',
        latencyMs: Date.now() - start,
        error: error instanceof Error ? error.name : 'REDIS_UNREACHABLE'
      };
    } finally {
      client.disconnect();
    }
  }
}
