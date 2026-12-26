import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AuditModule } from './common/audit/audit.module';
import { AppConfigModule } from './common/config/app-config.module';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { CorrelationIdMiddleware } from './common/observability/correlation-id.middleware';
import { ObservabilityModule } from './common/observability/observability.module';
import { OutboxModule } from './common/outbox/outbox.module';
import { PrismaModule } from './common/prisma/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { MediaModule } from './modules/media/media.module';

@Module({
  imports: [
    AppConfigModule,
    ObservabilityModule,
    PrismaModule,
    OutboxModule,
    IdempotencyModule,
    AuditModule,
    MediaModule,
    HealthModule
  ]
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
