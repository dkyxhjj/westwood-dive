/** How a run and its prompts turned out, read from what's saved. Changes nothing. */
import { GRACE_MS } from "./time";
import type { PromptSlot, Run } from "./types";

/** An unfinished run with no request for this long has been abandoned. */
export const IDLE_MS = 10 * 60_000;

/** "miss" ran out after something was turned down; "timeout" ran out with nothing typed. */
export type SlotOutcome = "answered" | "miss" | "timeout" | "unreached";

/** `quit`: the player pressed Quit, so the prompt they were on didn't run out on them. */
export function slotOutcome(slot: PromptSlot, now: number, quit = false): SlotOutcome {
  if (slot.status === "answered") return "answered";
  if (quit && slot.status === "open") return slot.rejected === undefined ? "unreached" : "miss";
  const expired = slot.status === "open" && slot.deadline !== undefined && now > slot.deadline + GRACE_MS;
  if (slot.status !== "timeout" && !expired) return "unreached";
  return slot.rejected === undefined ? "timeout" : "miss";
}

/** Every prompt was played out. One left open on the last prompt has not finished. */
export const isDone = (run: Run) =>
  run.finishedAt !== undefined || (run.quitAt === undefined && run.slots.every((s) => s.status === "answered" || s.status === "timeout"));

export const isActive = (run: Run, now: number) =>
  (run.lastSeenAt ?? Math.max(run.startedAt, ...run.slots.map((s) => s.deadline ?? 0))) >= now - IDLE_MS;

export type RunStatus = "finished" | "quit" | "abandoned" | "in_progress";

export function runStatus(run: Run, now: number): RunStatus {
  if (isDone(run)) return "finished";
  if (run.quitAt !== undefined) return "quit";
  return isActive(run, now) ? "in_progress" : "abandoned";
}

/** How many prompts were shown. They're released in order, so this is also where a run stopped. */
export const reached = (run: Run) => run.slots.filter((s) => s.status !== "pending").length;

/**
 * Whether a miss or timeout was the last thing that happened: on the prompt where the run stopped,
 * or, if nothing had happened there yet, on the one before.
 */
export function afterMiss(run: Run): boolean {
  const n = reached(run);
  const last = run.slots[n - 1];
  if (!last || last.status === "answered") return false;
  if (last.status === "timeout" || last.rejected !== undefined) return true;
  return n > 1 && run.slots[n - 2].status !== "answered";
}
