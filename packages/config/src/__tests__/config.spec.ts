import { describe, expect, it } from 'vitest';
import {
  REDACTED_MARKER,
  parseApiConfig,
  parseWebConfig,
  parseWorkerConfig,
  redactSecrets
} from '../index';

const VALID_BASE_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  INSTANCE_ID: 'tchoply-staging-01',
  LOG_LEVEL: 'info',
  DATABASE_URL: 'postgresql://tchoply:supersecret@localhost:5432/tchoply',
  REDIS_URL: 'redis://:redissecret@localhost:6379/0',
  S3_DRIVER: 'memory',
  S3_BUCKET: 'tchoply-private-media',
  S3_ACCESS_KEY_ID: 'test-access-key',
  S3_SECRET_ACCESS_KEY: 'test-secret-key',
  SESSION_SECRET: 'a'.repeat(32),
  CSRF_SECRET: 'b'.repeat(32)
};

describe('@tchoply/config — validation fail-fast', () => {
  it('valide une configuration API complète', () => {
    const cfg = parseApiConfig(VALID_BASE_ENV);
    expect(cfg.INSTANCE_ID).toBe('tchoply-staging-01');
    expect(cfg.API_PORT).toBe(4000);
    expect(cfg.S3_SIGNED_URL_TTL_SECONDS).toBe(180);
  });

  it('échoue immédiatement si un secret obligatoire est absent ou trop court', () => {
    expect(() =>
      parseApiConfig({
        ...VALID_BASE_ENV,
        SESSION_SECRET: 'trop-court'
      })
    ).toThrow(/SESSION_SECRET/);
  });

  it('interdit S3_DRIVER=memory et Swagger en production', () => {
    expect(() =>
      parseApiConfig({
        ...VALID_BASE_ENV,
        NODE_ENV: 'production',
        S3_DRIVER: 'memory',
        ENABLE_SWAGGER_DOCS: 'true'
      })
    ).toThrow(/S3_DRIVER=memory est interdit en production/);
  });

  it('valide la configuration Worker et Web (y compris même origine vide pour image OCI multi-instances)', () => {
    const worker = parseWorkerConfig(VALID_BASE_ENV);
    expect(worker.WORKER_CONCURRENCY).toBe(5);
    const web = parseWebConfig({
      NODE_ENV: 'development',
      NEXT_PUBLIC_API_BASE_URL: 'http://localhost:4000'
    });
    expect(web.NEXT_PUBLIC_APP_NAME).toBe('Tchoply');
    const sameOriginWeb = parseWebConfig({
      NODE_ENV: 'production',
      NEXT_PUBLIC_API_BASE_URL: ''
    });
    expect(sameOriginWeb.NEXT_PUBLIC_API_BASE_URL).toBe('');
  });
});

describe('@tchoply/config — expurgation des secrets', () => {
  it('masque les clés sensibles et motifs de jetons récursivement', () => {
    const redacted = redactSecrets({
      action: 'media.upload',
      password: 'plain-password',
      nested: {
        metaToken: 'EAA1234567890ABCDEFGHIJK',
        note: 'Authorization Bearer eyJhbGciOiJIUzI1NiJ9.abc.def et sk-live_1234567890abcdef',
        dsn: 'postgresql://user:pass123@db.internal:5432/tchoply'
      }
    });

    expect(redacted.password).toBe(REDACTED_MARKER);
    expect(redacted.nested.metaToken).toBe(REDACTED_MARKER);
    expect(redacted.nested.note).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(redacted.nested.note).not.toContain('sk-live_1234567890abcdef');
    expect(redacted.nested.dsn).toContain(`postgresql://${REDACTED_MARKER}@db.internal:5432/tchoply`);
  });
});
