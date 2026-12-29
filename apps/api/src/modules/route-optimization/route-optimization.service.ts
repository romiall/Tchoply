import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import type { DeliveryRouteStatus } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthenticatedActor } from '../auth/auth.types';
import { NumberingService } from '../settings/numbering.service';
import type { OptimizeRoutesDto } from './route-optimization.dto';
import { optimizeMultiCourierRoutes } from './route-optimizer.algo';

/**
 * Module Phase 2 M11_ROUTE_OPTIMIZATION — Optimisation algorithmique des tournées
 * (Haversine + Nearest-Neighbor + 2-opt + découpage multi-livreurs — ADR-0013).
 */
@Injectable()
export class RouteOptimizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService
  ) {}

  private async assertModuleEnabled(): Promise<void> {
    const mod = await this.prisma.moduleActivation.findUnique({
      where: { moduleCode: 'M11_ROUTE_OPTIMIZATION' }
    });
    if (!mod?.enabled) {
      throw new ForbiddenException({
        code: 'MODULE_DISABLED',
        message: 'Le module Optimisation algorithmique des tournées (M11_ROUTE_OPTIMIZATION) n’est pas activé sur cette instance.'
      });
    }
  }

  async listRoutes(status?: DeliveryRouteStatus) {
    await this.assertModuleEnabled();
    const routes = await this.prisma.deliveryRoute.findMany({
      where: status ? { status } : undefined,
      include: {
        stops: { orderBy: { sequenceOrder: 'asc' } }
      },
      orderBy: { createdAt: 'desc' },
      take: 60
    });

    return routes.map((r) => ({
      ...r,
      depotLat: Number(r.depotLat),
      depotLng: Number(r.depotLng),
      totalDistanceKm: Number(r.totalDistanceKm),
      stops: r.stops.map((s) => ({
        ...s,
        latitude: Number(s.latitude),
        longitude: Number(s.longitude),
        distanceFromPrevKm: Number(s.distanceFromPrevKm)
      }))
    }));
  }

  async optimizeAndCreateRoutes(
    dto: OptimizeRoutesDto,
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();

    const uniqueMissionIds = Array.from(new Set(dto.stops.map((s) => s.missionId)));
    if (uniqueMissionIds.length !== dto.stops.length) {
      throw new BadRequestException({
        code: 'DUPLICATE_MISSION_IN_ROUTE',
        message: 'Chaque mission ne peut apparaître qu’une seule fois dans la demande d’optimisation.'
      });
    }

    const missions = await this.prisma.deliveryMission.findMany({
      where: { id: { in: uniqueMissionIds } },
      select: { id: true, status: true }
    });
    if (missions.length !== uniqueMissionIds.length) {
      throw new NotFoundException({
        code: 'DELIVERY_MISSION_NOT_FOUND',
        message: 'Une ou plusieurs missions référencées sont introuvables.'
      });
    }

    const optimization = optimizeMultiCourierRoutes({
      depot: { latitude: dto.depotLat, longitude: dto.depotLng },
      stops: dto.stops.map((s) => ({
        missionId: s.missionId,
        latitude: s.latitude,
        longitude: s.longitude,
        label: s.label.trim()
      })),
      courierUserIds: dto.courierUserIds,
      maxStopsPerRoute: dto.maxStopsPerRoute,
      averageSpeedKmh: dto.averageSpeedKmh,
      serviceMinutesPerStop: dto.serviceMinutesPerStop,
      returnToDepot: dto.returnToDepot
    });

    const savedRoutes = await this.prisma.$transaction(async (tx) => {
      const createdList = [];
      for (const plan of optimization.routes) {
        const routeNumber = await this.numbering.allocateNextNumber('delivery_route', tx);
        const route = await tx.deliveryRoute.create({
          data: {
            routeNumber,
            courierUserId: plan.courierUserId,
            plannedDate: new Date(dto.plannedDate),
            status: 'optimized',
            depotLat: dto.depotLat,
            depotLng: dto.depotLng,
            totalDistanceKm: plan.totalDistanceKm,
            estimatedDurationMin: plan.estimatedDurationMin,
            createdById: actor.userId,
            stops: {
              create: plan.stops.map((st) => ({
                missionId: st.missionId,
                sequenceOrder: st.sequenceOrder,
                latitude: st.latitude,
                longitude: st.longitude,
                label: st.label,
                distanceFromPrevKm: st.distanceFromPrevKm,
                etaMinutesFromStart: st.etaMinutesFromStart
              }))
            }
          },
          include: { stops: { orderBy: { sequenceOrder: 'asc' } } }
        });

        await this.outbox.enqueue(
          {
            eventType: 'delivery_route.optimized',
            aggregateType: 'delivery_route',
            aggregateId: route.id,
            payload: {
              routeNumber: route.routeNumber,
              stopsCount: route.stops.length,
              totalDistanceKm: plan.totalDistanceKm,
              distanceSavedKm: plan.distanceSavedKm
            },
            correlationId
          },
          tx
        );

        createdList.push({
          ...route,
          depotLat: Number(route.depotLat),
          depotLng: Number(route.depotLng),
          totalDistanceKm: Number(route.totalDistanceKm),
          beforeDistanceKm: plan.beforeDistanceKm,
          distanceSavedKm: plan.distanceSavedKm,
          distanceSavedPct: plan.distanceSavedPct,
          stops: route.stops.map((s) => ({
            ...s,
            latitude: Number(s.latitude),
            longitude: Number(s.longitude),
            distanceFromPrevKm: Number(s.distanceFromPrevKm)
          }))
        });
      }
      return createdList;
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: 'route_optimization.routes_created',
      entityType: 'delivery_route',
      entityId: savedRoutes[0]?.id ?? 'routes_batch',
      afterState: {
        routesCount: savedRoutes.length,
        totalBeforeDistanceKm: optimization.totalBeforeDistanceKm,
        totalAfterDistanceKm: optimization.totalAfterDistanceKm,
        totalSavedPct: optimization.totalSavedPct
      },
      correlationId
    });

    return {
      summary: {
        routesCount: savedRoutes.length,
        totalBeforeDistanceKm: optimization.totalBeforeDistanceKm,
        totalAfterDistanceKm: optimization.totalAfterDistanceKm,
        totalSavedKm: optimization.totalSavedKm,
        totalSavedPct: optimization.totalSavedPct
      },
      routes: savedRoutes
    };
  }

  async transitionRoute(
    id: string,
    targetStatus: 'dispatched' | 'completed' | 'cancelled',
    actor: AuthenticatedActor,
    correlationId: string
  ) {
    await this.assertModuleEnabled();
    const route = await this.prisma.deliveryRoute.findUnique({
      where: { id },
      include: { stops: true }
    });
    if (!route) {
      throw new NotFoundException({ code: 'DELIVERY_ROUTE_NOT_FOUND', message: 'Tournée introuvable.' });
    }

    const allowed: Record<DeliveryRouteStatus, DeliveryRouteStatus[]> = {
      draft: ['optimized', 'cancelled'],
      optimized: ['dispatched', 'cancelled'],
      dispatched: ['completed'],
      completed: [],
      cancelled: []
    };
    if (!allowed[route.status].includes(targetStatus)) {
      throw new ConflictException({
        code: 'ROUTE_TRANSITION_INVALID',
        message: `Transition de tournée invalide : ${route.status} -> ${targetStatus}.`
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.deliveryRoute.update({
        where: { id },
        data: { status: targetStatus },
        include: { stops: { orderBy: { sequenceOrder: 'asc' } } }
      });

      // Lors du dispatch, affecter le livreur de la tournée aux missions encore non assignées
      if (targetStatus === 'dispatched' && route.courierUserId && route.stops.length > 0) {
        await tx.deliveryMission.updateMany({
          where: {
            id: { in: route.stops.map((s) => s.missionId) },
            status: { in: ['planned', 'assigned'] }
          },
          data: {
            courierUserId: route.courierUserId,
            status: 'assigned'
          }
        });
      }

      return next;
    });

    await this.audit.record({
      actorType: 'user',
      actorId: actor.userId,
      action: `route_optimization.route_${targetStatus}`,
      entityType: 'delivery_route',
      entityId: id,
      beforeState: { status: route.status },
      afterState: { status: targetStatus },
      correlationId
    });

    return {
      ...updated,
      depotLat: Number(updated.depotLat),
      depotLng: Number(updated.depotLng),
      totalDistanceKm: Number(updated.totalDistanceKm)
    };
  }
}
