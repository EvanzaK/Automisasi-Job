import { eq } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import * as schema from '../db/schema';
import { subtleCrypto } from './webcrypto';

export interface AuthEnv {
  OWNER_PASSWORD?: string;
  SESSION_SECRET?: string;
  IMPORT_WEBHOOK_SECRET?: string;
}

const SESSION_COOKIE_NAME = 'temu_owner_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await subtleCrypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function getOwnerPassword(env: AuthEnv): string {
  return env.OWNER_PASSWORD || 'temu2026';
}

export function getWebhookSecret(env: AuthEnv): string {
  return env.IMPORT_WEBHOOK_SECRET || 'temu-dev-import-secret';
}

export async function verifyOwnerPassword(password: string, env: AuthEnv): Promise<boolean> {
  const expected = getOwnerPassword(env);
  const [hashA, hashB] = await Promise.all([sha256Hex(password), sha256Hex(expected)]);
  return constantTimeEqual(hashA, hashB);
}

export async function createOwnerSession(
  db: DrizzleD1Database<typeof schema>,
  env: AuthEnv
): Promise<{ token: string; cookieHeader: string }> {
  const randomBytes = new Uint8Array(24);
  subtleCrypto.getRandomValues(randomBytes);
  const raw = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const secret = env.SESSION_SECRET || 'temu-local-session-secret';
  const sig = (await sha256Hex(`${raw}.${secret}`)).slice(0, 24);
  const token = `${raw}.${sig}`;

  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  await db.insert(schema.sessions).values({
    token,
    createdAt: now.toISOString(),
    expiresAt,
  });

  const cookieHeader = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
  return { token, cookieHeader };
}

export function extractSessionTokenFromCookie(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === SESSION_COOKIE_NAME) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

export async function isOwnerAuthenticated(
  db: DrizzleD1Database<typeof schema>,
  cookieHeader: string | undefined,
  authHeader: string | undefined,
  env: AuthEnv
): Promise<boolean> {
  let token = extractSessionTokenFromCookie(cookieHeader);
  if (!token && authHeader?.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) return false;

  const [raw, sig] = token.split('.');
  if (!raw || !sig) return false;
  const secret = env.SESSION_SECRET || 'temu-local-session-secret';
  const expectedSig = (await sha256Hex(`${raw}.${secret}`)).slice(0, 24);
  if (!constantTimeEqual(sig, expectedSig)) return false;

  const rows = await db
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.token, token))
    .limit(1);

  if (!rows.length) return false;
  if (new Date(rows[0].expiresAt).getTime() < Date.now()) {
    await db.delete(schema.sessions).where(eq(schema.sessions.token, token));
    return false;
  }
  return true;
}

export async function revokeOwnerSession(
  db: DrizzleD1Database<typeof schema>,
  cookieHeader: string | undefined
): Promise<string> {
  const token = extractSessionTokenFromCookie(cookieHeader);
  if (token) {
    await db.delete(schema.sessions).where(eq(schema.sessions.token, token));
  }
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function verifyWebhookSecret(authHeader: string | undefined, customHeader: string | undefined, env: AuthEnv): boolean {
  const expected = getWebhookSecret(env);
  const candidate =
    customHeader?.trim() || (authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '');
  if (!candidate) return false;
  return constantTimeEqual(candidate, expected);
}
