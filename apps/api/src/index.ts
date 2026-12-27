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
export { AuthModule } from './modules/auth/auth.module';
export { AuthService } from './modules/auth/auth.service';
export { PERMISSION_CATALOG, STANDARD_ROLE_PRESETS } from './modules/auth/rbac-preset';
export { SessionService } from './modules/auth/session.service';
export type { AuthenticatedActor } from './modules/auth/auth.types';
export { CatalogModule } from './modules/catalog/catalog.module';
export { CatalogService } from './modules/catalog/catalog.service';
export { PricingService } from './modules/catalog/pricing.service';
export { CrmModule } from './modules/crm/crm.module';
export { CrmService } from './modules/crm/crm.service';
export { OrdersModule } from './modules/orders/orders.module';
export { OrdersService } from './modules/orders/orders.service';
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
export { NumberingService } from './modules/settings/numbering.service';
export { SettingsModule } from './modules/settings/settings.module';
export { SettingsService } from './modules/settings/settings.service';
export { InventoryService } from './modules/stocks/inventory.service';
export { StockLedgerService } from './modules/stocks/stock-ledger.service';
export { StocksModule } from './modules/stocks/stocks.module';
