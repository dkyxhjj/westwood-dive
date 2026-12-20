import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { GameError, loadRun } from "./game";
import { ADMIN_COOKIE, isAdminSession, newId, verify } from "./security";
import { getStore } from "./store";

export const PLAYER_COOKIE = "wd_pid";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function handle(fn: () => Promise<Response>): Promise<Response> {
  return fn().catch((e: unknown) => {
    if (e instanceof GameError) return json({ error: e.code, ...e.details }, e.status);
    console.error(e);
    return json({ error: "server_error" }, 500);
  });
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "local";
}

/** Anonymous player id from the cookie, created on first visit. */
export async function playerId(): Promise<string> {
  const jar = await cookies();
  let id = jar.get(PLAYER_COOKIE)?.value;
  if (!id || !/^[\w-]{10,40}$/.test(id)) {
    id = newId(16);
    jar.set(PLAYER_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 400, path: "/" });
  }
  return id;
}

/** The player cookie if there is one, without creating it. */
export async function knownPlayerId(): Promise<string | null> {
  return (await cookies()).get(PLAYER_COOKIE)?.value ?? null;
}

/** Checks the run token sent in the x-run-token header. */
export async function authorizeRun(runId: string, req: Request) {
  const run = await loadRun(runId);
  const token = req.headers.get("x-run-token");
  if (!verify(`run:${run.id}:${run.playerId}`, token)) throw new GameError("bad_token", 401);
  return run;
}

export async function rateLimit(bucket: string, limit: number, windowMs = 60_000) {
  const ok = await getStore().rateLimit(`${bucket}:${await clientIp()}`, limit, windowMs);
  if (!ok) throw new GameError("rate_limited", 429);
}

export async function hasAdminSession(): Promise<boolean> {
  const cookie = (await cookies()).get(ADMIN_COOKIE)?.value;
  return !!cookie && isAdminSession(cookie, await getStore().getAdminEpoch());
}

export async function requireAdmin() {
  if (!(await hasAdminSession())) throw new GameError("unauthorized", 401);
}
