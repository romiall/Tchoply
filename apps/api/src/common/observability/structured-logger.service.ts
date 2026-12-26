import { Inject, Injectable, Optional } from '@nestjs/common';
import { ApiConfig, redactSecrets } from '@tchoply/config';
import { API_CONFIG_TOKEN } from '../config/app-config.module';

export type StructuredLogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_PRIORITY: Record<StructuredLogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

export interface StructuredLogContext {
  module: string;
  correlationId?: string;
  status?: string;
  [key: string]: unknown;
}

/**
 * Journalisation JSON structurée UTC avec expurgation systématique des secrets
 * et cloisonnement par INSTANCE_ID (NFR-OBS-001, NFR-OBS-004, NFR-SEC-003).
 */
@Injectable()
export class StructuredLoggerService {
  private readonly minPriority: number;
  private readonly instanceId: string;

  constructor(@Optional() @Inject(API_CONFIG_TOKEN) config?: Pick<ApiConfig, 'LOG_LEVEL' | 'INSTANCE_ID'>) {
    this.minPriority = LEVEL_PRIORITY[config?.LOG_LEVEL ?? 'info'];
    this.instanceId = config?.INSTANCE_ID ?? process.env.INSTANCE_ID ?? 'tchoply-local';
  }

  public debug(message: string, context: StructuredLogContext): void {
    this.emit('debug', message, context);
  }

  public info(message: string, context: StructuredLogContext): void {
    this.emit('info', message, context);
  }

  public warn(message: string, context: StructuredLogContext): void {
    this.emit('warn', message, context);
  }

  public error(message: string, context: StructuredLogContext): void {
    this.emit('error', message, context);
  }

  private emit(level: StructuredLogLevel, message: string, context: StructuredLogContext): void {
    if (LEVEL_PRIORITY[level] < this.minPriority) {
      return;
    }

    const sanitizedContext = redactSecrets(context);
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      instanceId: this.instanceId,
      module: sanitizedContext.module,
      correlationId: sanitizedContext.correlationId ?? null,
      status: sanitizedContext.status ?? null,
      message: redactSecrets(message),
      meta: sanitizedContext
    };

    const line = JSON.stringify(entry);
    if (level === 'error') {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  }
}
