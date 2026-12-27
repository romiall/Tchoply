import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;

function deriveKey(password: string, salt: string, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, { N: n, r, p }, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/**
 * Hachage adaptatif scrypt natif Node.js avec comparaison à temps constant (US-02.01, Doc 08 §4.2).
 */
@Injectable()
export class PasswordService {
  async hash(plainPassword: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const derived = await deriveKey(plainPassword, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P);
    return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString('hex')}`;
  }

  async verify(plainPassword: string, storedHash: string): Promise<boolean> {
    const parts = storedHash.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') {
      return false;
    }

    const n = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const salt = parts[4];
    const hashHex = parts[5];

    if (!salt || !hashHex || Number.isNaN(n) || Number.isNaN(r) || Number.isNaN(p)) {
      return false;
    }

    const expected = Buffer.from(hashHex, 'hex');
    const candidate = await deriveKey(plainPassword, salt, n, r, p);
    if (expected.length !== candidate.length) {
      return false;
    }
    return timingSafeEqual(expected, candidate);
  }
}
