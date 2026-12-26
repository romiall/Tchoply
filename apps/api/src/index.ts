// Point d'entrée partagé du monolithe modulaire pour apps/worker (ADR-0002) :
// apps/worker importe exactement les mêmes modules métier et persistance sans duplication.
export { AuditModule } from './common/audit/audit.module';
export { AuditService, type RecordAuditInput } from './common/audit/audit.service';
export { API_CONFIG_TOKEN, AppConfigModule } from './common/config/app-config.module';
export { IdempotencyModule } from './common/idempotency/idempotency.module';
export {
  IdempotencyService,
  computeRequestHash,
  type IdempotentExecutionOptions,
  type IdempotentExecutionResult
} from './common/idempotency/idempotency.service';
export { ObservabilityModule } from './common/observability/observability.module';
export {
  StructuredLoggerService,
  type StructuredLogContext,
  type StructuredLogLevel
} from './common/observability/structured-logger.service';
export { OutboxModule } from './common/outbox/outbox.module';
export { OutboxService, type OutboxEnqueueInput } from './common/outbox/outbox.service';
export { PrismaModule } from './common/prisma/prisma.module';
export { PrismaService } from './common/prisma/prisma.service';
export {
  MEDIA_STORAGE_ADAPTER_TOKEN,
  type MediaStorageAdapter
} from './modules/media/media-storage.adapter';
export { MediaModule } from './modules/media/media.module';
export { MediaService } from './modules/media/media.service';
export {
  InMemoryMediaStorageAdapter,
  S3MediaStorageAdapter
} from './modules/media/s3-media-storage.adapter';
