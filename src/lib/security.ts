import crypto from "node:crypto";

function secret(): string {
  const s = process.env.RUN_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") throw new Error("RUN_SECRET must be set (16+ chars) in production");
  return "dev-only-secret-change-me";
}

export function sign(value: string): string {
  return crypto.createHmac("sha256", secret()).update(value).digest("base64url");
}

export function verify(value: string, sig: string | null | undefined): boolean {
  if (!sig) return false;
  const expected = Buffer.from(sign(value));
  const got = Buffer.from(sig);
  return expected.length === got.length && crypto.timingSafeEqual(expected, got);
}

export function runToken(runId: string, playerId: string): string {
  return sign(`run:${runId}:${playerId}`);
}

export function hashIp(ip: string): string {
  return sign(`ip:${ip}`).slice(0, 16);
}

/** How a rating names its player: a hash, and its start is the player's tag. */
export function ratingKey(playerId: string): string {
  return crypto.createHash("md5").update(playerId).digest("hex");
}

/**
 * The short name admins see for a player, never the cookie itself. MD5 so Postgres can compute it
 * too; a player id is 128 random bits, so it can't be worked back.
 */
export function playerTag(playerId: string): string {
  return crypto.createHash("md5").update(playerId).digest("hex").slice(0, 6);
}

export function newId(bytes = 12): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

// Admin session: cookie holds "<expiry>.<sig>"
export const ADMIN_COOKIE = "wd_admin";

export function adminConfigured(): boolean {
  return !!process.env.ADMIN_PASSWORD;
}

export function checkAdminPassword(pw: string): boolean {
  const real = process.env.ADMIN_PASSWORD;
  if (!real) return false;
  const a = Buffer.from(sign(`pw:${pw}`));
  const b = Buffer.from(sign(`pw:${real}`));
  return crypto.timingSafeEqual(a, b);
}

/** Signed for one password and one epoch: changing either ends every session. */
const sessionValue = (exp: number | string, epoch: number) => `admin:${exp}:${epoch}:${sign(`pw:${process.env.ADMIN_PASSWORD}`)}`;

export function makeAdminSession(epoch = 0, days = 7): string {
  const exp = Date.now() + days * 86_400_000;
  return `${exp}.${sign(sessionValue(exp, epoch))}`;
}

export function isAdminSession(cookie: string | undefined, epoch = 0): boolean {
  if (!cookie || !adminConfigured()) return false;
  const [exp, sig] = cookie.split(".");
  if (!exp || Number(exp) < Date.now()) return false;
  return verify(sessionValue(exp, epoch), sig);
}
