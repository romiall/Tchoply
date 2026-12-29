import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import type { ApiConfig } from '@tchoply/config';
import { GlobalHttpExceptionFilter } from './common/observability/global-http-exception.filter';
import { StructuredLoggerService } from './common/observability/structured-logger.service';

export function configureApp(app: INestApplication, config: ApiConfig): void {
  app.setGlobalPrefix('api/v1', {
    exclude: [
      { path: 'health/live', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
      { path: 'metrics', method: RequestMethod.GET },
      { path: 'webhooks/(.*)', method: RequestMethod.ALL }
    ]
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true
    })
  );

  const logger = app.get(StructuredLoggerService);
  app.useGlobalFilters(new GlobalHttpExceptionFilter(logger));

  const origins = config.CORS_ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: origins,
    credentials: true
  });

  app.enableShutdownHooks();
}

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Tchoply API')
    .setDescription(
      'API métier modulaire de Tchoply déployée en instance dédiée (/api/v1). Contrats OpenAPI faisant autorité pour le back-office Web et la PWA terrain.'
    )
    .setVersion('1.2.0')
    .addCookieAuth('tchoply_session')
    .build();

  return SwaggerModule.createDocument(app, swaggerConfig);
}
