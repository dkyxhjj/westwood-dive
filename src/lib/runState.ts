/** How a run and its prompts turned out, read from what's saved. Changes nothing. */
import { GRACE_MS } from "./time";
import type { PromptSlot, Run } from "./types";

/** An unfinished run this long past its last clock has been left. */
export const IDLE_MS = 5 * 60_000;

/** "miss" ran out after something was turned down; "timeout" ran out with nothing typed. */
export type SlotOutcome = "answered" | "miss" | "timeout" | "unreached";

export function slotOutcome(slot: PromptSlot, now: number): SlotOutcome {
  if (slot.status === "answered") return "answered";
  const expired = slot.status === "open" && slot.deadline !== undefined && now > slot.deadline + GRACE_MS;
  if (slot.status !== "timeout" && !expired) return "unreached";
  return slot.rejected === undefined ? "timeout" : "miss";
}

export const isDone = (run: Run, now: number) => run.finishedAt !== undefined || run.slots.every((s) => slotOutcome(s, now) !== "unreached");

export const isActive = (run: Run, now: number) => Math.max(run.startedAt, ...run.slots.map((s) => s.deadline ?? 0)) >= now - IDLE_MS;

export type RunStatus = "finished" | "quit" | "in_progress";

export const runStatus = (run: Run, now: number): RunStatus => (isDone(run, now) ? "finished" : isActive(run, now) ? "in_progress" : "quit");
