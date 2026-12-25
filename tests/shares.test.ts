import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as shareRoute } from "@/app/api/stats/share/route";
import { GET as adminGet, PUT as adminPut } from "@/app/api/admin/[...path]/route";
import { GET as todayRoute } from "@/app/api/daily/today/route";
import { sharesLine } from "@/app/admin/StatsTab";
import { LIMITS } from "@/lib/limits";
import { publishNewDive } from "@/lib/schedule";
import { shareKeys } from "@/lib/shares";
import { shareToSend } from "@/lib/shareTap";
import { getStore, resetStore } from "@/lib/store";
import { firstSeven } from "./helpers";

const who = vi.hoisted(() => ({ id: "player-share-0001", admin: true }));
vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: (name: string) => (name === "wd_admin" ? (who.admin ? { value: makeAdminSession() } : undefined) : { value: who.id }), set: () => {}, delete: () => {} };
  },
  headers: async () => new Headers(),
}));

const T0 = Date.parse("2026-12-20T20:00:00Z");
const tap = (body: unknown) => shareRoute(new Request("http://test/api/stats/share", { method: "POST", body: JSON.stringify(body) }));
const totals = async (dive: string) => {
  const keys = shareKeys(dive);
  return getStore().getRunTotals(["all", dive, keys.any, keys.result, keys.roast]);
};

beforeEach(async () => {
  vi.useFakeTimers({ now: T0, toFake: ["Date"] });
  vi.stubEnv("ADMIN_PASSWORD", "test-password");
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
  resetStore();
  await publishNewDive(await firstSeven());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetStore();
});

describe("counting Share taps", () => {
  it("files each tap under the current dive, and `first` under any, without moving run counts", async () => {
    expect(await (await tap({ kind: "result", first: true })).json()).toEqual({ ok: true });
    await tap({ kind: "roast", first: false });
    await publishNewDive(await firstSeven(), 2);
    await tap({ kind: "roast", first: true, dive: 1 }); // a dive number from the browser is ignored
    expect(await totals("dive-1")).toEqual({ all: 0, "dive-1": 0, "share:any:dive-1": 1, "share:result:dive-1": 1, "share:roast:dive-1": 1 });
    expect(await totals("dive-2")).toMatchObject({ "share:any:dive-2": 1, "share:roast:dive-2": 1, "share:result:dive-2": 0 });
  });

  it("refuses anything but a known kind and a true or false first", async () => {
    for (const body of [null, {}, { kind: "dive", first: true }, { kind: "roast" }, { kind: "roast", first: "yes" }]) {
      const res = await tap(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(await totals("dive-1")).toMatchObject({ "share:any:dive-1": 0, "share:result:dive-1": 0, "share:roast:dive-1": 0 });
  });

  it("is rate limited per player", async () => {
    for (let i = 0; i < LIMITS.share.player; i++) expect((await tap({ kind: "result", first: false })).status).toBe(200);
    expect((await tap({ kind: "result", first: false })).status).toBe(429);
  });

  it("sends each kind once a dive from the browser, first only before either", () => {
    expect(shareToSend("result", {})).toEqual({ first: true, next: { result: true } });
    expect(shareToSend("roast", { result: true })).toEqual({ first: false, next: { result: true, roast: true } });
    expect(shareToSend("result", { result: true })).toBeNull();
    expect(shareToSend("roast", { roast: true, result: true })).toBeNull();
  });

  it("gives the admin one line for the dive", async () => {
    expect(sharesLine({ finished: 80, shares: { any: 12, result: 10, roast: 9 } })).toBe("Shared by 12 of 80 finished runs (15%). Roast pictures: 9.");
    expect(sharesLine({ finished: 1, shares: { any: 1, result: 1, roast: 0 } })).toBe("Shared by 1 of 1 finished run (100%). Roast pictures: 0.");
    expect(sharesLine({ finished: 50, shares: { any: 0, result: 0, roast: 0 } })).toBe("No share data");
    await tap({ kind: "roast", first: true });
    const res = await adminGet(new Request("http://test/?"), { params: Promise.resolve({ path: ["stats", "summary"] }) });
    expect((await res.json()).shares).toEqual({ any: 1, result: 0, roast: 1 });
  });
});

describe("the Roasts switch", () => {
  const admin = (method: "GET" | "PUT", body?: unknown) =>
    (method === "GET" ? adminGet : adminPut)(new Request("http://test/x", { method, body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve({ path: ["roasts"] }) });

  it("is off unless turned on, and is sent as roasts from /api/daily/today", async () => {
    expect(await (await admin("GET")).json()).toEqual({ enabled: false });
    expect((await (await todayRoute()).json()).roasts).toBe(false);
    expect((await admin("PUT", { enabled: true })).status).toBe(200);
    expect(await (await admin("GET")).json()).toEqual({ enabled: true });
    expect((await (await todayRoute()).json()).roasts).toBe(true);
    expect((await admin("PUT", { enabled: "on" })).status).toBe(400);
    await admin("PUT", { enabled: false });
    expect((await (await todayRoute()).json()).roasts).toBe(false);
  });

  it("is admin-only", async () => {
    who.admin = false;
    try {
      expect((await admin("GET")).status).toBe(401);
      expect((await admin("PUT", { enabled: true })).status).toBe(401);
    } finally {
      who.admin = true;
    }
  });
});
