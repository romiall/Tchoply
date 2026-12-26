import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { parseApiConfig } from '@tchoply/config';
import { buildOpenApiDocument, configureApp } from './app.bootstrap';
import { AppModule } from './app.module';

/**
 * Exporte la spécification OpenAPI directement depuis les contrôleurs NestJS
 * vers packages/api-contracts/openapi.json sans nécessiter PostgreSQL ni Redis.
 */
async function generateOpenApi(): Promise<void> {
  process.env.TCHOP_SKIP_DB_CONNECT = 'true';
  process.env.NODE_ENV = 'test';
  process.env.INSTANCE_ID = process.env.INSTANCE_ID ?? 'tchoply-openapi-gen';
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ?? 'postgresql://placeholder:placeholder@localhost:5432/tchoply';
  process.env.REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379/0';
  process.env.S3_DRIVER = 'memory';
  process.env.S3_BUCKET = 'openapi-placeholder';
  process.env.S3_ACCESS_KEY_ID = 'placeholder';
  process.env.S3_SECRET_ACCESS_KEY = 'placeholder';
  process.env.SESSION_SECRET = '0'.repeat(32);
  process.env.CSRF_SECRET = '1'.repeat(32);

  const config = parseApiConfig(process.env);
  const app = await NestFactory.create(AppModule, { logger: false });
  configureApp(app, config);

  const document = buildOpenApiDocument(app);
  const outputPath = resolve(__dirname, '../../../packages/api-contracts/openapi.json');
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');

  await app.close();
}

generateOpenApi().catch((error: unknown) => {
  console.error('Échec génération OpenAPI :', error);
  process.exit(1);
});
