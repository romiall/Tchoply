import { Global, Module } from '@nestjs/common';
import {
  AI_MEDIA_ADAPTER_TOKEN,
  AI_STT_ADAPTER_TOKEN,
  AI_TEXT_ADAPTER_TOKEN,
  API_CONFIG_TOKEN,
  AiModule,
  AuditModule,
  AutomationsModule,
  CampaignsModule,
  ConversationsModule,
  ExtensionsModule,
  IdempotencyModule,
  MediaModule,
  ObservabilityModule,
  OutboxModule,
  PrismaModule,
  RealtimeModule,
  SettingsModule,
  WhatsAppModule
} from '@tchoply/api';
import { type ApiConfig, WorkerConfig, parseWorkerConfig } from '@tchoply/config';
import { OutboxDispatcherService } from './outbox/outbox-dispatcher.service';
import { BullMqEventPublisher } from './queues/bullmq-event.publisher';
import { DomainEventsProcessor } from './queues/domain-events.processor';
import {
  EVENT_PUBLISHER_TOKEN,
  WORKER_CONFIG_TOKEN
} from './queues/queue.constants';
import { WorkerSchedulerService } from './queues/worker-scheduler.service';

// Force la liaison des symboles partagés si nécessaire pour le bundler TypeScript
void [AI_TEXT_ADAPTER_TOKEN, AI_STT_ADAPTER_TOKEN, AI_MEDIA_ADAPTER_TOKEN];

/**
 * Pont de configuration global pour apps/worker : expose API_CONFIG_TOKEN à partir de WorkerConfig
 * afin de réutiliser les modules domaine d'@tchoply/api sans exiger SESSION_SECRET / CSRF_SECRET sur le worker.
 */
@Global()
@Module({
  providers: [
    {
      provide: WORKER_CONFIG_TOKEN,
      useFactory: (): WorkerConfig => parseWorkerConfig(process.env)
    },
    {
      provide: API_CONFIG_TOKEN,
      inject: [WORKER_CONFIG_TOKEN],
      useFactory: (workerCfg: WorkerConfig): ApiConfig => ({
        ...workerCfg,
        API_PORT: 4000,
        API_HOST: '127.0.0.1',
        CORS_ALLOWED_ORIGINS: 'http://127.0.0.1:3000',
        SESSION_SECRET: 'worker-no-http-session-placeholder-secret',
        CSRF_SECRET: 'worker-no-http-csrf-placeholder-secret-00',
        ENABLE_SWAGGER_DOCS: false,
        MAX_UPLOAD_SIZE_MB: 15
      })
    }
  ],
  exports: [WORKER_CONFIG_TOKEN, API_CONFIG_TOKEN]
})
class WorkerConfigBridgeModule {}

@Module({
  imports: [
    WorkerConfigBridgeModule,
    ObservabilityModule,
    PrismaModule,
    OutboxModule,
    IdempotencyModule,
    AuditModule,
    RealtimeModule,
    SettingsModule,
    MediaModule,
    WhatsAppModule,
    ConversationsModule,
    AiModule,
    AutomationsModule,
    CampaignsModule,
    ExtensionsModule
  ],
  providers: [
    {
      provide: EVENT_PUBLISHER_TOKEN,
      useClass: BullMqEventPublisher
    },
    OutboxDispatcherService,
    DomainEventsProcessor,
    WorkerSchedulerService
  ]
})
export class WorkerModule {}
