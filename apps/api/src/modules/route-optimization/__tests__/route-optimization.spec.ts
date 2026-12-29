import { describe, expect, it } from 'vitest';
import {
  computeTourDistanceKm,
  haversineDistanceKm,
  improveTourWithTwoOpt,
  optimizeMultiCourierRoutes
} from '../route-optimizer.algo';

describe('RouteOptimizer Algorithm (M11_ROUTE_OPTIMIZATION)', () => {
  it('calcule correctement la distance géodésique Haversine (~111.195 km par degré de latitude)', () => {
    const dist = haversineDistanceKm(
      { latitude: 0, longitude: 0 },
      { latitude: 1, longitude: 0 }
    );
    expect(dist).toBeGreaterThan(111.0);
    expect(dist).toBeLessThan(111.4);
  });

  it('décroise strictement une tournée en zig-zag grâce à 2-opt', () => {
    const depot = { latitude: 0, longitude: 0 };
    // Ordre volontairement croisé en papillon (grand détour inutile)
    const crossedStops = [
      { missionId: 'm1', latitude: 0.0, longitude: 0.1, label: 'Est' },
      { missionId: 'm2', latitude: 0.1, longitude: 0.0, label: 'Nord' },
      { missionId: 'm3', latitude: 0.1, longitude: 0.1, label: 'Nord-Est' },
      { missionId: 'm4', latitude: 0.0, longitude: 0.05, label: 'Centre-Est' }
    ];

    const before = computeTourDistanceKm(depot, crossedStops, true);
    const improved = improveTourWithTwoOpt(depot, crossedStops, true);
    const after = computeTourDistanceKm(depot, improved, true);

    expect(after).toBeLessThan(before);
  });

  it('découpe automatiquement les arrêts par capacité multi-livreurs et garantit un gain ou une égalité de distance', () => {
    const depot = { latitude: 4.05, longitude: 9.7 };
    const stops = [
      { missionId: 'm1', latitude: 4.09, longitude: 9.76, label: 'Zone NE 1' },
      { missionId: 'm2', latitude: 4.02, longitude: 9.65, label: 'Zone SO 1' },
      { missionId: 'm3', latitude: 4.08, longitude: 9.74, label: 'Zone NE 2' },
      { missionId: 'm4', latitude: 4.01, longitude: 9.66, label: 'Zone SO 2' },
      { missionId: 'm5', latitude: 4.10, longitude: 9.75, label: 'Zone NE 3' },
      { missionId: 'm6', latitude: 4.03, longitude: 9.64, label: 'Zone SO 3' }
    ];

    const plan = optimizeMultiCourierRoutes({
      depot,
      stops,
      courierUserIds: ['courier-1', 'courier-2'],
      maxStopsPerRoute: 3,
      averageSpeedKmh: 30,
      serviceMinutesPerStop: 10
    });

    expect(plan.routes).toHaveLength(2);
    expect(plan.routes[0]!.courierUserId).toBe('courier-1');
    expect(plan.routes[1]!.courierUserId).toBe('courier-2');
    expect(plan.routes[0]!.stops.length + plan.routes[1]!.stops.length).toBe(6);
    expect(plan.totalAfterDistanceKm).toBeLessThanOrEqual(plan.totalBeforeDistanceKm);
    expect(plan.routes[0]!.stops[0]!.sequenceOrder).toBe(1);
    expect(plan.routes[0]!.estimatedDurationMin).toBeGreaterThan(20);
  });
});
