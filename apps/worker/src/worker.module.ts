import { Module } from '@nestjs/common';
import {
  AuditModule,
  ObservabilityModule,
  OutboxModule,
  PrismaModule
} from '@tchoply/api';
import { WorkerConfig, parseWorkerConfig } from '@tchoply/config';
import { OutboxDispatcherService } from './outbox/outbox-dispatcher.service';
import { BullMqEventPublisher } from './queues/bullmq-event.publisher';
import { DomainEventsProcessor } from './queues/domain-events.processor';
import {
  EVENT_PUBLISHER_TOKEN,
  WORKER_CONFIG_TOKEN
} from './queues/queue.constants';

@Module({
  imports: [ObservabilityModule, PrismaModule, OutboxModule, AuditModule],
  providers: [
    {
      provide: WORKER_CONFIG_TOKEN,
      useFactory: (): WorkerConfig => parseWorkerConfig(process.env)
    },
    {
      provide: EVENT_PUBLISHER_TOKEN,
      useClass: BullMqEventPublisher
    },
    OutboxDispatcherService,
    DomainEventsProcessor
  ]
})
export class WorkerModule {}
