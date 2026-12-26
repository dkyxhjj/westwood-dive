import type { SlotOutcome } from "../runState";
import type { ScheduledDive, Daily, FinalCounts, Prompt, Rating, PromptSlot, Report, ReportStatus, ReviewMark, Run, Submission, TierName, UnmatchedInput } from "../types";

/** What the Schedule tab needs of a prompt. */
export interface PromptHead extends Pick<Prompt, "id" | "text" | "category" | "status" | "completeSet" | "archivedAt"> {
  answers: number;
}

export interface RejectedInput {
  date: string;
  promptId: string;
  runId: string;
  playerId: string;
  text: string;
  at: number;
}

/** Runs of one dive version that share these facts, and how many there are. */
export interface RunGroup {
  counted: boolean;
  done: boolean;
  /** The player pressed Quit. */
  quit: boolean;
  /** Recently enough seen that an unfinished run may still be going. */
  active: boolean;
  score: number;
  /** Prompts shown. */
  reached: number;
  afterMiss: boolean;
  runs: number;
}

/** Counted runs' prompts that turned out the same way. */
export interface SlotGroup {
  promptId: string;
  outcome: SlotOutcome;
  answerId: string | null;
  tier: TierName | null;
  runs: number;
  points: number;
}

/** A dive that uses a prompt, so it can't be deleted: the live dive or a queued one (the first that has it). */
export interface BlockingDive {
  puzzleNumber: number;
  /** When it went live, or goes live if scheduled (ms epoch). */
  at: number;
  scheduled: boolean;
}

/**
 * What deleting a prompt does. Never in a dive or a run: it goes, answers and all. Played before:
 * archived. In the live dive or any queued one: refused.
 */
export interface PromptUsage {
  found: boolean;
  /** Any published dive or any run (a replaced version's included) has had it. */
  used: boolean;
  /** Published dives it has been in. */
  dives: number;
  blockedBy: BlockingDive | null;
}

export type PromptRemoval = "deleted" | "archived" | "blocked" | "not_found";

export type PromptOverwrite = "saved" | "stale" | "archived" | "live" | "not_found";

/** An invited player and who invited them (see referrals.ts). */
export interface Referral {
  inviteeId: string;
  referrerId: string;
  code: string;
  openedAt: number;
  /** When it counted: the invited player finished a counted dive in time. */
  countedAt?: number;
  runId?: string;
}

export interface ReferralStats {
  /** Times a real code's link was opened. */
  opens: number;
  /** Invited players who finished a counted dive. */
  joined: number;
  /** Players whose first finished counted run came after the first code was made. */
  newPlayers: number;
  /** Joined players whose next dive is out, and of them those who played it. */
  canReturn: number;
  returned: number;
  /** Most joined first, then most opened; at most 10, only codes that were opened or brought someone. */
  top: { code: string; opens: number; joined: number }[];
}

export interface RunPage {
  countedOnly: boolean;
  /** The start of a player tag (see playerTag); "" for everyone. */
  tag: string;
  limit: number;
  offset: number;
}

/**
 * Storage interface. The MVP ships a local implementation (memory + JSON file).
 * A Postgres (Drizzle) + Redis implementation can replace it without touching game logic:
 * content/schedule/runs/submissions/finals map to Postgres tables, counts/played/rate limits to Redis.
 */
export interface Store {
  // Content
  listPrompts(): Promise<Prompt[]>;
  /** Every prompt without its answers, only how many still count. */
  listPromptHeads(): Promise<PromptHead[]>;
  getPrompt(id: string): Promise<Prompt | undefined>;
  savePrompt(p: Prompt): Promise<void>;
  /** Sets (or clears) lastUsedOn and nothing else, so it can't undo an admin's edit. A prompt that is gone stays gone. */
  setLastUsed(id: string, on: string | undefined): Promise<void>;
  promptUsage(id: string): Promise<PromptUsage>;
  /**
   * In one step, so nothing can start using it in between: checks the prompt's usage, then deletes
   * it, archives it (archivedAt = now, kept if already set) or refuses, as PromptUsage says.
   */
  removePrompt(id: string, now: number): Promise<{ result: PromptRemoval; usage: PromptUsage }>;
  /** Clears archivedAt. False if it isn't archived. */
  restorePrompt(id: string): Promise<boolean>;
  /** A fingerprint of the prompt as stored (raw, before any upgrade); undefined if there's none. */
  promptStamp(id: string): Promise<string | undefined>;
  /**
   * In one step, for an import that overwrites a prompt: saves `p` over the stored one only if its
   * stamp is still `stamp`, it isn't archived and it isn't in the live (highest-numbered) dive.
   * Checked in that order; `live` is that dive's number.
   */
  overwritePrompt(p: Prompt, stamp: string): Promise<{ result: PromptOverwrite; live?: number }>;

  // Schedule
  getDaily(date: string): Promise<Daily | undefined>;
  saveDaily(d: Daily): Promise<void>;
  /** Every published dive, by number. */
  listDailies(): Promise<Daily[]>;

  // The queue of dives waiting for their time
  /**
   * Queued dives by number (and so by time), read together with the queue's version, which every
   * change to the queue moves on.
   */
  getQueue(): Promise<{ dives: ScheduledDive[]; version: number }>;
  /**
   * In one step: replaces the whole queue with `dives`, only if its version is still `version`, the
   * newest published dive is still number `live` (0 for none) and every prompt in `dives` is
   * approved and not archived. Returns false, changing nothing, otherwise.
   */
  saveQueue(version: number, live: number, dives: ScheduledDive[]): Promise<boolean>;
  /**
   * In one step, so each dive is published once and none is skipped: publishes every queued dive
   * whose time has come, oldest first, each with its own time as publishedAt. With `first`, only
   * that dive instead, now, if it is still the first in the queue. Returns what it published, only
   * to the caller that did so.
   */
  publishScheduled(now: number, first?: number): Promise<Daily[]>;

  // Runs
  getRun(id: string): Promise<Run | undefined>;
  saveRun(r: Run): Promise<void>;
  /**
   * In one step: saves only if the stored run hasn't been quit and its prompts are still in the
   * states `was`, so of two requests that read the same run only one can change a prompt.
   */
  saveRunIf(r: Run, was: PromptSlot["status"][]): Promise<boolean>;
  /** Every run started on this date, whatever the dive version. */
  listRuns(date: string): Promise<Run[]>;
  /** Marks a counted run for this player on this dive. Returns true only the first time. */
  claimCountedRun(date: string, playerId: string): Promise<boolean>;
  /** Gives the claim back, for a run that could not be saved. */
  releaseCountedRun(date: string, playerId: string): Promise<void>;

  /** Sets an unfinished run's lastSeenAt and nothing else. */
  touchRun(id: string, at: number): Promise<void>;

  // Run counters, so nothing has to scan the runs
  /** Adds a run to the all-time count and its date's count. Safe to repeat: a run counts once. */
  countRun(runId: string, date: string): Promise<void>;
  /** Keys are "all" or a date (or another counter's key, such as `share:any:<dive id>`); a key with nothing counted is 0. */
  getRunTotals(keys: string[]): Promise<Record<string, number>>;
  /**
   * Adds 1 to each of these counters, in the same table as the run counts, in one step. Only for
   * counters with their own prefix (such as `share:`): never "all" or a dive id, which are runs.
   */
  bumpTotals(keys: string[]): Promise<void>;

  // For counted runs, live counts and finals, `date` is an edition key (see editionKey): store it as text.

  /** Finished counted runs by one player, ever. */
  countPlayerRuns(playerId: string): Promise<number>;
  /** How many counted runs of this dive version have finished, and their scores added up. */
  scoreStats(date: string, version: number): Promise<{ count: number; total: number }>;

  /** Players who have started a run of this dive version. */
  countPlayers(date: string, version: number): Promise<number>;

  // Admin statistics. `date` is the dive's id; versions are told apart by the runs.
  diveRunGroups(date: string, version: number, now: number): Promise<RunGroup[]>;
  diveSlotGroups(date: string, version: number, now: number): Promise<SlotGroup[]>;
  /** Runs of every version, newest first, and how many match in all. */
  pageRuns(date: string, page: RunPage): Promise<{ runs: Run[]; total: number }>;
  listPlayerRuns(playerId: string): Promise<Run[]>;
  /** What these runs typed, oldest first. */
  runSubmissions(runIds: string[]): Promise<Submission[]>;
  /** What these runs got accepted, oldest first. */
  acceptedInputs(runIds: string[]): Promise<Pick<Submission, "runId" | "promptId" | "rawText">[]>;
  /** Every input turned down on this prompt in a counted run. */
  rejectedInputs(date: string, version: number, promptId: string): Promise<{ runId: string; text: string }[]>;

  /** Finished counted runs of this dive version, and how many scored under `score`. */
  scoreRank(date: string, version: number, score: number): Promise<{ count: number; lower: number }>;

  // Live counts (Redis in production)
  incrementCount(date: string, promptId: string, answerId: string): Promise<{ count: number; total: number }>;
  getCounts(date: string, promptId: string): Promise<{ counts: Record<string, number>; total: number }>;

  // History
  addSubmission(s: Submission): Promise<void>;
  /** Whether anyone has ever been given points for this answer. */
  answerScored(promptId: string, answerId: string): Promise<boolean>;
  saveFinal(f: FinalCounts): Promise<void>;
  getFinal(date: string, promptId: string): Promise<FinalCounts | undefined>;

  // Review queue
  logUnmatched(date: string, promptId: string, normalized: string, example: string): Promise<void>;
  listUnmatched(): Promise<UnmatchedInput[]>;
  resolveUnmatched(id: string): Promise<void>;
  unresolveUnmatched(id: string): Promise<void>;
  /** Every input turned down, with who typed it. */
  listRejected(): Promise<RejectedInput[]>;
  listReviewMarks(): Promise<ReviewMark[]>;
  /** Adds, or replaces the mark with the same id. */
  saveReviewMarks(marks: ReviewMark[]): Promise<void>;
  deleteReviewMark(id: string): Promise<void>;

  // Player reports of missed answers
  /** Returns false, saving nothing, if this run already reported this prompt. */
  addReport(r: Report): Promise<boolean>;
  listReports(): Promise<Report[]>;
  setReportStatus(ids: string[], status: ReportStatus): Promise<void>;

  // Player ratings
  /** Adds, or updates the one with the same id: a field left out keeps its saved value. */
  saveRating(r: Rating): Promise<void>;
  getRating(id: string): Promise<Rating | undefined>;
  listRatings(puzzleNumber: number): Promise<Rating[]>;

  // Referrals. These may throw (a table missing, say): referrals.ts catches, so the game never waits on them.
  referralCodeOf(playerId: string): Promise<string | undefined>;
  /** The player's code: the one they have, or else this one. Undefined if another player has this code. */
  addReferralCode(playerId: string, code: string, now: number): Promise<string | undefined>;
  referralCodeOwner(code: string): Promise<string | undefined>;
  countReferralOpen(code: string): Promise<void>;
  /**
   * In one step: saves the referral unless the player already has one that counted or was opened
   * at or after `staleBefore`. Returns whether it was saved.
   */
  openReferral(r: Pick<Referral, "inviteeId" | "referrerId" | "code" | "openedAt">, staleBefore: number): Promise<boolean>;
  /**
   * In one step: counts the player's referral for this run, if it hasn't counted, was opened by the
   * time the run started and the run finished within `ttl` of that. Returns the referrer if it counted now.
   */
  creditReferral(inviteeId: string, run: { id: string; startedAt: number; finishedAt: number }, ttl: number): Promise<string | undefined>;
  getReferral(inviteeId: string): Promise<Referral | undefined>;
  /** Referrals by this player that counted. */
  countReferrals(referrerId: string): Promise<number>;

  /** The player's report card colour and the newest colour already announced to them. */
  getReportColor(playerId: string): Promise<{ color: string; announced: string } | undefined>;
  saveReportColor(playerId: string, color: string): Promise<void>;
  /**
   * In one step: unless `newest` was already announced, makes it the player's colour and marks it
   * announced. Returns whether it did, so the announcement shows once.
   */
  announceColor(playerId: string, newest: string): Promise<boolean>;
  /** For the admin's referral card. Player ids never leave it: codes only. */
  referralStats(): Promise<ReferralStats>;

  // Settings changed from the admin, as text by key
  getSetting(key: string): Promise<string | undefined>;
  setSetting(key: string, value: string): Promise<void>;

  // Admin sessions: each is signed for one epoch, so raising it signs every one out
  getAdminEpoch(): Promise<number>;
  bumpAdminEpoch(): Promise<void>;

  // Rate limiting: returns true if allowed, at most `limit` in any stretch of `windowMs`
  rateLimit(key: string, limit: number, windowMs: number): Promise<boolean>;
}
