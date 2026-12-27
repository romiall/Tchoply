import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

interface RateBucket {
  attempts: number[];
}

/**
 * Protection anti-bruteforce par fenêtre glissante sur /api/v1/auth/login (Doc 08 §4.2).
 */
@Injectable()
export class LoginRateLimiterService {
  private readonly buckets = new Map<string, RateBucket>();
  private readonly windowMs = 15 * 60 * 1000;
  private readonly maxAttempts = 10;

  assertWithinLimit(key: string, nowMs: number = Date.now()): void {
    const bucket = this.buckets.get(key);
    if (!bucket) return;

    const cutoff = nowMs - this.windowMs;
    bucket.attempts = bucket.attempts.filter((ts) => ts > cutoff);

    if (bucket.attempts.length >= this.maxAttempts) {
      throw new HttpException(
        {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Trop de tentatives de connexion. Veuillez réessayer ultérieurement.'
        },
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
  }

  recordFailure(key: string, nowMs: number = Date.now()): void {
    const bucket = this.buckets.get(key) ?? { attempts: [] };
    const cutoff = nowMs - this.windowMs;
    bucket.attempts = bucket.attempts.filter((ts) => ts > cutoff);
    bucket.attempts.push(nowMs);
    this.buckets.set(key, bucket);
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}
