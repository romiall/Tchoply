import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { DeliveryRouteStatus } from '@prisma/client';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthenticatedActor, RequestWithActor } from '../auth/auth.types';
import { OptimizeRoutesDto } from './route-optimization.dto';
import { RouteOptimizationService } from './route-optimization.service';

@ApiTags('route-optimization')
@Controller('routes')
export class RouteOptimizationController {
  constructor(private readonly routeOpt: RouteOptimizationService) {}

  @Get()
  @RequirePermissions('deliveries:optimize:all', 'deliveries:manage:all')
  @ApiQuery({ name: 'status', required: false })
  @ApiOperation({ summary: 'Lister les tournées optimisées (Phase 2 — M11_ROUTE_OPTIMIZATION)' })
  listRoutes(@Query('status') status?: DeliveryRouteStatus) {
    return this.routeOpt.listRoutes(status);
  }

  @Post('optimize')
  @RequirePermissions('deliveries:optimize:all', 'deliveries:manage:all')
  @ApiOperation({
    summary: 'Calculer et enregistrer une ou plusieurs tournées optimisées (Haversine + Nearest-Neighbor + 2-opt)'
  })
  optimize(
    @Body() dto: OptimizeRoutesDto,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.routeOpt.optimizeAndCreateRoutes(dto, actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/dispatch')
  @RequirePermissions('deliveries:optimize:all', 'deliveries:manage:all')
  @ApiOperation({ summary: 'Expédier une tournée optimisée et affecter les missions au livreur' })
  dispatch(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.routeOpt.transitionRoute(id, 'dispatched', actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/complete')
  @RequirePermissions('deliveries:optimize:all', 'deliveries:manage:all')
  @ApiOperation({ summary: 'Clôturer une tournée expédiée' })
  complete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.routeOpt.transitionRoute(id, 'completed', actor, req.correlationId ?? 'unknown');
  }

  @Post(':id/cancel')
  @RequirePermissions('deliveries:optimize:all', 'deliveries:manage:all')
  @ApiOperation({ summary: 'Annuler une tournée non encore expédiée' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: RequestWithActor
  ) {
    return this.routeOpt.transitionRoute(id, 'cancelled', actor, req.correlationId ?? 'unknown');
  }
}
