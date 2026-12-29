import { Controller, Get, Header, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, Public, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import { OpsObservabilityService } from './ops-observability.service';

/**
 * Endpoint Prometheus interne (bloqué en externe par Caddyfile — Doc 08 §7.2).
 */
@ApiTags('health')
@Public()
@Controller('metrics')
export class MetricsController {
  constructor(private readonly ops: OpsObservabilityService) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  @ApiOperation({ summary: 'Métriques opérationnelles Prometheus (réseau interne uniquement)' })
  getPrometheusMetrics(): Promise<string> {
    return this.ops.renderPrometheusMetrics();
  }
}

/**
 * Console d'exploitation Outbox, DLQ et relance des notifications échouées (Doc 08 §7.2 / UX #10).
 */
@ApiTags('admin')
@Controller('admin/ops')
export class OpsAdminController {
  constructor(private readonly ops: OpsObservabilityService) {}

  @Get('overview')
  @RequirePermissions('admin:view:all', 'admin:manage:all')
  @ApiOperation({ summary: 'Consulter les compteurs Outbox/DLQ et les messages sortants en échec' })
  getOverview() {
    return this.ops.getOpsOverview();
  }

  @Post('outbox/:id/retry')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Remettre en file un événement outbox en échec (DLQ)' })
  retryOutbox(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.ops.retryOutboxEvent(id, actor, req.correlationId ?? 'unknown');
  }

  @Post('messages/:id/retry')
  @RequirePermissions('admin:manage:all')
  @ApiOperation({ summary: 'Relancer un message sortant en échec depuis la console d’exploitation' })
  retryMessage(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.ops.retryFailedMessage(id, actor, req.correlationId ?? 'unknown');
  }
}
