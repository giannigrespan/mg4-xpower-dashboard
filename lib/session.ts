import { createHmac, timingSafeEqual } from "crypto";

export const SESSION_COOKIE = "mg4_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function secret(): string {
  return process.env.SESSION_SECRET || process.env.APP_PIN || "";
}

function same(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function pinConfigured(): boolean {
  return Boolean(process.env.APP_PIN && process.env.APP_PIN.length >= 4);
}

export function checkPin(pin: string): boolean {
  const expected = process.env.APP_PIN || "";
  if (expected.length < 4) return false;
  return same(pin, expected);
}

export function apiTokenConfigured(): boolean {
  return Boolean(process.env.API_TOKEN && process.env.API_TOKEN.length >= 16);
}

export function checkApiToken(header: string | null): boolean {
  const expected = process.env.API_TOKEN || "";
  if (expected.length < 16 || !header) return false;
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  return same(match[1], expected);
}

export function createSessionToken(): string {
  const key = secret();
  if (!key) throw new Error("PIN non configurato");
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS;
  const sig = createHmac("sha256", key).update(String(exp)).digest("base64url");
  return `${exp}.${sig}`;
}

export function isValidSession(token: string | undefined | null): boolean {
  if (!token) return false;
  const key = secret();
  if (!key) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expRaw = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = createHmac("sha256", key).update(String(exp)).digest("base64url");
  return same(sig, expected);
}

export const sessionMaxAge = MAX_AGE_SECONDS;
