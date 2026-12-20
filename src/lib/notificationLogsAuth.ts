import crypto from "crypto";

/**
 * Server-only auth helpers for the standalone notification-logs viewer.
 *
 * The gate credentials are validated ONLY on the server. The client never
 * receives the key/passcode in its bundle; it collects user input, exchanges
 * it for a short HMAC token via /api/notification-logs/auth, and sends that
 * token with each data request.
 */

const LOGS_KEY = process.env.NOTIFICATION_LOGS_KEY || "rraj";
const LOGS_PASSCODE = process.env.NOTIFICATION_LOGS_PASSCODE || "1901";

/** Secret used to sign tokens. Service role key is server-only; fall back if absent. */
function tokenSecret(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NOTIFICATION_LOGS_PASSCODE ||
    "rentawas-notification-logs"
  );
}

/** Constant-time string comparison. */
function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

export function credentialsValid(key: unknown, passcode: unknown): boolean {
  if (typeof key !== "string" || typeof passcode !== "string") return false;
  return safeEqual(key, LOGS_KEY) && safeEqual(passcode, LOGS_PASSCODE);
}

/** Mint a signed token once credentials check out. */
export function mintToken(): string {
  return crypto
    .createHmac("sha256", tokenSecret())
    .update("notification-logs:v1")
    .digest("hex");
}

export function tokenValid(token: unknown): boolean {
  if (typeof token !== "string" || !token) return false;
  return safeEqual(token, mintToken());
}
