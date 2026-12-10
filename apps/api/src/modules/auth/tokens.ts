import jwt from 'jsonwebtoken';
import type { Role } from '@arena/shared';

export interface TokenClaims {
  sub: string;
  role: Role;
}

export interface TokenService {
  sign(claims: TokenClaims): { token: string; expiresAt: Date };
  verify(token: string): TokenClaims | null;
}

export function createTokenService(secret: string, ttlHours: number): TokenService {
  return {
    sign(claims) {
      const ttlSeconds = Math.round(ttlHours * 3600);
      const token = jwt.sign(claims, secret, { algorithm: 'HS256', expiresIn: ttlSeconds });
      return { token, expiresAt: new Date(Date.now() + ttlSeconds * 1000) };
    },
    verify(token) {
      try {
        // Pin the algorithm so "alg: none" and key-confusion tokens are rejected.
        const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
        if (typeof decoded === 'string') return null;
        const { sub, role } = decoded as Partial<TokenClaims>;
        if (typeof sub !== 'string' || (role !== 'participant' && role !== 'admin')) return null;
        return { sub, role };
      } catch {
        return null;
      }
    },
  };
}
