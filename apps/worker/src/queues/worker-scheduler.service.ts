import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  AutomationsService,
  CampaignsService,
  MediaService,
  StructuredLoggerService
} from '@tchoply/api';
import type { WorkerConfig } from '@tchoply/config';
import { WORKER_CONFIG_TOKEN } from './queue.constants';

/**
 * Planificateur périodique du Worker (v1.2.0) :
 * 1. Exécute les relances/séquences planifiées arrivées à échéance (`AutomationsService.processDueFollowUps`)
 * 2. Lance les campagnes APPROUVÉES HUMAINEMENT programmées (`CampaignsService.processScheduledApprovedCampaigns`)
 * 3. Purge périodiquement les médias/exports expirés sur S3 (`MediaService.cleanupExpiredAssets`)
 */
@Injectable()
export class WorkerSchedulerService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private tickCount = 0;

  constructor(
    @Inject(WORKER_CONFIG_TOKEN) private readonly config: WorkerConfig,
    private readonly automations: AutomationsService,
    private readonly campaigns: CampaignsService,
    private readonly media: MediaService,
    private readonly logger: StructuredLoggerService
  ) {}

  onModuleInit(): void {
    if (this.config.NODE_ENV === 'test') {
      return;
    }
    this.timer = setInterval(() => {
      void this.runTick();
    }, this.config.WORKER_SCHEDULER_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runTick(now: Date = new Date()): Promise<{
    followUpsProcessed: number;
    campaignsLaunched: number;
    mediaExpired: number;
  }> {
    if (this.running) {
      return { followUpsProcessed: 0, campaignsLaunched: 0, mediaExpired: 0 };
    }
    this.running = true;
    this.tickCount += 1;

    try {
      const followUps = await this.automations.processDueFollowUps(now, 25);
      const campaigns = await this.campaigns.processScheduledApprovedCampaigns(now);
      const media =
        this.tickCount % 10 === 1
          ? await this.media.cleanupExpiredAssets(now, 50)
          : { scanned: 0, expired: 0, failed: 0 };

      if (followUps.processed > 0 || campaigns.launched > 0 || media.expired > 0) {
        this.logger.info('Cycle planificateur worker exécuté', {
          module: 'worker-scheduler',
          followUpsProcessed: followUps.processed,
          campaignsLaunched: campaigns.launched,
          mediaExpired: media.expired
        });
      }

      return {
        followUpsProcessed: followUps.processed,
        campaignsLaunched: campaigns.launched,
        mediaExpired: media.expired
      };
    } catch (error) {
      this.logger.error('Erreur cycle planificateur worker', {
        module: 'worker-scheduler',
        error: error instanceof Error ? error.message : 'SCHEDULER_ERROR'
      });
      return { followUpsProcessed: 0, campaignsLaunched: 0, mediaExpired: 0 };
    } finally {
      this.running = false;
    }
  }
}
