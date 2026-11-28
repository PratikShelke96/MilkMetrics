import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getSupabaseClient } from './supabase.js';
import type { User, UserRole } from './types.js';

const SECRET_KEY = process.env.SECRET_KEY || 'dhaara-super-secure-jwt-key-2026';

// Password hashing using scrypt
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
    return crypto.timingSafeEqual(keyBuffer, derivedKey);
  } catch {
    return false;
  }
}

// Simple tamper-proof signed session token (base64 payload + HMAC-SHA256 signature)
export interface SessionPayload {
  userId: number;
  username: string;
  role: UserRole;
  farmerId?: string | null;
  exp: number; // timestamp in seconds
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
  const json = JSON.stringify(payload);
  const payloadB64 = Buffer.from(json).toString('base64url');
  const hmac = crypto.createHmac('sha256', SECRET_KEY);
  hmac.update(payloadB64);
  const signature = hmac.digest('base64url');
  return `${payloadB64}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const [payloadB64, signature] = token.split('.');
    if (!payloadB64 || !signature) return null;
    const hmac = crypto.createHmac('sha256', SECRET_KEY);
    hmac.update(payloadB64);
    const expectedSig = hmac.digest('base64url');
    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig))) {
      return null;
    }
    const json = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const payload = JSON.parse(json) as SessionPayload;
    if (payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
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
  let token: string | undefined;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7);
  } else if (req.cookies && (req.cookies.dhaara_session || req.cookies.milkmetrics_session)) {
    token = req.cookies.dhaara_session || req.cookies.milkmetrics_session;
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

  try {
    const supabase = getSupabaseClient();
    const { data: user, error } = await supabase
      .from('users')
      .select('id, is_active')
      .eq('id', payload.userId)
      .maybeSingle();

    if (error) {
      console.error('Auth lookup error:', error);
      res.status(503).json({ error: 'Database authentication check unavailable.' });
      return;
    }

    if (!user || user.is_active !== 1) {
      res.status(403).json({ error: 'Account is inactive or disabled. Contact administrator.' });
      return;
    }

    req.user = payload;
    next();
  } catch (err) {
    console.error('Authentication middleware error:', err);
    res.status(503).json({ error: (err as Error).message || 'Authentication service error.' });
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
  // Admins and operators can view any farmer
  if (req.user.role === 'admin' || req.user.role === 'operator') {
    return next();
  }
  // Farmer role can only view their own linked farmer_id
  const requestedFarmerId = req.params.farmerId || req.params.id || req.query.farmer_id;
  if (req.user.role === 'farmer') {
    if (!req.user.farmerId || req.user.farmerId !== requestedFarmerId) {
      res.status(403).json({ error: 'Access denied: You may only access your own farmer records.' });
      return;
    }
  }
  next();
}
