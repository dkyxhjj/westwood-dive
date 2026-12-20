import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, PUT } from "@/app/api/admin/[...path]/route";
import { ResultsSummary } from "@/components/ResultsSummary";
import { AllAnswers } from "@/components/AllAnswers";
import { ResultCard } from "@/components/ResultCard";
import { TierChip } from "@/components/TierChip";
import { TierThemeProvider } from "@/components/theme/TierThemeProvider";
import { TierGraphic, TierMark } from "@/components/tiers/TierGraphic";
import { announce } from "@/components/tiers/announce";
import { savedTheme } from "@/lib/activeTheme";
import { errorMessage } from "@/lib/errorMessages";
import { finishRun, startRun } from "@/lib/game";
import { publishNewDive } from "@/lib/schedule";
import { TIERS } from "@/lib/scoring";
import { getStore, resetStore } from "@/lib/store";
import { CLASSIC, REPORT_CARD, shareFor, themeById, TIER_THEMES, withLabel } from "@/lib/tierThemes";
import type { FinishSummary } from "@/store/game";
import { firstSeven } from "./helpers";

const cookie = vi.hoisted(() => ({ admin: true }));
vi.mock("next/headers", () => ({
  cookies: async () => {
    const { makeAdminSession } = await import("@/lib/security");
    return { get: () => (cookie.admin ? { value: makeAdminSession() } : undefined) };
  },
}));

beforeEach(() => {
  cookie.admin = true;
  vi.stubEnv("ADMIN_PASSWORD", "test-password");
  vi.stubEnv("RUN_SECRET", "test-secret-long-enough-0000");
  resetStore();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetStore();
});

const ctx = (...path: string[]) => ({ params: Promise.resolve({ path }) });
const get = () => GET(new Request("http://test"), ctx("theme"));
const put = (theme: unknown, ...path: string[]) => PUT(new Request("http://test", { method: "PUT", body: JSON.stringify({ theme }) }), ctx(...(path.length ? path : ["theme"])));
const html = (id: string, node: ReactNode) => renderToStaticMarkup(createElement(TierThemeProvider, { id, children: node })).replace(/<!-- -->/g, "");

describe("presets", () => {
  it("name and style every tier", () => {
    for (const theme of TIER_THEMES) for (const t of TIERS) expect(theme.tiers[t.name]).toMatchObject({ label: expect.any(String), color: expect.any(String), emoji: expect.any(String) });
  });

  it("grades Common to Legendary D to A+, with the same points", () => {
    expect([...TIERS].reverse().map((t) => [t.name, REPORT_CARD.tiers[t.name].label, t.points])).toEqual([
      ["Common", "D", 10],
      ["Uncommon", "C", 30],
      ["Rare", "B", 60],
      ["Epic", "A", 85],
      ["Legendary", "A+", 100],
    ]);
  });

  it("grades a miss F in red, and no tier is ever F", () => {
    expect(REPORT_CARD.missed).toMatchObject({ label: "F", color: "#d9412b", emoji: "🟥" });
    expect(TIERS.map((t) => REPORT_CARD.tiers[t.name].label)).not.toContain("F");
    expect(CLASSIC.missed.label).toBe("Missed");
  });

  it("keeps to navy, cream, gold and one red: F red, C and D cream, A and B navy, A+ gold", () => {
    const styles = [REPORT_CARD.missed, ...[...TIERS].reverse().map((t) => REPORT_CARD.tiers[t.name])];
    expect(styles.map((s) => [s.label, s.color, s.letter])).toEqual([
      ["F", "#d9412b", "#fff8e7"],
      ["D", "#fff8e7", "#0f1f3a"],
      ["C", "#fff8e7", "#0f1f3a"],
      ["B", "#0f1f3a", "#fff8e7"],
      ["A", "#0f1f3a", "#fff8e7"],
      ["A+", "#ffc21a", "#0f1f3a"],
    ]);
    expect(styles.some((s) => s.sparkle)).toBe(false);
  });

  it("falls back to Report Card for none, or one that's gone", () => {
    expect([undefined, "nope", "classic"].map((id) => themeById(id).id)).toEqual(["report-card", "report-card", "classic"]);
  });

  it("words the share text its own way", () => {
    const input = { puzzle: 3, total: 195, max: 300, tiers: ["Legendary", "Uncommon", null] as const, url: "u" };
    expect(shareFor(CLASSIC, { ...input, tiers: [...input.tiers] })).toBe("Bruin Dive #3 · 195/300\n🟪🟩⬛\nu");
    expect(shareFor(REPORT_CARD, { ...input, tiers: [...input.tiers] })).toBe("📝 Bruin Dive #3 · Report card\n1. 🌟 A+\n2. 🟨 C\n3. 🟥 F\nTotal: 195/300\nu");
  });

  it("switches what the badges and the announcement say", () => {
    expect(html("classic", createElement(TierChip, { tier: "Epic" }))).toContain(">Epic</span>");
    expect(html("report-card", createElement(TierChip, { tier: "Epic" }))).toContain('aria-label="Grade A"');
    expect(html("report-card", createElement(TierGraphic, { tier: "Legendary", answer: "Kelps", points: 100 }))).toContain(">A+</text>");
    expect(announce({ tier: "Legendary", points: 100 }, REPORT_CARD)).toBe("A+, plus 100 points");
  });

  it("shows a miss as a failing grade, not as being out of air", () => {
    const out = html("report-card", createElement(TierGraphic, { timeout: true }));
    expect(out).toContain(">F</text>");
    expect(out).not.toContain("Out of air");
    expect(html("report-card", createElement(TierMark, { tier: null }))).toContain('aria-label="Grade F"');
    expect(html("classic", createElement(TierGraphic, { timeout: true }))).toContain("Out of air");
  });

  it("adds the preset's label to internal names for the admin", () => {
    expect([withLabel(REPORT_CARD, "Epic"), withLabel(REPORT_CARD, "Common"), withLabel(CLASSIC, "Epic"), withLabel(REPORT_CARD, "needs a tier")]).toEqual(["Epic · A", "Common · D", "Epic", "needs a tier"]);
  });

  it("lays the results out as a report card, or as squares", () => {
    const slots = ["Epic", null].map((tier, i) => ({ prompt: `prompt ${i}`, category: "c", answer: null, tier: tier as "Epic" | null, points: tier ? 85 : 0, rarestFound: [] }));
    const summary: FinishSummary = { runId: "r", date: "dive-1", puzzleNumber: 1, counted: true, totalScore: 85, maxScore: 200, share: "old\ntext\nurl", slots };
    const card = html("report-card", createElement(ResultsSummary, { summary }));
    for (const text of ["Report card", "prompt 0", "Grade A", "Grade F", "Total score"]) expect(card).toContain(text);
    expect(html("report-card", createElement(ResultsSummary, { summary: { ...summary, slots: [{ ...slots[1] }] } }))).not.toContain("Out of air");
    expect(card.indexOf("Total score")).toBeGreaterThan(card.indexOf("prompt 1"));
    // 85 of 200 averages 42.5% a prompt: closest to C, an "ok" mascot
    expect(card).toContain("Overall grade C");
    expect(card).toContain('data-mood="ok"');
    expect(card).toContain('src="/mascot/ok.png"');
    expect(card).toContain("rc-card");
    expect(card).not.toMatch(/Full dive|Better than|rc-bar/);
    const classic = html("classic", createElement(ResultsSummary, { summary }));
    expect(classic).toContain("Prompt 1: Epic");
    expect(classic).not.toContain("Report card");
    expect(classic).not.toMatch(/rc-card|mascot|Overall grade/);
  });
});

describe("a report card's answer cards", () => {
  const slot = (tier: "Legendary" | "Common" | null, answer: string | null) => ({ prompt: "A street in Westwood", category: "c", answer, tier, points: tier === "Legendary" ? 100 : tier ? 10 : 0, rarestFound: [] });
  const card = (theme: string, s: ReturnType<typeof slot>) => html(theme, createElement(ResultCard, { index: 0, slot: s, children: createElement(AllAnswers, { dive: 1, index: 0 }) }));

  it("shows the answer, the grade badge and a navy points pill, without the grade spelled out", () => {
    const out = card("report-card", slot("Common", "Gayley"));
    for (const text of ["rc-num", "A street in Westwood", ">Gayley<", 'aria-label="Grade D"', "+10", "bg-navy", "See all answers"]) expect(out, text).toContain(text);
    expect(out).not.toMatch(/Grade D<|GRADE|rc-ribbon|underline/);
  });

  it("ribbons an A+, and marks a miss F with No answer", () => {
    expect(card("report-card", slot("Legendary", "Kelps"))).toContain("rc-ribbon");
    const miss = card("report-card", slot(null, null));
    expect(miss).toContain('aria-label="Grade F"');
    expect(miss).toContain("No answer");
  });

  it("leaves Classic's card alone", () => {
    const out = card("classic", slot("Common", "Gayley"));
    expect(out).toContain("result-card");
    expect(out).not.toMatch(/rc-panel|rc-num/);
  });
});

describe("the admin setting", () => {
  it("is Report Card until changed, and changes without a restart", async () => {
    expect(await (await get()).json()).toEqual({ theme: "report-card", themes: [{ id: "report-card", name: "Report Card" }, { id: "classic", name: "Classic" }] });
    expect((await put("classic")).status).toBe(200);
    expect((await (await get()).json()).theme).toBe("classic");
    expect((await savedTheme()).id).toBe("classic");
    await put("report-card");
    expect((await savedTheme()).id).toBe("report-card");
  });

  it("needs the admin cookie", async () => {
    cookie.admin = false;
    expect((await get()).status).toBe(401);
    expect((await put("classic")).status).toBe(401);
    expect(await getStore().getSetting("tierTheme")).toBeUndefined();
  });

  it("refuses a preset that doesn't exist, and a longer path", async () => {
    const res = await put("neon");
    expect([res.status, errorMessage(await res.json())]).toEqual([400, "That tier theme doesn't exist."]);
    expect((await put("classic", "theme", "x")).status).toBe(404);
    expect(await getStore().getSetting("tierTheme")).toBeUndefined();
  });

  it("words a finished run's share text in the saved preset", async () => {
    const play = async (player: string) => {
      const now = Date.now();
      const { runId } = await startRun({ playerId: player, ip: "1.1.1.1", now });
      let t = now;
      // every prompt ran out: enough to finish a run
      const run = (await getStore().getRun(runId))!;
      for (const slot of run.slots) slot.status = "timeout";
      await getStore().saveRun(run);
      return (await finishRun(runId, now)).share;
    };
    await publishNewDive(await firstSeven());
    expect(await play("player-000001")).toContain("Report card");
    await put("classic");
    expect(await play("player-000002")).not.toContain("Report card");
  });
});
