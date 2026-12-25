export type PromptStatus = "draft" | "approved" | "retired";
export type AliasKind = "canonical" | "alias" | "abbr" | "typo";

export interface Alias {
  text: string;
  kind: AliasKind;
}

export interface Answer {
  id: string;
  canonical: string;
  aliases: Alias[];
  /** Weight (any positive number) for how often students say this. Only used to rank default tiers. */
  prior: number;
  /** Set by hand (admin or import). Always wins. */
  tier?: TierName;
  /** Bucket from the prior's rank in the prompt, saved once. Missing when all priors are equal. */
  rankTier?: TierName;
  /** Deleted after it had scored: no longer matches or lists, but past results still name it. */
  hidden?: boolean;
}

/** The answers that still count: everything but the hidden ones. */
export const activeAnswers = (prompt: { answers: Answer[] }) => prompt.answers.filter((a) => !a.hidden);

export interface Prompt {
  id: string;
  text: string;
  category: string;
  sourceNote: string;
  sourceUrl?: string;
  asOf: string;
  status: PromptStatus;
  /** Extra filler words stripped for this prompt (on top of the global ones). */
  fillers: string[];
  lastUsedOn?: string;
  answers: Answer[];
  /** Place in the dive rotation (admin). Unset sorts last, ties by id. */
  position?: number;
  /** Every valid answer is listed, so fewer answers are needed to approve it. */
  completeSet?: boolean;
  /** Extra inputs the matching check tries, pasted by the admin. */
  guesses?: Guess[];
  /**
   * ms epoch it was archived: deleted by the admin after it had been in a dive. It stays stored so
   * past runs, reveals and stats read it as before, but is left out of picking and the Prompts list.
   */
  archivedAt?: number;
}

export interface Guess {
  input: string;
  /** Null: must match nothing. */
  answerId: string | null;
}

export interface Rating {
  /** `${puzzleNumber}:${playerHash}`: one per player per dive. */
  id: string;
  puzzleNumber: number;
  playerHash: string;
  /** 1 to 5, or 1 to 10 on a record from before `scale` was set: read it with `fivePoint`. */
  rating: number;
  /** 5 on every rating saved since the scale became 1 to 5; missing means the old 1 to 10. */
  scale?: 5;
  comment?: string;
  at: number;
}

/**
 * A queued dive, waiting for its time. The queue's numbers follow on from the live dive and its
 * times are nightly 9 PM Pacific slots, both in queue order.
 */
export interface ScheduledDive {
  puzzleNumber: number;
  promptIds: string[];
  /** When it goes live, ms UTC. */
  at: number;
}

export type TierName = "Legendary" | "Epic" | "Rare" | "Uncommon" | "Common";

export interface PromptSlot {
  promptId: string;
  /** ms epoch when the prompt was released to the player */
  startedAt?: number;
  deadline?: number;
  status: "pending" | "open" | "answered" | "timeout";
  answerId?: string;
  answerText?: string;
  matchedBy?: "exact" | "fuzzy";
  tier?: TierName;
  points?: number;
  /** Last input the matcher turned down here; prefills the report form. */
  rejected?: string;
}

export interface Run {
  id: string;
  /** The id of the dive being played (see Daily.date). */
  date: string;
  puzzleNumber: number;
  playerId: string;
  ipHash: string;
  counted: boolean;
  startedAt: number;
  finishedAt?: number;
  /** When the player pressed Quit. The run can't be played after. */
  quitAt?: number;
  /** The player's latest request while it was unfinished. */
  lastSeenAt?: number;
  slots: PromptSlot[];
  /** Normalized canonical names used in this run (no reuse within a run). */
  usedKeys: string[];
  totalScore: number;
  /** The dive version this run is playing; unset means 1. */
  version?: number;
}

export interface Daily {
  /**
   * The dive's id, which runs, counts and finals are filed under. Dives published when they were
   * tied to days have their date here; newer ones are `dive-N`.
   */
  date: string;
  puzzleNumber: number;
  promptIds: string[];
  publishedAt: number;
  /** Goes up each time the dive is replaced; unset means 1. */
  version?: number;
}

export interface Submission {
  id: string;
  runId: string;
  date: string;
  promptId: string;
  rawText: string;
  answerId: string | null;
  matchedBy: "exact" | "fuzzy" | null;
  tier: TierName | null;
  points: number;
  counted: boolean;
  submittedAt: number;
}

export interface UnmatchedInput {
  id: string;
  date: string;
  promptId: string;
  normalized: string;
  example: string;
  count: number;
  resolved: boolean;
}

/** A decision about a review queue input. Dismissals are keyed "prompt:input", restores by item. */
export interface ReviewMark {
  id: string;
  kind: "dismissed" | "restored";
  /** Null: dismissed on every prompt. */
  promptId: string | null;
  example: string;
  at: number;
}

export interface FinalCounts {
  date: string;
  promptId: string;
  total: number;
  counts: Record<string, number>;
  finalizedAt: number;
}

export type ReportStatus = "open" | "accepted" | "dismissed";
/** "alias": it should have matched an existing answer. "new_answer": it should be added to the list. */
export type ReportType = "alias" | "new_answer";

/** A player saying an answer should have been accepted. */
export interface Report {
  id: string;
  /** Dive number. */
  puzzleNumber: number;
  runId: string;
  playerId: string;
  promptId: string;
  /** Absent on reports filed before players chose; those are "alias". */
  type?: ReportType;
  /** May be empty on a "new_answer" report. */
  typed: string;
  /** What it should have counted as, or the answer to add. */
  suggested: string;
  note: string;
  createdAt: number;
  status: ReportStatus;
}

/**
 * What a day's counts, finals and "has played" flags are filed under, so each version of a
 * replaced dive starts clean. Version 1 is just the date.
 */
export const editionKey = (date: string, version = 1) => (version > 1 ? `${date}~v${version}` : date);
