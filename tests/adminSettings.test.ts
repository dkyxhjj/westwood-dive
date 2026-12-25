import { describe, expect, it, vi } from "vitest";
import { saveSwitch } from "@/app/admin/saveSwitch";
import { FIRST_TAB, TAB_ROWS } from "@/app/admin/tabs";
import { GET, PUT } from "@/app/api/admin/[...path]/route";

// no admin cookie
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers() }));

describe("a settings switch", () => {
  it("moves at once and stays when it saves", async () => {
    const seen: string[] = [];
    const msgs: string[] = [];
    expect(await saveSwitch("off", "on", (v) => seen.push(v), async () => {}, (m) => msgs.push(m))).toBe(true);
    expect(seen).toEqual(["on"]);
    expect(msgs).toEqual([]);
  });

  it("goes back to where it was and shows the error when saving fails", async () => {
    const seen: boolean[] = [];
    const msgs: string[] = [];
    const failed = () => Promise.reject(new Error("You're signed out. Sign in again."));
    expect(await saveSwitch(false, true, (v) => seen.push(v), failed, (m) => msgs.push(m))).toBe(false);
    expect(seen).toEqual([true, false]);
    expect(msgs).toEqual(["You're signed out. Sign in again."]);
  });
});

describe("the settings routes", () => {
  it("need the admin login, like the rest of admin", async () => {
    for (const section of ["theme", "referrals", "reminders", "roasts", "christmas"]) {
      const ctx = { params: Promise.resolve({ path: [section] }) };
      expect((await GET(new Request("http://test/x"), ctx)).status, section).toBe(401);
      expect((await PUT(new Request("http://test/x", { method: "PUT", body: JSON.stringify({ enabled: true, theme: "classic" }) }), ctx)).status, section).toBe(401);
    }
  });
});

describe("the admin tab bar", () => {
  it("is two rows of four, Players right after Stats, Settings last and Review first", () => {
    expect(TAB_ROWS).toEqual([
      ["review", "reports", "stats", "players"],
      ["schedule", "prompts", "import", "settings"],
    ]);
    expect(FIRST_TAB).toBe("review");
  });
});
