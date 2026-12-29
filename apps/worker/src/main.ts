import 'reflect-metadata';
import { createServer } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { StructuredLoggerService } from '@tchoply/api';
import { parseWorkerConfig } from '@tchoply/config';
import { WorkerModule } from './worker.module';

async function bootstrap(): Promise<void> {
  const config = parseWorkerConfig(process.env);
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    logger: ['error', 'warn']
  });
  app.enableShutdownHooks();

  const logger = app.get(StructuredLoggerService);

  const healthServer = createServer((req, res) => {
    if (req.url === '/health/live') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          service: 'tchoply-worker',
          version: '1.2.0',
          timestamp: new Date().toISOString()
        })
      );
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: 'NOT_FOUND' }));
  });

  healthServer.listen(config.WORKER_HEALTH_PORT, '0.0.0.0');

  const shutdown = async () => {
    healthServer.close();
    await app.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());

  logger.info('Worker Tchoply démarré', {
    module: 'worker-bootstrap',
    status: 'started',
    concurrency: config.WORKER_CONCURRENCY,
    healthPort: config.WORKER_HEALTH_PORT
  });
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(
    `${JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      module: 'worker-bootstrap',
      message
    })}\n`
  );
  process.exit(1);
});
