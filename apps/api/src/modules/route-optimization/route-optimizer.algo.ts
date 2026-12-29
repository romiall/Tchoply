export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface RouteStopInput extends GeoPoint {
  missionId: string;
  label: string;
}

export interface OptimizedStopOutput extends RouteStopInput {
  sequenceOrder: number;
  distanceFromPrevKm: number;
  etaMinutesFromStart: number;
}

export interface OptimizedRoutePlan {
  courierUserId: string | null;
  stops: OptimizedStopOutput[];
  beforeDistanceKm: number;
  totalDistanceKm: number;
  distanceSavedKm: number;
  distanceSavedPct: number;
  estimatedDurationMin: number;
}

const EARTH_RADIUS_KM = 6371.0088;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Distance géodésique exacte entre deux points GPS (formule de Haversine, en km).
 */
export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const clamped = Math.min(1, Math.max(0, h));
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(clamped));
}

/**
 * Distance totale d'une séquence d'arrêts au départ du dépôt (avec retour optionnel au dépôt).
 */
export function computeTourDistanceKm(
  depot: GeoPoint,
  stops: RouteStopInput[],
  returnToDepot = true
): number {
  if (stops.length === 0) return 0;
  let total = haversineDistanceKm(depot, stops[0]!);
  for (let i = 1; i < stops.length; i += 1) {
    total += haversineDistanceKm(stops[i - 1]!, stops[i]!);
  }
  if (returnToDepot) {
    total += haversineDistanceKm(stops[stops.length - 1]!, depot);
  }
  return Number(total.toFixed(3));
}

/**
 * Construction gloutonne initiale par plus proche voisin (Nearest Neighbor) depuis le dépôt.
 */
export function buildNearestNeighborTour(
  depot: GeoPoint,
  stops: RouteStopInput[]
): RouteStopInput[] {
  const remaining = [...stops];
  const ordered: RouteStopInput[] = [];
  let current: GeoPoint = depot;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = haversineDistanceKm(current, remaining[0]!);
    for (let i = 1; i < remaining.length; i += 1) {
      const dist = haversineDistanceKm(current, remaining[i]!);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    const [picked] = remaining.splice(bestIdx, 1);
    ordered.push(picked!);
    current = picked!;
  }

  return ordered;
}

/**
 * Recherche locale 2-opt itérative : inverse tout sous-segment `[i..k]` qui réduit
 * strictement la distance totale, jusqu'à convergence sur un optimum local 2-opt.
 */
export function improveTourWithTwoOpt(
  depot: GeoPoint,
  initialStops: RouteStopInput[],
  returnToDepot = true,
  maxIterations = 400
): RouteStopInput[] {
  if (initialStops.length <= 2) {
    return [...initialStops];
  }

  let best = [...initialStops];
  let bestDist = computeTourDistanceKm(depot, best, returnToDepot);
  let improved = true;
  let iterations = 0;

  while (improved && iterations < maxIterations) {
    improved = false;
    iterations += 1;

    for (let i = 0; i < best.length - 1; i += 1) {
      for (let k = i + 1; k < best.length; k += 1) {
        const candidate = [
          ...best.slice(0, i),
          ...best.slice(i, k + 1).reverse(),
          ...best.slice(k + 1)
        ];
        const candidateDist = computeTourDistanceKm(depot, candidate, returnToDepot);
        if (candidateDist + 1e-6 < bestDist) {
          best = candidate;
          bestDist = candidateDist;
          improved = true;
        }
      }
    }
  }

  return best;
}

/**
 * Partitionne des arrêts en grappes géographiques cohérentes (balayage angulaire autour du dépôt)
 * puis applique Nearest-Neighbor + 2-opt sur chaque tournée livreur.
 */
export function optimizeMultiCourierRoutes(params: {
  depot: GeoPoint;
  stops: RouteStopInput[];
  courierUserIds?: string[];
  maxStopsPerRoute?: number;
  averageSpeedKmh?: number;
  serviceMinutesPerStop?: number;
  returnToDepot?: boolean;
}): {
  routes: OptimizedRoutePlan[];
  totalBeforeDistanceKm: number;
  totalAfterDistanceKm: number;
  totalSavedKm: number;
  totalSavedPct: number;
} {
  const { depot, stops } = params;
  if (stops.length === 0) {
    return {
      routes: [],
      totalBeforeDistanceKm: 0,
      totalAfterDistanceKm: 0,
      totalSavedKm: 0,
      totalSavedPct: 0
    };
  }

  const returnToDepot = params.returnToDepot ?? true;
  const averageSpeedKmh = Math.max(5, params.averageSpeedKmh ?? 25);
  const serviceMinutesPerStop = Math.max(1, params.serviceMinutesPerStop ?? 8);
  const couriers = (params.courierUserIds ?? []).filter(Boolean);
  const maxStops = Math.max(1, params.maxStopsPerRoute ?? stops.length);

  const minRoutesByCapacity = Math.ceil(stops.length / maxStops);
  const routeCount = Math.min(
    stops.length,
    Math.max(minRoutesByCapacity, couriers.length > 0 ? couriers.length : 1)
  );

  // Clustering par balayage angulaire (sweep algorithm) si plusieurs tournées sont nécessaires
  let clusters: RouteStopInput[][];
  if (routeCount === 1) {
    clusters = [[...stops]];
  } else {
    const sortedByAngle = [...stops].sort((a, b) => {
      const angA = Math.atan2(a.latitude - depot.latitude, a.longitude - depot.longitude);
      const angB = Math.atan2(b.latitude - depot.latitude, b.longitude - depot.longitude);
      return angA - angB;
    });
    clusters = [];
    const baseSize = Math.floor(sortedByAngle.length / routeCount);
    let remainder = sortedByAngle.length % routeCount;
    let cursor = 0;
    for (let r = 0; r < routeCount; r += 1) {
      const size = Math.min(maxStops, baseSize + (remainder > 0 ? 1 : 0));
      if (remainder > 0) remainder -= 1;
      clusters.push(sortedByAngle.slice(cursor, cursor + size));
      cursor += size;
    }
    if (cursor < sortedByAngle.length) {
      clusters.push(sortedByAngle.slice(cursor));
    }
  }

  const routes: OptimizedRoutePlan[] = clusters
    .filter((cluster) => cluster.length > 0)
    .map((cluster, idx) => {
      const beforeDistanceKm = computeTourDistanceKm(depot, cluster, returnToDepot);
      const nnTour = buildNearestNeighborTour(depot, cluster);
      const twoOptTour = improveTourWithTwoOpt(depot, nnTour, returnToDepot);

      // Garantir mathématiquement qu'on ne dégrade jamais la distance par rapport à l'ordre initial
      const nnDist = computeTourDistanceKm(depot, twoOptTour, returnToDepot);
      const directTwoOpt = improveTourWithTwoOpt(depot, cluster, returnToDepot);
      const directDist = computeTourDistanceKm(depot, directTwoOpt, returnToDepot);
      const chosen = directDist < nnDist ? directTwoOpt : twoOptTour;

      let prev: GeoPoint = depot;
      let cumulativeMinutes = 0;
      const sequencedStops: OptimizedStopOutput[] = chosen.map((stop, sIdx) => {
        const legKm = Number(haversineDistanceKm(prev, stop).toFixed(3));
        const travelMin = (legKm / averageSpeedKmh) * 60;
        cumulativeMinutes += travelMin + serviceMinutesPerStop;
        prev = stop;
        return {
          ...stop,
          sequenceOrder: sIdx + 1,
          distanceFromPrevKm: legKm,
          etaMinutesFromStart: Math.round(cumulativeMinutes)
        };
      });

      const totalDistanceKm = computeTourDistanceKm(depot, chosen, returnToDepot);
      const returnLegMin = returnToDepot
        ? (haversineDistanceKm(prev, depot) / averageSpeedKmh) * 60
        : 0;
      const estimatedDurationMin = Math.round(cumulativeMinutes + returnLegMin);
      const distanceSavedKm = Number(Math.max(0, beforeDistanceKm - totalDistanceKm).toFixed(3));
      const distanceSavedPct =
        beforeDistanceKm > 0
          ? Number(((distanceSavedKm / beforeDistanceKm) * 100).toFixed(1))
          : 0;

      return {
        courierUserId: couriers[idx] ?? null,
        stops: sequencedStops,
        beforeDistanceKm,
        totalDistanceKm,
        distanceSavedKm,
        distanceSavedPct,
        estimatedDurationMin
      };
    });

  const totalBeforeDistanceKm = Number(
    routes.reduce((sum, r) => sum + r.beforeDistanceKm, 0).toFixed(3)
  );
  const totalAfterDistanceKm = Number(
    routes.reduce((sum, r) => sum + r.totalDistanceKm, 0).toFixed(3)
  );
  const totalSavedKm = Number(Math.max(0, totalBeforeDistanceKm - totalAfterDistanceKm).toFixed(3));
  const totalSavedPct =
    totalBeforeDistanceKm > 0
      ? Number(((totalSavedKm / totalBeforeDistanceKm) * 100).toFixed(1))
      : 0;

  return {
    routes,
    totalBeforeDistanceKm,
    totalAfterDistanceKm,
    totalSavedKm,
    totalSavedPct
  };
}
