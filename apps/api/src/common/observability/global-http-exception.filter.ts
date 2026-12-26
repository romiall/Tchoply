import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus
} from '@nestjs/common';
import type { Response } from 'express';
import { redactSecrets } from '@tchoply/config';
import type { RequestWithCorrelation } from './correlation-id.middleware';
import type { ErrorResponseDto } from './error-response.dto';
import { StructuredLoggerService } from './structured-logger.service';

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: StructuredLoggerService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<RequestWithCorrelation>();
    const response = ctx.getResponse<Response>();
    const correlationId = request.correlationId ?? 'unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'Une erreur interne est survenue.';
    let details: Record<string, unknown> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();

      if (typeof body === 'string') {
        message = body;
        code = this.statusToCode(status);
      } else if (body && typeof body === 'object') {
        const record = body as Record<string, unknown>;
        code = typeof record.code === 'string' ? record.code : this.statusToCode(status);
        if (Array.isArray(record.message)) {
          message = 'Les paramètres transmis sont invalides.';
          details = { validationErrors: record.message };
          code = 'VALIDATION_ERROR';
        } else if (typeof record.message === 'string') {
          message = record.message;
        }
        if (record.details && typeof record.details === 'object') {
          details = record.details as Record<string, unknown>;
        }
      }
    } else if (exception instanceof Error) {
      this.logger.error('Exception non gérée interceptée', {
        module: 'http-filter',
        correlationId,
        status: 'error',
        path: request.originalUrl,
        method: request.method,
        errorName: exception.name,
        errorMessage: redactSecrets(exception.message)
      });
    }

    const payload: ErrorResponseDto = {
      code,
      message,
      correlationId,
      timestamp: new Date().toISOString(),
      ...(details ? { details } : {})
    };

    response.status(status).json(payload);
  }

  private statusToCode(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'BAD_REQUEST';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'CONFLICT';
      case HttpStatus.PAYLOAD_TOO_LARGE:
        return 'PAYLOAD_TOO_LARGE';
      case HttpStatus.UNPROCESSABLE_ENTITY:
        return 'UNPROCESSABLE_ENTITY';
      case HttpStatus.TOO_MANY_REQUESTS:
        return 'RATE_LIMIT_EXCEEDED';
      default:
        return `HTTP_${status}`;
    }
  }
}
