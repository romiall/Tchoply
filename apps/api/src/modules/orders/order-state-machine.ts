import { ConflictException } from '@nestjs/common';
import type { OrderStatus } from '@prisma/client';

/**
 * Machine à états canonique des 9 statuts de commande (Workflows v0.3 §4.1 & Domain Model §6.1).
 */
export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, ReadonlyArray<OrderStatus>> = {
  draft: ['awaiting_confirmation', 'confirmed', 'cancelled'],
  awaiting_confirmation: ['draft', 'confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['in_delivery', 'cancelled'],
  in_delivery: ['delivered', 'delivery_issue'],
  delivery_issue: ['ready', 'in_delivery', 'cancelled'],
  delivered: [],
  cancelled: []
};

export function assertOrderTransitionAllowed(from: OrderStatus, to: OrderStatus): void {
  const allowed = ALLOWED_ORDER_TRANSITIONS[from];
  if (!allowed.includes(to)) {
    throw new ConflictException({
      code: 'ORDER_INVALID_TRANSITION',
      message: `Transition de commande non autorisée : ${from} → ${to}.`
    });
  }
}
