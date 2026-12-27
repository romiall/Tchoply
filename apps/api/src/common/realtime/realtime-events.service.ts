import { Injectable } from '@nestjs/common';
import { Observable, Subject, filter, map } from 'rxjs';
import type { AuthenticatedActor } from '../../modules/auth/auth.types';

export interface RealtimeDomainEvent {
  eventId: string;
  sequence: number;
  type: string;
  occurredAt: string;
  /** Permissions requises pour recevoir cet événement (AU MOINS UNE). */
  requiredPermissions: string[];
  /** Si présent, les acteurs sans permission globale `*:view:all` ne voient que leur propre userId. */
  assignedUserId?: string | null;
  globalViewPermission?: string;
  payload: Record<string, unknown>;
}

export interface SseMessageEvent {
  id: string;
  type: string;
  data: Record<string, unknown>;
}

/**
 * Bus temps réel SSE filtré RBAC avec tampon de rattrapage (ADR-0010, US-08.03).
 * Aucun événement hors périmètre autorisé n'est jamais transmis à un utilisateur connecté.
 */
@Injectable()
export class RealtimeEventsService {
  private readonly stream$ = new Subject<RealtimeDomainEvent>();
  private readonly buffer: RealtimeDomainEvent[] = [];
  private readonly maxBufferSize = 500;
  private sequenceCounter = 0;

  publish(input: Omit<RealtimeDomainEvent, 'eventId' | 'sequence' | 'occurredAt'>): RealtimeDomainEvent {
    this.sequenceCounter += 1;
    const event: RealtimeDomainEvent = {
      ...input,
      sequence: this.sequenceCounter,
      eventId: String(this.sequenceCounter),
      occurredAt: new Date().toISOString()
    };

    this.buffer.push(event);
    if (this.buffer.length > this.maxBufferSize) {
      this.buffer.shift();
    }

    this.stream$.next(event);
    return event;
  }

  canActorReceive(actor: AuthenticatedActor, event: RealtimeDomainEvent): boolean {
    const perms = new Set(actor.permissions);
    const hasRequired = event.requiredPermissions.some((p) => perms.has(p));
    if (!hasRequired) {
      return false;
    }

    if (
      event.assignedUserId &&
      event.globalViewPermission &&
      !perms.has(event.globalViewPermission)
    ) {
      return event.assignedUserId === actor.userId;
    }

    return true;
  }

  subscribeForActor(actor: AuthenticatedActor): Observable<SseMessageEvent> {
    return this.stream$.asObservable().pipe(
      filter((evt) => this.canActorReceive(actor, evt)),
      map((evt) => ({
        id: evt.eventId,
        type: evt.type,
        data: {
          eventId: evt.eventId,
          type: evt.type,
          occurredAt: evt.occurredAt,
          payload: evt.payload
        }
      }))
    );
  }

  getCatchUpEvents(actor: AuthenticatedActor, afterEventId?: string): RealtimeDomainEvent[] {
    const afterSeq = afterEventId ? Number(afterEventId) : 0;
    const threshold = Number.isFinite(afterSeq) ? afterSeq : 0;
    return this.buffer.filter(
      (evt) => evt.sequence > threshold && this.canActorReceive(actor, evt)
    );
  }
}
