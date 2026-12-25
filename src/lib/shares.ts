/**
 * Share taps, counted per dive so the admin can see whether roasts raise sharing. The browser
 * sends each kind once a dive (`first` only for its first Share of either kind); the server
 * files it under the current dive, never a dive number from the browser. It counts the tap: a
 * browser can't tell whether anything was really posted.
 */
import { GameError } from "./errors";
import { currentDive } from "./game";
import { getStore } from "./store";

export const SHARE_KINDS = ["result", "roast"] as const;
export type ShareKind = (typeof SHARE_KINDS)[number];

/** The counters' keys in the run totals table: their own prefix, so no run count moves. */
export const shareKeys = (dive: string) => ({ any: `share:any:${dive}`, result: `share:result:${dive}`, roast: `share:roast:${dive}` });

export async function countShare(input: unknown): Promise<{ ok: true }> {
  const { kind, first } = (input ?? {}) as { kind?: unknown; first?: unknown };
  if (!SHARE_KINDS.includes(kind as ShareKind) || typeof first !== "boolean") throw new GameError("bad_body");
  const dive = await currentDive();
  if (!dive) return { ok: true };
  const keys = shareKeys(dive.date);
  await getStore().bumpTotals(first ? [keys[kind as ShareKind], keys.any] : [keys[kind as ShareKind]]);
  return { ok: true };
}
