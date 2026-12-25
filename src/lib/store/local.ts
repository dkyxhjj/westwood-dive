import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { SEED_PROMPTS } from "@/content/prompts";
import { afterMiss, isActive, isDone, reached, slotOutcome } from "../runState";
import { stampRankTiers } from "../scoring";
import { playerTag } from "../security";
import type { ScheduledDive, Answer, Daily, FinalCounts, Prompt, Rating, Report, ReportStatus, PromptSlot, ReviewMark, Run, Submission, UnmatchedInput } from "../types";
import type { PromptOverwrite, PromptRemoval, PromptUsage, Referral, ReferralStats, RunGroup, RunPage, SlotGroup, Store } from "./types";

interface Data {
  prompts: Record<string, Prompt>;
  /** Ids of deleted prompts, so a seed prompt deleted by the admin isn't brought back on load. */
  deletedPrompts: Record<string, true>;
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
  marks: Record<string, ReviewMark>;
  ratings: Record<string, Rating>;
  /** Queued dives, by number. */
  queue: ScheduledDive[];
  queueVersion: number;
  adminEpoch: number;
  settings: Record<string, string>;
  /** Referral codes by code. */
  referralCodes: Record<string, { playerId: string; createdAt: number }>;
  /** By invited player. */
  referrals: Record<string, Referral>;
  referralOpens: Record<string, number>;
  reportColors: Record<string, { color: string; announced: string }>;
}

function empty(): Data {
  const prompts: Record<string, Prompt> = {};
  for (const p of SEED_PROMPTS) prompts[p.id] = stampRankTiers(structuredClone(p));
  return { prompts, deletedPrompts: {}, dailies: {}, runs: {}, played: {}, counts: {}, submissions: [], finals: {}, unmatched: {}, reports: {}, tallied: {}, totals: {}, marks: {}, ratings: {}, queue: [], queueVersion: 0, adminEpoch: 0, settings: {}, referralCodes: {}, referrals: {}, referralOpens: {}, reportColors: {} };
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
        const { scheduled, ...loaded } = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Data> & { scheduled?: ScheduledDive | null };
        this.data = { ...empty(), ...loaded, prompts: { ...empty().prompts, ...(loaded.prompts ?? {}) } };
        // saved when there could only be one scheduled dive: it is the first in the queue
        if (scheduled && !loaded.queue) this.data.queue = [scheduled];
        for (const id of Object.keys(this.data.deletedPrompts)) delete this.data.prompts[id];
        for (const [id, p] of Object.entries(this.data.prompts)) this.data.prompts[id] = upgrade(p);
        // runs saved before every run was counted (a run counts once, so this is safe to repeat)
        for (const r of Object.values(this.data.runs)) this.tally(r.id, r.date);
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
    return Object.hasOwn(this.data.prompts, id) ? this.data.prompts[id] : undefined;
  }
  async savePrompt(p: Prompt) {
    this.data.prompts[p.id] = stampRankTiers(p);
    delete this.data.deletedPrompts[p.id];
    this.persist();
  }

  async setLastUsed(id: string, on: string | undefined) {
    const p = await this.getPrompt(id);
    if (!p) return;
    const { lastUsedOn: _, ...rest } = p;
    this.data.prompts[id] = on === undefined ? rest : { ...rest, lastUsedOn: on };
    this.persist();
  }

  async promptUsage(id: string) {
    return this.usageOf(id);
  }
  private usageOf(id: string): PromptUsage {
    const dailies = Object.values(this.data.dailies);
    const live = dailies.reduce<Daily | undefined>((a, d) => (!a || d.puzzleNumber > a.puzzleNumber ? d : a), undefined);
    const s = this.data.queue.find((q) => q.promptIds.includes(id));
    const blockedBy = live?.promptIds.includes(id)
      ? { puzzleNumber: live.puzzleNumber, at: live.publishedAt, scheduled: false }
      : s
        ? { puzzleNumber: s.puzzleNumber, at: s.at, scheduled: true }
        : null;
    const dives = dailies.filter((d) => d.promptIds.includes(id)).length;
    const used = dives > 0 || Object.values(this.data.runs).some((r) => r.slots.some((x) => x.promptId === id));
    return { found: Object.hasOwn(this.data.prompts, id), used, dives, blockedBy };
  }
  async removePrompt(id: string, now: number) {
    // nothing is awaited between the check and the change
    const usage = this.usageOf(id);
    let result: PromptRemoval = "blocked";
    if (!usage.found) result = "not_found";
    else if (usage.blockedBy) result = "blocked";
    else if (usage.used) {
      const p = this.data.prompts[id];
      this.data.prompts[id] = { ...p, archivedAt: p.archivedAt ?? now };
      result = "archived";
    } else {
      delete this.data.prompts[id];
      this.data.deletedPrompts[id] = true;
      result = "deleted";
    }
    this.persist();
    return { result, usage };
  }
  private stampOf(id: string) {
    return Object.hasOwn(this.data.prompts, id) ? createHash("md5").update(JSON.stringify(this.data.prompts[id])).digest("hex") : undefined;
  }
  async promptStamp(id: string) {
    return this.stampOf(id);
  }
  async overwritePrompt(p: Prompt, stamp: string): Promise<{ result: PromptOverwrite; live?: number }> {
    // nothing is awaited between the checks and the change
    const now = this.stampOf(p.id);
    if (now === undefined) return { result: "not_found" };
    if (now !== stamp) return { result: "stale" };
    if (this.data.prompts[p.id].archivedAt) return { result: "archived" };
    const blocked = this.usageOf(p.id).blockedBy;
    if (blocked && !blocked.scheduled) return { result: "live", live: blocked.puzzleNumber };
    this.data.prompts[p.id] = stampRankTiers(p);
    this.persist();
    return { result: "saved" };
  }
  async restorePrompt(id: string) {
    const p = this.data.prompts[id];
    if (!p?.archivedAt) return false;
    const { archivedAt: _, ...rest } = p;
    this.data.prompts[id] = rest;
    this.persist();
    return true;
  }

  async getDaily(date: string) {
    return this.data.dailies[date];
  }
  async saveDaily(d: Daily) {
    this.data.dailies[d.date] = d;
    this.persist();
  }
  async listDailies() {
    return Object.values(this.data.dailies).sort((a, b) => a.puzzleNumber - b.puzzleNumber);
  }

  async getQueue() {
    return { dives: structuredClone(this.data.queue), version: this.data.queueVersion };
  }
  async saveQueue(version: number, live: number, dives: ScheduledDive[]) {
    // nothing is awaited between the checks and the change
    if (version !== this.data.queueVersion) return false;
    const newest = Object.values(this.data.dailies).reduce((n, d) => Math.max(n, d.puzzleNumber), 0);
    if (newest !== live) return false;
    const ok = (id: string) => Object.hasOwn(this.data.prompts, id) && this.data.prompts[id].status === "approved" && !this.data.prompts[id].archivedAt;
    if (!dives.every((d) => d.promptIds.every(ok))) return false;
    this.data.queue = structuredClone(dives).sort((a, b) => a.puzzleNumber - b.puzzleNumber);
    this.data.queueVersion++;
    this.persist();
    return true;
  }
  async publishScheduled(now: number, first?: number) {
    // nothing is awaited between the check and the change
    const q = this.data.queue;
    const due = first === undefined ? q.filter((s) => s.at <= now) : q[0]?.puzzleNumber === first ? [q[0]] : [];
    if (due.length === 0) return [];
    this.data.queue = q.filter((s) => !due.includes(s));
    this.data.queueVersion++;
    const published: Daily[] = [];
    for (const s of due) {
      const daily: Daily = { date: `dive-${s.puzzleNumber}`, puzzleNumber: s.puzzleNumber, promptIds: s.promptIds, publishedAt: first === undefined ? s.at : now };
      if (this.data.dailies[daily.date]) continue;
      this.data.dailies[daily.date] = daily;
      published.push(daily);
    }
    this.persist();
    return published;
  }

  async listRuns(date: string) {
    return Object.values(this.data.runs).filter((r) => r.date === date);
  }
  private tally(runId: string, date: string) {
    if (this.data.tallied[runId]) return;
    this.data.tallied[runId] = true;
    for (const key of ["all", date]) this.data.totals[key] = (this.data.totals[key] ?? 0) + 1;
    this.persist();
  }
  async countRun(runId: string, date: string) {
    this.tally(runId, date);
  }
  async getRunTotals(keys: string[]) {
    return Object.fromEntries(keys.map((k) => [k, this.data.totals[k] ?? 0]));
  }

  // Copies in and out, as a database gives: otherwise two requests would change one shared object.
  async getRun(id: string) {
    return Object.hasOwn(this.data.runs, id) ? structuredClone(this.data.runs[id]) : undefined;
  }
  async saveRun(r: Run) {
    this.data.runs[r.id] = structuredClone(r);
    this.persist();
  }
  async saveRunIf(r: Run, was: PromptSlot["status"][]) {
    // nothing is awaited between the check and the change
    const stored = this.data.runs[r.id];
    if (!stored || stored.quitAt !== undefined || stored.slots.length !== was.length || stored.slots.some((s, i) => s.status !== was[i])) return false;
    this.data.runs[r.id] = structuredClone(r);
    this.persist();
    return true;
  }
  async touchRun(id: string, at: number) {
    const run = this.data.runs[id];
    if (run) run.lastSeenAt = at;
    this.persist();
  }
  async scoreRank(date: string, version: number, score: number) {
    const runs = this.version(date, version).filter((r) => r.counted && r.finishedAt);
    return { count: runs.length, lower: runs.filter((r) => r.totalScore < score).length };
  }
  async countPlayerRuns(playerId: string) {
    return Object.values(this.data.runs).filter((r) => r.playerId === playerId && r.counted && r.finishedAt).length;
  }
  async scoreStats(date: string, version: number) {
    const runs = Object.values(this.data.runs).filter((r) => r.date === date && (r.version ?? 1) === version && r.counted && r.finishedAt);
    return { count: runs.length, total: runs.reduce((sum, r) => sum + r.totalScore, 0) };
  }
  private version(date: string, version: number) {
    return Object.values(this.data.runs).filter((r) => r.date === date && (r.version ?? 1) === version);
  }
  async diveRunGroups(date: string, version: number, now: number) {
    const runs = this.version(date, version);
    const groups = new Map<string, RunGroup>();
    for (const r of runs) {
      const g = {
        counted: r.counted,
        done: isDone(r),
        quit: r.quitAt !== undefined && !r.finishedAt,
        active: isActive(r, now),
        score: r.totalScore,
        reached: reached(r),
        afterMiss: afterMiss(r),
      };
      const key = JSON.stringify(g);
      groups.set(key, { ...g, runs: (groups.get(key)?.runs ?? 0) + 1 });
    }
    return { groups: [...groups.values()], players: new Set(runs.map((r) => r.playerId)).size };
  }
  async cameBack(before: string, date: string) {
    const players = (id: string) => new Set(Object.values(this.data.runs).filter((r) => r.date === id).map((r) => r.playerId));
    const was = players(before);
    const now = players(date);
    return { before: was.size, back: [...was].filter((p) => now.has(p)).length };
  }
  async diveReturns(dives: { date: string; before: string | null }[]) {
    const wanted = new Set(dives.flatMap((d) => (d.before === null ? [d.date] : [d.date, d.before])));
    const players = new Map<string, Set<string>>();
    for (const r of Object.values(this.data.runs)) if (wanted.has(r.date)) players.set(r.date, (players.get(r.date) ?? new Set()).add(r.playerId));
    return dives.map(({ date, before }) => {
      const now = players.get(date) ?? new Set<string>();
      const was = before === null ? null : (players.get(before) ?? new Set<string>());
      return { players: now.size, back: was && [...now].filter((p) => was.has(p)).length };
    });
  }
  async diveSlotGroups(date: string, version: number, now: number) {
    const groups = new Map<string, SlotGroup>();
    for (const r of this.version(date, version)) {
      if (!r.counted) continue;
      for (const s of r.slots) {
        const g = { promptId: s.promptId, outcome: slotOutcome(s, now, r.quitAt !== undefined), answerId: s.answerId ?? null, tier: s.tier ?? null };
        const key = JSON.stringify(g);
        const was = groups.get(key);
        groups.set(key, { ...g, runs: (was?.runs ?? 0) + 1, points: (was?.points ?? 0) + (s.points ?? 0) });
      }
    }
    return [...groups.values()];
  }
  async pageRuns(date: string, { countedOnly, tag, limit, offset }: RunPage) {
    const runs = Object.values(this.data.runs)
      .filter((r) => r.date === date && (!countedOnly || r.counted) && (!tag || playerTag(r.playerId).startsWith(tag)))
      .sort((a, b) => b.startedAt - a.startedAt || (a.id < b.id ? 1 : -1));
    return { runs: runs.slice(offset, offset + limit), total: runs.length };
  }
  async listPlayerRuns(playerId: string) {
    return Object.values(this.data.runs).filter((r) => r.playerId === playerId);
  }
  async runSubmissions(runIds: string[]) {
    const wanted = new Set(runIds);
    return this.data.submissions.filter((s) => wanted.has(s.runId)).sort((a, b) => a.submittedAt - b.submittedAt);
  }
  async rejectedInputs(date: string, version: number, promptId: string) {
    const counted = new Set(this.version(date, version).filter((r) => r.counted).map((r) => r.id));
    return this.data.submissions.filter((s) => s.promptId === promptId && s.answerId === null && counted.has(s.runId)).map((s) => ({ runId: s.runId, text: s.rawText }));
  }
  async claimCountedRun(date: string, playerId: string) {
    const k = `${date}:${playerId}`;
    if (this.data.played[k]) return false;
    this.data.played[k] = true;
    this.persist();
    return true;
  }
  async releaseCountedRun(date: string, playerId: string) {
    delete this.data.played[`${date}:${playerId}`];
    this.persist();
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

  async unresolveUnmatched(id: string) {
    const u = this.data.unmatched[id];
    if (u) u.resolved = false;
    this.persist();
  }
  async listRejected() {
    return this.data.submissions.flatMap((s) => {
      const run = this.data.runs[s.runId];
      return s.answerId === null && run ? [{ date: s.date, promptId: s.promptId, runId: s.runId, playerId: run.playerId, text: s.rawText, at: s.submittedAt }] : [];
    });
  }
  async listReviewMarks() {
    return Object.values(this.data.marks);
  }
  async saveReviewMarks(marks: ReviewMark[]) {
    for (const m of marks) this.data.marks[m.id] = m;
    this.persist();
  }
  async deleteReviewMark(id: string) {
    delete this.data.marks[id];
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

  async saveRating(r: Rating) {
    this.data.ratings[r.id] = { ...this.data.ratings[r.id], ...r };
    this.persist();
  }
  async getRating(id: string) {
    return this.data.ratings[id];
  }
  async listRatings(puzzleNumber: number) {
    return Object.values(this.data.ratings).filter((r) => r.puzzleNumber === puzzleNumber);
  }

  async referralCodeOf(playerId: string) {
    return Object.entries(this.data.referralCodes).find(([, c]) => c.playerId === playerId)?.[0];
  }
  async addReferralCode(playerId: string, code: string, now: number) {
    const mine = Object.entries(this.data.referralCodes).find(([, c]) => c.playerId === playerId)?.[0];
    if (mine) return mine;
    if (Object.hasOwn(this.data.referralCodes, code)) return undefined;
    this.data.referralCodes[code] = { playerId, createdAt: now };
    this.persist();
    return code;
  }
  async referralCodeOwner(code: string) {
    return Object.hasOwn(this.data.referralCodes, code) ? this.data.referralCodes[code].playerId : undefined;
  }
  async countReferralOpen(code: string) {
    this.data.referralOpens[code] = (this.data.referralOpens[code] ?? 0) + 1;
    this.persist();
  }
  async openReferral(r: Pick<Referral, "inviteeId" | "referrerId" | "code" | "openedAt">, staleBefore: number) {
    // nothing is awaited between the check and the change
    if (r.inviteeId === r.referrerId) return false;
    const had = this.data.referrals[r.inviteeId];
    if (had && (had.countedAt !== undefined || had.openedAt >= staleBefore)) return false;
    this.data.referrals[r.inviteeId] = { ...r };
    this.persist();
    return true;
  }
  async creditReferral(inviteeId: string, run: { id: string; startedAt: number; finishedAt: number }, ttl: number) {
    const r = this.data.referrals[inviteeId];
    if (!r || r.countedAt !== undefined || r.openedAt > run.startedAt || run.finishedAt > r.openedAt + ttl) return undefined;
    this.data.referrals[inviteeId] = { ...r, countedAt: run.finishedAt, runId: run.id };
    this.persist();
    return r.referrerId;
  }
  async getReferral(inviteeId: string) {
    return this.data.referrals[inviteeId];
  }
  async countReferrals(referrerId: string) {
    return Object.values(this.data.referrals).filter((r) => r.referrerId === referrerId && r.countedAt !== undefined).length;
  }

  async getReportColor(playerId: string) {
    return this.data.reportColors[playerId];
  }
  async saveReportColor(playerId: string, color: string) {
    this.data.reportColors[playerId] = { announced: this.data.reportColors[playerId]?.announced ?? "", color };
    this.persist();
  }
  async announceColor(playerId: string, newest: string) {
    if (this.data.reportColors[playerId]?.announced === newest) return false;
    this.data.reportColors[playerId] = { color: newest, announced: newest };
    this.persist();
    return true;
  }
  async referralStats(): Promise<ReferralStats> {
    const runs = Object.values(this.data.runs);
    const counted = Object.values(this.data.referrals).filter((r) => r.countedAt !== undefined);
    const ref = counted.map((r) => ({ invitee: r.inviteeId, n: this.data.runs[r.runId!]?.puzzleNumber })).filter((r) => r.n !== undefined);
    const launch = Math.min(...Object.values(this.data.referralCodes).map((c) => c.createdAt));
    const firsts = new Map<string, number>();
    for (const r of runs) if (r.counted && r.finishedAt !== undefined) firsts.set(r.playerId, Math.min(firsts.get(r.playerId) ?? Infinity, r.startedAt));
    const latest = Math.max(0, ...Object.values(this.data.dailies).map((d) => d.puzzleNumber));
    const codes = Object.keys(this.data.referralCodes).map((code) => ({
      code,
      opens: this.data.referralOpens[code] ?? 0,
      joined: counted.filter((r) => r.code === code).length,
    }));
    return {
      opens: Object.values(this.data.referralOpens).reduce((a, b) => a + b, 0),
      joined: ref.length,
      newPlayers: [...firsts.values()].filter((s) => s >= launch).length,
      canReturn: ref.filter((r) => r.n! < latest).length,
      returned: ref.filter((r) => runs.some((x) => x.playerId === r.invitee && x.puzzleNumber === r.n! + 1)).length,
      top: codes
        .filter((c) => c.opens > 0 || c.joined > 0)
        .sort((a, b) => b.joined - a.joined || b.opens - a.opens || (a.code < b.code ? -1 : 1))
        .slice(0, 10),
    };
  }

  async getSetting(key: string) {
    return Object.hasOwn(this.data.settings, key) ? this.data.settings[key] : undefined;
  }
  async setSetting(key: string, value: string) {
    this.data.settings[key] = value;
    this.persist();
  }

  async getAdminEpoch() {
    return this.data.adminEpoch;
  }
  async bumpAdminEpoch() {
    this.data.adminEpoch += 1;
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
