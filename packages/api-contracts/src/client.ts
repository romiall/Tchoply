import type { components } from './generated/schema';

export interface StableApiErrorPayload {
  code: string;
  message: string;
  correlationId: string;
  timestamp: string;
  details?: Record<string, unknown>;
}

export class TchoplyApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly correlationId: string;
  public readonly details?: Record<string, unknown>;

  constructor(status: number, payload: StableApiErrorPayload) {
    super(payload.message);
    this.name = 'TchoplyApiError';
    this.status = status;
    this.code = payload.code;
    this.correlationId = payload.correlationId;
    this.details = payload.details;
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  csrfToken?: string;
  fetchImpl?: typeof fetch;
}

export type ApiSchemas = components['schemas'];

export function createTchoplyApiClient(options: ApiClientOptions) {
  const baseUrl = options.baseUrl.replace(/\/$/, '');
  const fetchFn = options.fetchImpl ?? fetch;

  async function request<TResponse>(
    path: string,
    init: RequestInit & { idempotencyKey?: string } = {}
  ): Promise<TResponse> {
    const headers = new Headers(init.headers);
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }
    if (options.csrfToken && init.method && !['GET', 'HEAD', 'OPTIONS'].includes(init.method)) {
      headers.set('X-CSRF-Token', options.csrfToken);
    }
    if (init.idempotencyKey) {
      headers.set('Idempotency-Key', init.idempotencyKey);
    }

    const response = await fetchFn(`${baseUrl}${path}`, {
      ...init,
      headers,
      credentials: 'include'
    });

    const contentType = response.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');
    const body = isJson ? await response.json() : await response.text();

    if (!response.ok) {
      const fallback: StableApiErrorPayload = {
        code: `HTTP_${response.status}`,
        message: typeof body === 'string' && body.length > 0 ? body : response.statusText,
        correlationId: response.headers.get('x-correlation-id') ?? 'unknown',
        timestamp: new Date().toISOString()
      };
      const payload =
        isJson && body && typeof body === 'object' && 'code' in body
          ? (body as StableApiErrorPayload)
          : fallback;
      throw new TchoplyApiError(response.status, payload);
    }

    return body as TResponse;
  }

  return {
    getHealthLive: () => request<{ status: string; timestamp: string }>('/health/live'),
    getHealthReady: () =>
      request<{
        status: string;
        timestamp: string;
        checks: Record<string, { status: string; latencyMs?: number; error?: string }>;
      }>('/health/ready'),
    request
  };
}
