import type { Daily, FinalCounts, Prompt, Report, ReportStatus, Run, Submission, UnmatchedInput } from "../types";

/**
 * Storage interface. The MVP ships a local implementation (memory + JSON file).
 * A Postgres (Drizzle) + Redis implementation can replace it without touching game logic:
 * content/schedule/runs/submissions/finals map to Postgres tables, counts/played/rate limits to Redis.
 */
export interface Store {
  // Content
  listPrompts(): Promise<Prompt[]>;
  getPrompt(id: string): Promise<Prompt | undefined>;
  savePrompt(p: Prompt): Promise<void>;

  // Schedule
  getDaily(date: string): Promise<Daily | undefined>;
  saveDaily(d: Daily): Promise<void>;
  /** Every published dive, oldest first. */
  listDailies(): Promise<Daily[]>;
  deleteDaily(date: string): Promise<void>;

  // Runs
  getRun(id: string): Promise<Run | undefined>;
  saveRun(r: Run): Promise<void>;
  /** Every run started on this date, whatever the dive version. */
  listRuns(date: string): Promise<Run[]>;
  /** The dates that have at least one run. */
  listRunDates(): Promise<string[]>;
  /** Marks a counted run for this player today. Returns true only the first time. */
  claimCountedRun(date: string, playerId: string): Promise<boolean>;

  // Finished-run counters, so nothing has to scan the runs
  /** Adds a finished run to the all-time count and its date's count. Safe to repeat: a run counts once. */
  countFinishedRun(runId: string, date: string): Promise<void>;
  /** Keys are "all" or a date; a key with no runs is 0. */
  getRunTotals(keys: string[]): Promise<Record<string, number>>;

  // For counted runs, live counts and finals, `date` is an edition key (see editionKey): store it as text.

  /** Finished counted runs by one player, ever. */
  countPlayerRuns(playerId: string): Promise<number>;
  /** How many counted runs of this dive version have finished, and their scores added up. */
  scoreStats(date: string, version: number): Promise<{ count: number; total: number }>;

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

  // Player reports of missed answers
  /** Returns false, saving nothing, if this run already reported this prompt. */
  addReport(r: Report): Promise<boolean>;
  listReports(): Promise<Report[]>;
  setReportStatus(ids: string[], status: ReportStatus): Promise<void>;

  // Rate limiting: returns true if allowed
  rateLimit(key: string, limit: number, windowMs: number): Promise<boolean>;
}
