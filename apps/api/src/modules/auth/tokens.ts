import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import type { Role } from '@arena/shared';

export interface TokenClaims {
  sub: string;
  role: Role;
}

export interface TokenService {
  sign(claims: TokenClaims): { token: string; expiresAt: Date };
  verify(token: string): TokenClaims | null;
  revoke(token: string): void;
}

export function createTokenService(secret: string, ttlHours: number): TokenService {
  // This single API process owns live sessions. Restarting it signs everyone out.
  const sessions = new Map<string, number>();
  return {
    sign(claims) {
      const now = Date.now();
      for (const [id, expiry] of sessions) if (expiry <= now) sessions.delete(id);
      const id = randomUUID();
      const ttlSeconds = Math.round(ttlHours * 3600);
      const token = jwt.sign(claims, secret, { algorithm: 'HS256', expiresIn: ttlSeconds, jwtid: id });
      const expiresAt = (Math.floor(now / 1000) + ttlSeconds) * 1000;
      sessions.set(id, expiresAt);
      return { token, expiresAt: new Date(expiresAt) };
    },
    revoke(token) {
      const claims = jwt.decode(token);
      if (claims && typeof claims !== 'string' && claims.jti) sessions.delete(claims.jti);
    },
    verify(token) {
      try {
        // Pin the algorithm so "alg: none" and key-confusion tokens are rejected.
        const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
        if (typeof decoded === 'string' || !decoded.jti || !sessions.has(decoded.jti)) return null;
        const { sub, role } = decoded as Partial<TokenClaims>;
        if (typeof sub !== 'string' || (role !== 'participant' && role !== 'admin')) return null;
        return { sub, role };
      } catch {
        return null;
      }
    },
  };
}
