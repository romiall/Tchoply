import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AuditModule } from './common/audit/audit.module';
import { AppConfigModule } from './common/config/app-config.module';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { CorrelationIdMiddleware } from './common/observability/correlation-id.middleware';
import { ObservabilityModule } from './common/observability/observability.module';
import { OutboxModule } from './common/outbox/outbox.module';
import { PrismaModule } from './common/prisma/prisma.module';
import { RealtimeModule } from './common/realtime/realtime.module';
import { AccountingModule } from './modules/accounting/accounting.module';
import { AiModule } from './modules/ai/ai.module';
import { AuthModule } from './modules/auth/auth.module';
import { AutomationsModule } from './modules/automations/automations.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { ControlPlaneModule } from './modules/control-plane/control-plane.module';
import { ConversationsModule } from './modules/conversations/conversations.module';
import { CrmModule } from './modules/crm/crm.module';
import { DeliveriesModule } from './modules/deliveries/deliveries.module';
import { ExtensionsModule } from './modules/extensions/extensions.module';
import { FinancesModule } from './modules/finances/finances.module';
import { HealthModule } from './modules/health/health.module';
import { ImportsExportsModule } from './modules/imports-exports/imports-exports.module';
import { MediaModule } from './modules/media/media.module';
import { MulticurrencyModule } from './modules/multicurrency/multicurrency.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PaymentGatewaysModule } from './modules/payment-gateways/payment-gateways.module';
import { PredictiveAnalyticsModule } from './modules/predictive-analytics/predictive-analytics.module';
import { ProcurementModule } from './modules/procurement/procurement.module';
import { QuotesModule } from './modules/quotes/quotes.module';
import { ReportingModule } from './modules/reporting/reporting.module';
import { RouteOptimizationModule } from './modules/route-optimization/route-optimization.module';
import { SettingsModule } from './modules/settings/settings.module';
import { StocksModule } from './modules/stocks/stocks.module';
import { WhatsAppModule } from './modules/whatsapp/whatsapp.module';

@Module({
  imports: [
    AppConfigModule,
    ObservabilityModule,
    PrismaModule,
    OutboxModule,
    IdempotencyModule,
    AuditModule,
    RealtimeModule,
    AuthModule,
    SettingsModule,
    MediaModule,
    HealthModule,
    CatalogModule,
    StocksModule,
    CrmModule,
    OrdersModule,
    WhatsAppModule,
    ConversationsModule,
    AiModule,
    AutomationsModule,
    DeliveriesModule,
    FinancesModule,
    ReportingModule,
    ImportsExportsModule,
    CampaignsModule,
    QuotesModule,
    ProcurementModule,
    MulticurrencyModule,
    ControlPlaneModule,
    PaymentGatewaysModule,
    PredictiveAnalyticsModule,
    RouteOptimizationModule,
    AccountingModule,
    ExtensionsModule
  ]
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
