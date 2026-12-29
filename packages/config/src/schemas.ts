import { z } from 'zod';

const nodeEnvSchema = z.enum(['development', 'test', 'production']).default('development');
const logLevelSchema = z.enum(['debug', 'info', 'warn', 'error']).default('info');

const booleanEnvSchema = z
  .union([z.boolean(), z.string()])
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    const normalized = val.trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'yes';
  });

const s3ConfigSchema = z.object({
  S3_DRIVER: z.enum(['s3', 'memory']).default('s3'),
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().min(1).default('auto'),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: booleanEnvSchema.default(true),
  S3_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(300).default(180)
});

const baseBackendSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  INSTANCE_ID: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-_]*$/, 'INSTANCE_ID doit être en minuscules alphanumériques'),
  LOG_LEVEL: logLevelSchema,
  DATABASE_URL: z.string().min(1, 'DATABASE_URL est obligatoire'),
  REDIS_URL: z.string().min(1, 'REDIS_URL est obligatoire'),
  OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(200).max(60000).default(2000),
  OUTBOX_BATCH_SIZE: z.coerce.number().int().min(1).max(200).default(25),
  OUTBOX_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5)
});

const apiSchema = baseBackendSchema
  .merge(s3ConfigSchema)
  .extend({
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    API_HOST: z.string().min(1).default('0.0.0.0'),
    CORS_ALLOWED_ORIGINS: z.string().min(1).default('http://localhost:3000'),
    SESSION_SECRET: z.string().min(32, 'SESSION_SECRET doit contenir au moins 32 caractères'),
    CSRF_SECRET: z.string().min(32, 'CSRF_SECRET doit contenir au moins 32 caractères'),
    ENABLE_SWAGGER_DOCS: booleanEnvSchema.default(false),
    MAX_UPLOAD_SIZE_MB: z.coerce.number().int().min(1).max(50).default(15),
    META_VERIFY_TOKEN: z.string().optional(),
    META_APP_SECRET: z.string().optional(),
    META_ACCESS_TOKEN: z.string().optional(),
    META_GRAPH_API_BASE_URL: z.string().url().default('https://graph.facebook.com'),
    AI_PROVIDER_API_KEY: z.string().optional(),
    AI_PROVIDER_BASE_URL: z.string().url().optional(),
    GEMINI_API_KEY: z.string().optional(),
    OPENAI_API_KEY: z.string().optional()
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && data.S3_DRIVER === 'memory') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['S3_DRIVER'],
        message: 'S3_DRIVER=memory est interdit en production'
      });
    }
    if (data.NODE_ENV === 'production' && data.ENABLE_SWAGGER_DOCS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ENABLE_SWAGGER_DOCS'],
        message: 'ENABLE_SWAGGER_DOCS doit rester désactivé en production'
      });
    }
  });

const workerSchema = baseBackendSchema.merge(s3ConfigSchema).extend({
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  WORKER_HEALTH_PORT: z.coerce.number().int().min(1).max(65535).default(4010),
  WORKER_SCHEDULER_INTERVAL_MS: z.coerce.number().int().min(5000).max(600000).default(30000),
  META_VERIFY_TOKEN: z.string().optional(),
  META_APP_SECRET: z.string().optional(),
  META_ACCESS_TOKEN: z.string().optional(),
  META_GRAPH_API_BASE_URL: z.string().url().default('https://graph.facebook.com'),
  AI_PROVIDER_API_KEY: z.string().optional(),
  AI_PROVIDER_BASE_URL: z.string().url().optional(),
  GEMINI_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional()
});

const webSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  NEXT_PUBLIC_API_BASE_URL: z
    .union([z.literal(''), z.string().url()])
    .default('http://localhost:4000'),
  NEXT_PUBLIC_APP_NAME: z.string().min(1).default('Tchoply')
});

export type ApiConfig = z.infer<typeof apiSchema>;
export type WorkerConfig = z.infer<typeof workerSchema>;
export type WebConfig = z.infer<typeof webSchema>;

function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('; ');
}

export function parseApiConfig(env: Record<string, string | undefined> = process.env): ApiConfig {
  const parsed = apiSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Configuration API invalide (fail-fast) — ${formatZodIssues(parsed.error)}`);
  }
  return parsed.data;
}

export function parseWorkerConfig(
  env: Record<string, string | undefined> = process.env
): WorkerConfig {
  const parsed = workerSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Configuration Worker invalide (fail-fast) — ${formatZodIssues(parsed.error)}`);
  }
  return parsed.data;
}

export function parseWebConfig(env: Record<string, string | undefined> = process.env): WebConfig {
  const parsed = webSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Configuration Web invalide (fail-fast) — ${formatZodIssues(parsed.error)}`);
  }
  return parsed.data;
}
