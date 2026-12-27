import { Controller, Get, Headers, Query, Sse } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Observable, concat, from, map } from 'rxjs';
import {
  RealtimeEventsService,
  type SseMessageEvent
} from '../../common/realtime/realtime-events.service';
import { CurrentActor } from '../auth/auth.decorators';
import type { AuthenticatedActor } from '../auth/auth.types';

/**
 * Flux temps réel SSE filtré RBAC + rattrapage REST idempotent (ADR-0010, US-08.03).
 */
@ApiTags('events')
@Controller('events')
export class EventsController {
  constructor(private readonly realtime: RealtimeEventsService) {}

  @Sse('stream')
  @ApiOperation({ summary: 'Flux temps réel Server-Sent Events filtré selon les permissions de la session' })
  streamEvents(
    @CurrentActor() actor: AuthenticatedActor,
    @Headers('last-event-id') lastEventId?: string
  ): Observable<SseMessageEvent> {
    const missed = lastEventId
      ? this.realtime.getCatchUpEvents(actor, lastEventId)
      : [];

    const catchUp$ = from(missed).pipe(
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

    return concat(catchUp$, this.realtime.subscribeForActor(actor));
  }

  @Get('catch-up')
  @ApiOperation({ summary: 'Rattrapage REST idempotent après coupure réseau SSE (ADR-0010)' })
  @ApiQuery({ name: 'afterEventId', required: false })
  catchUp(
    @CurrentActor() actor: AuthenticatedActor,
    @Query('afterEventId') afterEventId?: string
  ) {
    return {
      events: this.realtime.getCatchUpEvents(actor, afterEventId)
    };
  }
}
