import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { query } from './postgres.js';
import type { User, UserRole } from './types.js';

const SECRET_KEY = process.env.SECRET_KEY || 'development-only-change-this-secret-before-deployment';

if (process.env.NODE_ENV === 'production' && SECRET_KEY === 'development-only-change-this-secret-before-deployment') {
  throw new Error('SECRET_KEY must be set to a strong private value in production.');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const [salt, key] = storedHash.split(':');
    if (!salt || !key) return false;
    const keyBuffer = Buffer.from(key, 'hex');
    const derivedKey = crypto.scryptSync(password, salt, 64);
    return keyBuffer.length === derivedKey.length && crypto.timingSafeEqual(keyBuffer, derivedKey);
  } catch {
    return false;
  }
}

export interface SessionPayload {
  userId: number;
  username: string;
  role: UserRole;
  farmerId?: string | null;
  exp: number;
}

export function createSessionToken(user: User, durationSeconds = 86400): string {
  const exp = Math.floor(Date.now() / 1000) + durationSeconds;
  const payload: SessionPayload = {
    userId: user.id,
    username: user.username,
    role: user.role,
    farmerId: user.farmer_id,
    exp,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', SECRET_KEY).update(payloadB64).digest('base64url');
  return `${payloadB64}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const [payloadB64, signature] = token.split('.');
    if (!payloadB64 || !signature) return null;
    const expectedSig = crypto.createHmac('sha256', SECRET_KEY).update(payloadB64).digest('base64url');
    const supplied = Buffer.from(signature);
    const expected = Buffer.from(expectedSig);
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return null;
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.userId || !payload.username || !payload.role || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  user?: SessionPayload;
}

export async function authenticateToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    let token: string | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    } else if (req.cookies?.milkmetrics_session) {
      token = req.cookies.milkmetrics_session;
    }

    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please log in.' });
      return;
    }

    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
      return;
    }

    const result = await query<{ id: number; is_active: number }>(
      'SELECT id, is_active FROM users WHERE id = $1',
      [payload.userId]
    );
    const user = result.rows[0];
    if (!user || user.is_active !== 1) {
      res.status(403).json({ error: 'Account is inactive or disabled. Contact administrator.' });
      return;
    }

    req.user = payload;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(allowedRoles: UserRole | UserRole[]) {
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Forbidden: Insufficient privileges for this action.' });
      return;
    }
    next();
  };
}

export function enforceFarmerSelfAccess(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.user.role === 'admin' || req.user.role === 'operator') {
    next();
    return;
  }
  const requestedFarmerId = req.params.farmerId || req.params.id || req.query.farmer_id;
  if (req.user.role === 'farmer' && (!req.user.farmerId || req.user.farmerId !== requestedFarmerId)) {
    res.status(403).json({ error: 'Access denied: You may only access your own farmer records.' });
    return;
  }
  next();
}
