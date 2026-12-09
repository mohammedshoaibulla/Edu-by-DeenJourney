import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from './database';
import type { Request, Response, NextFunction } from 'express';
import type { UserRole } from '../src/types';

// Session signing key. Uses SESSION_SECRET when set; otherwise a random key is generated ONCE and
// persisted in data/.session_secret so users are not logged out every time the server restarts.
function loadSessionSecret(): string {
  const fromEnv = process.env.SESSION_SECRET;
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const file = path.join(dataDir, '.session_secret');
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (existing.length >= 32) return existing;
  } catch {
    // fall through and create
  }
  const fresh = crypto.randomBytes(32).toString('hex');
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, fresh, { mode: 0o600 });
  } catch {
    // read-only filesystem: fall back to an in-memory key
  }
  return fresh;
}
const SESSION_SECRET = loadSessionSecret();

export interface SessionPayload {
  uid: string;
  role: UserRole;
  name: string;
  email: string;
  instituteId: string | null;
  studentUid?: string;
  exp: number;
}

export interface AuthedRequest extends Request {
  authUser?: SessionPayload;
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(plain, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function verifyEnvFounderPasscode(plain: string): boolean {
  const envPass = (process.env.FOUNDER_PASSCODE || '').trim();
  if (!envPass) return false;
  const a = Buffer.from(plain, 'utf8');
  const b = Buffer.from(envPass, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.uid || !parsed.role || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Re-checks the account (and its linked institution, if any) in SQLite so suspended,
 * pending, or unapproved-institution accounts lose access immediately instead of
 * keeping a valid 7-day token.
 */
export function isAccountActive(payload: SessionPayload): boolean {
  try {
    if (payload.role === 'fee_admin') {
      const feeRow: any = db
        .prepare(
          `SELECT f.status, i.status AS institute_status, COALESCE(i.is_suspended, 0) AS institute_suspended,
                  u.status AS admin_user_status
           FROM institute_fee_admins f
           INNER JOIN institutes i ON i.id = f.institute_id
           LEFT JOIN users u ON u.id = i.admin_user_id
           WHERE f.id = ?`
        )
        .get(payload.uid);
      if (!feeRow) return false;
      if (feeRow.status !== 'active') return false;
      if (feeRow.institute_status !== 'approved' || Number(feeRow.institute_suspended) === 1) return false;
      if (feeRow.admin_user_status && feeRow.admin_user_status !== 'active') return false;
      return true;
    }

    if (payload.role === 'parent') {
      if (!payload.studentUid) return false;
      // Allow parents read-only report access even if student is suspended so they can review the report & warning
      const stRow: any = db
        .prepare("SELECT id, status FROM users WHERE id = ? AND role = 'student'")
        .get(payload.studentUid);
      return Boolean(stRow && stRow.status !== 'pending');
    }

    const row: any = db
      .prepare(
        `SELECT u.status, u.role, u.institute_id,
                i.status AS institute_status,
                COALESCE(i.is_suspended, 0) AS institute_suspended,
                lar.current_stage AS approval_stage
         FROM users u
         LEFT JOIN institutes i ON i.id = u.institute_id
         LEFT JOIN login_approval_requests lar ON lar.user_id = u.id
         WHERE u.id = ?`
      )
      .get(payload.uid);
    if (!row || row.status !== 'active') return false;
    if (row.role !== 'founder' && row.approval_stage && row.approval_stage !== 'approved') {
      return false;
    }
    if (row.role === 'institute' && (row.institute_status !== 'approved' || Number(row.institute_suspended) === 1)) {
      return false;
    }
    if (
      (row.role === 'teacher' || row.role === 'student') &&
      row.institute_id &&
      (row.institute_status !== 'approved' || Number(row.institute_suspended) === 1)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (token) {
    const payload = verifySessionToken(token);
    if (payload && isAccountActive(payload)) {
      req.authUser = payload;
    }
  }
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  const payload = token ? verifySessionToken(token) : null;
  if (!payload || !isAccountActive(payload)) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  req.authUser = payload;
  next();
}

export function requireRole(...allowed: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    const payload = token ? verifySessionToken(token) : null;
    if (!payload || !isAccountActive(payload)) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowed.includes(payload.role)) {
      return res.status(403).json({ error: 'You do not have permission for this action.' });
    }
    req.authUser = payload;
    next();
  };
}

/**
 * Simple in-memory sliding-window rate limiter.
 */
export function createRateLimiter(options: { windowMs: number; max: number; keyPrefix: string }) {
  const hits = new Map<string, number[]>();
  // Periodically drop idle keys so the map cannot grow without bound.
  setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [k, list] of hits) {
      if (!list.length || list[list.length - 1] <= cutoff) hits.delete(k);
    }
  }, Math.max(30_000, options.windowMs)).unref();
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const identity = req.authUser?.uid || req.ip || 'unknown';
    const key = `${options.keyPrefix}:${identity}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const list = (hits.get(key) || []).filter((t) => t > cutoff);
    if (list.length >= options.max) {
      return res
        .status(429)
        .json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    list.push(now);
    hits.set(key, list);
    next();
  };
}

/**
 * Confines user-derived file names strictly within baseDir to block path traversal.
 */
export function resolveSafeFilePath(baseDir: string, rawFileName: string): string | null {
  const safeBase = path.basename(rawFileName);
  if (!safeBase || safeBase === '.' || safeBase === '..') return null;
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, safeBase);
  if (!resolved.startsWith(normalizedBase + path.sep)) return null;
  return resolved;
}

/**
 * Validates user-supplied URLs to allow only http(s) links and reject javascript:/data: schemes.
 */
export function sanitizeHttpUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, 512);
  } catch {
    return '';
  }
}

/**
 * Short-lived signed tokens for media URLs (<video>/<img> tags cannot send Authorization headers).
 */
export function signMediaToken(resource: string, ttlMs = 2 * 60 * 60 * 1000): string {
  const exp = Date.now() + ttlMs;
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`${resource}|${exp}`).digest('base64url');
  return `${exp}.${sig}`;
}

export function verifyMediaToken(resource: string, token: unknown): boolean {
  if (typeof token !== 'string') return false;
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!sig || !Number.isFinite(exp) || Date.now() > exp) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`${resource}|${exp}`).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
