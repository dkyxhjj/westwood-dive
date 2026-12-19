import fs from "node:fs";
import path from "node:path";
import { SEED_PROMPTS } from "@/content/prompts";
import { stampRankTiers } from "../scoring";
import type { Answer, Daily, FinalCounts, Prompt, Report, ReportStatus, Run, Submission, UnmatchedInput } from "../types";
import type { Store } from "./types";

interface Data {
  prompts: Record<string, Prompt>;
  dailies: Record<string, Daily>;
  runs: Record<string, Run>;
  played: Record<string, true>;
  counts: Record<string, { counts: Record<string, number>; total: number }>;
  submissions: Submission[];
  finals: Record<string, FinalCounts>;
  unmatched: Record<string, UnmatchedInput>;
  reports: Record<string, Report>;
  tallied: Record<string, true>;
  totals: Record<string, number>;
}

function empty(): Data {
  const prompts: Record<string, Prompt> = {};
  for (const p of SEED_PROMPTS) prompts[p.id] = stampRankTiers(structuredClone(p));
  return { prompts, dailies: {}, runs: {}, played: {}, counts: {}, submissions: [], finals: {}, unmatched: {}, reports: {}, tallied: {}, totals: {} };
}

/** Brings a prompt saved by an earlier version up to date. Hand-set tiers are kept. */
export function upgrade(p: Prompt): Prompt {
  const { alpha: _a, uniformPrior: _u, ...rest } = p as Prompt & { alpha?: number; uniformPrior?: boolean };
  const answers = rest.answers.map((old) => {
    // defaultTier came from the old share thresholds; rankTier replaces it.
    const { defaultTier: _d, ...a } = old as Answer & { defaultTier?: string };
    if ((a.tier as string) === "Obvious") a.tier = "Common";
    return { ...a, prior: a.prior ?? 1 };
  });
  return stampRankTiers({ ...rest, answers });
}

/**
 * Local store for development and demos: everything in memory, saved to a JSON file
 * (data/db.json) when WD_STORE is "file". Not suitable for serverless hosting, where each
 * instance has its own memory; swap in the Postgres + Redis store for that.
 */
export class LocalStore implements Store {
  private data: Data;
  private file: string | null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private hits = new Map<string, number[]>();

  constructor(file: string | null) {
    this.file = file;
    this.data = empty();
    if (file && fs.existsSync(file)) {
      try {
        const loaded = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Data>;
        this.data = { ...empty(), ...loaded, prompts: { ...empty().prompts, ...(loaded.prompts ?? {}) } };
        for (const [id, p] of Object.entries(this.data.prompts)) this.data.prompts[id] = upgrade(p);
        // a file from before the counter: count what already finished
        if (!loaded.tallied) for (const r of Object.values(this.data.runs)) if (r.finishedAt) this.tally(r.id, r.date);
        this.persist(); // save the upgraded prompts straight away
      } catch (e) {
        console.error("[store] could not read", file, e);
      }
    }
  }

  private persist() {
    if (!this.file) return;
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        fs.mkdirSync(path.dirname(this.file!), { recursive: true });
        const tmp = `${this.file}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(this.data));
        fs.renameSync(tmp, this.file!);
      } catch (e) {
        console.error("[store] could not save", e);
      }
    }, 200);
  }

  async listPrompts() {
    return Object.values(this.data.prompts);
  }
  async getPrompt(id: string) {
    return this.data.prompts[id];
  }
  async savePrompt(p: Prompt) {
    this.data.prompts[p.id] = stampRankTiers(p);
    this.persist();
  }

  async getDaily(date: string) {
    return this.data.dailies[date];
  }
  async saveDaily(d: Daily) {
    this.data.dailies[d.date] = d;
    this.persist();
  }
  async listDailies() {
    return Object.values(this.data.dailies).sort((a, b) => a.date.localeCompare(b.date));
  }

  async deleteDaily(date: string) {
    delete this.data.dailies[date];
    this.persist();
  }

  async listRuns(date: string) {
    return Object.values(this.data.runs).filter((r) => r.date === date);
  }
  async listRunDates() {
    return [...new Set(Object.values(this.data.runs).map((r) => r.date))];
  }
  private tally(runId: string, date: string) {
    if (this.data.tallied[runId]) return;
    this.data.tallied[runId] = true;
    for (const key of ["all", date]) this.data.totals[key] = (this.data.totals[key] ?? 0) + 1;
    this.persist();
  }
  async countFinishedRun(runId: string, date: string) {
    this.tally(runId, date);
  }
  async getRunTotals(keys: string[]) {
    return Object.fromEntries(keys.map((k) => [k, this.data.totals[k] ?? 0]));
  }

  async getRun(id: string) {
    return this.data.runs[id];
  }
  async saveRun(r: Run) {
    this.data.runs[r.id] = r;
    this.persist();
  }
  async countPlayerRuns(playerId: string) {
    return Object.values(this.data.runs).filter((r) => r.playerId === playerId && r.counted && r.finishedAt).length;
  }
  async scoreStats(date: string, version: number) {
    const runs = Object.values(this.data.runs).filter((r) => r.date === date && (r.version ?? 1) === version && r.counted && r.finishedAt);
    return { count: runs.length, total: runs.reduce((sum, r) => sum + r.totalScore, 0) };
  }
  async claimCountedRun(date: string, playerId: string) {
    const k = `${date}:${playerId}`;
    if (this.data.played[k]) return false;
    this.data.played[k] = true;
    this.persist();
    return true;
  }

  async incrementCount(date: string, promptId: string, answerId: string) {
    const k = `${date}:${promptId}`;
    const c = (this.data.counts[k] ??= { counts: {}, total: 0 });
    c.counts[answerId] = (c.counts[answerId] ?? 0) + 1;
    c.total += 1;
    this.persist();
    return { count: c.counts[answerId], total: c.total };
  }
  async getCounts(date: string, promptId: string) {
    const c = this.data.counts[`${date}:${promptId}`];
    return c ? { counts: { ...c.counts }, total: c.total } : { counts: {}, total: 0 };
  }

  async answerScored(promptId: string, answerId: string) {
    return this.data.submissions.some((s) => s.promptId === promptId && s.answerId === answerId && s.points > 0);
  }
  async addSubmission(s: Submission) {
    this.data.submissions.push(s);
    this.persist();
  }
  async saveFinal(f: FinalCounts) {
    this.data.finals[`${f.date}:${f.promptId}`] = f;
    this.persist();
  }
  async getFinal(date: string, promptId: string) {
    return this.data.finals[`${date}:${promptId}`];
  }

  async logUnmatched(date: string, promptId: string, normalized: string, example: string) {
    const id = `${date}:${promptId}:${normalized}`;
    const u = (this.data.unmatched[id] ??= { id, date, promptId, normalized, example, count: 0, resolved: false });
    u.count += 1;
    this.persist();
  }
  async listUnmatched() {
    return Object.values(this.data.unmatched);
  }
  async resolveUnmatched(id: string) {
    const u = this.data.unmatched[id];
    if (u) u.resolved = true;
    this.persist();
  }

  async addReport(r: Report) {
    if (Object.values(this.data.reports).some((x) => x.runId === r.runId && x.promptId === r.promptId)) return false;
    this.data.reports[r.id] = r;
    this.persist();
    return true;
  }
  async listReports() {
    return Object.values(this.data.reports);
  }
  async setReportStatus(ids: string[], status: ReportStatus) {
    for (const id of ids) if (this.data.reports[id]) this.data.reports[id].status = status;
    this.persist();
  }

  async rateLimit(key: string, limit: number, windowMs: number) {
    const now = Date.now();
    const arr = (this.hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (arr.length >= limit) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(now);
    this.hits.set(key, arr);
    return true;
  }
}
