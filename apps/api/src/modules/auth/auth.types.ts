import type { RequestWithCorrelation } from '../../common/observability/correlation-id.middleware';

export const SESSION_COOKIE_NAME = 'tchoply_session';
export const CSRF_HEADER_NAME = 'x-csrf-token';

export interface AuthenticatedActor {
  userId: string;
  email: string;
  fullName: string;
  sessionId: string;
  roleCodes: string[];
  permissions: string[];
}

export interface RequestWithActor extends RequestWithCorrelation {
  actor?: AuthenticatedActor;
}
