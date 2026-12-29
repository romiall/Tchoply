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
export { RealtimeModule } from './common/realtime/realtime.module';
export {
  RealtimeEventsService,
  type RealtimeDomainEvent,
  type SseMessageEvent
} from './common/realtime/realtime-events.service';
export { AiGatewayService } from './modules/ai/ai-gateway.service';
export { AiModule } from './modules/ai/ai.module';
export {
  AI_MEDIA_ADAPTER_TOKEN,
  AI_STT_ADAPTER_TOKEN,
  AI_TEXT_ADAPTER_TOKEN,
  type MediaAnalysisAdapter,
  type SpeechToTextAdapter,
  type TextProviderAdapter
} from './modules/ai/ai-provider.interfaces';
export { AiToolsService, V1_CORE_AI_TOOLS } from './modules/ai/ai-tools.service';
export { AuthModule } from './modules/auth/auth.module';
export { AuthService } from './modules/auth/auth.service';
export { PERMISSION_CATALOG, STANDARD_ROLE_PRESETS } from './modules/auth/rbac-preset';
export { SessionService } from './modules/auth/session.service';
export type { AuthenticatedActor } from './modules/auth/auth.types';
export { AutomationsModule } from './modules/automations/automations.module';
export { AutomationsService } from './modules/automations/automations.service';
export { CampaignsModule } from './modules/campaigns/campaigns.module';
export { CampaignsService } from './modules/campaigns/campaigns.service';
export { CatalogModule } from './modules/catalog/catalog.module';
export { CatalogService } from './modules/catalog/catalog.service';
export { PricingService } from './modules/catalog/pricing.service';
export { ConversationsModule } from './modules/conversations/conversations.module';
export { ConversationsService } from './modules/conversations/conversations.service';
export { CrmModule } from './modules/crm/crm.module';
export { CrmService } from './modules/crm/crm.service';
export { DeliveriesModule } from './modules/deliveries/deliveries.module';
export { DeliveriesService } from './modules/deliveries/deliveries.service';
export { FinancesModule } from './modules/finances/finances.module';
export { FinancesService } from './modules/finances/finances.service';
export { ImportsExportsModule } from './modules/imports-exports/imports-exports.module';
export { ImportsExportsService } from './modules/imports-exports/imports-exports.service';
export { OrdersModule } from './modules/orders/orders.module';
export { OrdersService } from './modules/orders/orders.service';
export { QuotesModule } from './modules/quotes/quotes.module';
export { QuotesService } from './modules/quotes/quotes.service';
export { ReportingModule } from './modules/reporting/reporting.module';
export { ReportingService } from './modules/reporting/reporting.service';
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
export { AccountingModule } from './modules/accounting/accounting.module';
export { AccountingService } from './modules/accounting/accounting.service';
export { ControlPlaneModule } from './modules/control-plane/control-plane.module';
export { ControlPlaneService } from './modules/control-plane/control-plane.service';
export { ExtensionsModule } from './modules/extensions/extensions.module';
export { ExtensionsService } from './modules/extensions/extensions.service';
export { PaymentGatewaysModule } from './modules/payment-gateways/payment-gateways.module';
export { PaymentGatewaysService } from './modules/payment-gateways/payment-gateways.service';
export { PredictiveAnalyticsModule } from './modules/predictive-analytics/predictive-analytics.module';
export { PredictiveAnalyticsService } from './modules/predictive-analytics/predictive-analytics.service';
export { RouteOptimizationModule } from './modules/route-optimization/route-optimization.module';
export { RouteOptimizationService } from './modules/route-optimization/route-optimization.service';
export {
  WHATSAPP_ADAPTER_TOKEN,
  type WhatsAppChannelAdapter
} from './modules/whatsapp/whatsapp-adapter.interface';
export { WhatsAppModule } from './modules/whatsapp/whatsapp.module';
export { WhatsAppService } from './modules/whatsapp/whatsapp.service';
