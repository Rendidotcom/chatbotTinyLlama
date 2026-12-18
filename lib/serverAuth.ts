import crypto from 'crypto';
import type { NextApiRequest, NextApiResponse } from 'next';

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

interface JsonWebKeyWithKid extends crypto.JsonWebKey {
  kid?: string;
}

interface JwksCache {
  keys: Record<string, crypto.KeyObject>;
  expiresAt: number;
}

interface ClaimedPasscode {
  salt: string;
  hash: string;
}

const globalForAuth = globalThis as typeof globalThis & {
  __sessionSecret?: string;
  __claimedPasscode?: ClaimedPasscode | null;
  __firebaseJwksCache?: JwksCache;
};

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) {
    return process.env.SESSION_SECRET.trim();
  }
  if (!globalForAuth.__sessionSecret) {
    globalForAuth.__sessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForAuth.__sessionSecret;
}

export function isFirebaseServerConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim()
  );
}

export function getAuthStatusInfo(): {
  mode: 'firebase' | 'local';
  needsSetup: boolean;
} {
  if (isFirebaseServerConfigured()) {
    return { mode: 'firebase', needsSetup: false };
  }
  const envPasscode = process.env.APP_ACCESS_CODE?.trim();
  const hasPasscode = Boolean(envPasscode || globalForAuth.__claimedPasscode);
  return { mode: 'local', needsSetup: !hasPasscode };
}

export function claimLocalPasscode(passcode: string): { ok: boolean; error?: string } {
  if (isFirebaseServerConfigured()) {
    return { ok: false, error: 'Firebase authentication is active.' };
  }
  if (process.env.APP_ACCESS_CODE?.trim() || globalForAuth.__claimedPasscode) {
    return { ok: false, error: 'Access passcode has already been configured.' };
  }
  if (passcode.length < 8 || passcode.length > 128) {
    return {
      ok: false,
      error: 'Passcode must be between 8 and 128 characters.',
    };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  globalForAuth.__claimedPasscode = { salt, hash };
  return { ok: true };
}

function timingSafeStringMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function verifyLocalPasscode(passcode: string): boolean {
  const envPasscode = process.env.APP_ACCESS_CODE?.trim();
  if (envPasscode) {
    return timingSafeStringMatch(passcode, envPasscode);
  }
  const claimed = globalForAuth.__claimedPasscode;
  if (!claimed) {
    return false;
  }
  const candidate = crypto.scryptSync(passcode, claimed.salt, 64);
  const stored = Buffer.from(claimed.hash, 'hex');
  if (candidate.length !== stored.length) {
    return false;
  }
  return crypto.timingSafeEqual(candidate, stored);
}

export function issueLocalBearerToken(): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: 'local-user',
    iat: nowSec,
    exp: nowSec + 12 * 60 * 60,
    jti: crypto.randomBytes(16).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyLocalBearerToken(
  token: string
): { uid: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest();
  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return null;
  }
  if (expectedSig.length !== actualSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as { sub?: unknown; exp?: unknown; iat?: unknown };
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.sub !== 'local-user' ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 60
    ) {
      return null;
    }
    return { uid: payload.sub };
  } catch {
    return null;
  }
}

async function getFirebasePublicKey(
  kid: string,
  forceRefresh = false
): Promise<crypto.KeyObject | null> {
  const now = Date.now();
  const cached = globalForAuth.__firebaseJwksCache;
  if (!forceRefresh && cached && cached.expiresAt > now && cached.keys[kid]) {
    return cached.keys[kid];
  }

  const response = await fetch(FIREBASE_JWKS_URL);
  if (!response.ok) {
    throw new Error('Failed to fetch Firebase public keys.');
  }

  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) : 3600;
  const data = (await response.json()) as { keys?: JsonWebKeyWithKid[] };

  const keys: Record<string, crypto.KeyObject> = {};
  for (const jwk of data.keys ?? []) {
    if (jwk.kid) {
      keys[jwk.kid] = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    }
  }

  globalForAuth.__firebaseJwksCache = {
    keys,
    expiresAt: now + Math.max(60, maxAgeSec) * 1000,
  };

  return keys[kid] ?? null;
}

async function verifyFirebaseIdToken(
  token: string
): Promise<{ uid: string; email?: string } | null> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  if (!projectId) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  let header: { alg?: unknown; kid?: unknown };
  let payload: {
    aud?: unknown;
    iss?: unknown;
    sub?: unknown;
    exp?: unknown;
    iat?: unknown;
    auth_time?: unknown;
    email?: unknown;
  };
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  let publicKey = await getFirebasePublicKey(header.kid);
  if (!publicKey) {
    publicKey = await getFirebasePublicKey(header.kid, true);
  }
  if (!publicKey) return null;

  let signature: Buffer;
  try {
    signature = Buffer.from(sigB64, 'base64url');
  } catch {
    return null;
  }

  const isSignatureValid = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${headerB64}.${payloadB64}`, 'utf8'),
    publicKey,
    signature
  );
  if (!isSignatureValid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.aud !== projectId ||
    payload.iss !== `https://securetoken.google.com/${projectId}` ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    payload.sub.length > 128 ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 60 ||
    (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 60)
  ) {
    return null;
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}

export async function authenticateApiRequest(
  req: NextApiRequest
): Promise<{ uid: string; email?: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 8192) {
    return null;
  }

  if (isFirebaseServerConfigured()) {
    try {
      return await verifyFirebaseIdToken(token);
    } catch {
      return null;
    }
  }

  return verifyLocalBearerToken(token);
}

export function verifySameOrigin(req: NextApiRequest): boolean {
  const rawHost = req.headers['x-forwarded-host'] || req.headers.host;
  const host = Array.isArray(rawHost)
    ? rawHost[0]
    : rawHost?.split(',')[0].trim();

  if (!host) return false;

  const origin = req.headers.origin;
  if (origin) {
    try {
      const originUrl = new URL(origin);
      return originUrl.host === host;
    } catch {
      return false;
    }
  }

  const secFetchSite = req.headers['sec-fetch-site'];
  if (secFetchSite === 'cross-site') {
    return false;
  }

  return true;
}

export function applyApiSecurityHeaders(res: NextApiResponse): void {
  res.setHeader(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, proxy-revalidate'
  );
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}
