import { ConflictException } from '@nestjs/common';
import type { DeliveryMissionStatus } from '@prisma/client';

/**
 * Machine à états canonique des 8 statuts de mission de livraison
 * (Workflows v0.3 §5.2 & Domain Model v0.4 §6.2).
 */
export const ALLOWED_MISSION_TRANSITIONS: Record<
  DeliveryMissionStatus,
  ReadonlyArray<DeliveryMissionStatus>
> = {
  planned: ['assigned', 'cancelled'],
  assigned: ['in_transit', 'rescheduled', 'cancelled'],
  in_transit: ['arrived', 'delivered', 'failed', 'rescheduled', 'cancelled'],
  arrived: ['delivered', 'failed', 'rescheduled', 'cancelled'],
  delivered: [],
  failed: ['assigned', 'rescheduled', 'cancelled'],
  rescheduled: ['assigned', 'cancelled'],
  cancelled: []
};

export function assertMissionTransitionAllowed(
  from: DeliveryMissionStatus,
  to: DeliveryMissionStatus
): void {
  const allowed = ALLOWED_MISSION_TRANSITIONS[from];
  if (!allowed.includes(to)) {
    throw new ConflictException({
      code: 'MISSION_INVALID_TRANSITION',
      message: `Transition de mission non autorisée : ${from} → ${to}.`
    });
  }
}
