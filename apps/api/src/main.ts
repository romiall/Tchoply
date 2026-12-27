import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { parseApiConfig } from '@tchoply/config';
import { buildOpenApiDocument, configureApp } from './app.bootstrap';
import { AppModule } from './app.module';
import { StructuredLoggerService } from './common/observability/structured-logger.service';

async function bootstrap(): Promise<void> {
  // Validation fail-fast avant d'instancier le conteneur NestJS.
  const config = parseApiConfig(process.env);

  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn'],
    rawBody: true
  });

  configureApp(app, config);

  if (config.ENABLE_SWAGGER_DOCS) {
    const document = buildOpenApiDocument(app);
    SwaggerModule.setup('api/v1/docs', app, document);
  }

  await app.listen(config.API_PORT, config.API_HOST);

  const logger = app.get(StructuredLoggerService);
  logger.info('Serveur API Tchoply démarré', {
    module: 'bootstrap',
    status: 'started',
    host: config.API_HOST,
    port: config.API_PORT,
    env: config.NODE_ENV
  });
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(
    `${JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      module: 'bootstrap',
      message
    })}\n`
  );
  process.exit(1);
});
