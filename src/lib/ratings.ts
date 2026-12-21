/** One 1-5 rating of a dive per player, with an optional comment. Comments are for admins only. */
import { currentDive, GameError, loadRun } from "./game";
import { ratingKey } from "./security";
import { getStore } from "./store";
import type { Rating, Run } from "./types";

export const MAX_RATING = 5;

/** A rating on the 1-5 scale. Ones saved out of 10, before `scale`, show on the nearest point above (8 is 4). */
export const fivePoint = (r: Pick<Rating, "rating" | "scale">) => (r.scale === 5 ? r.rating : Math.ceil(r.rating / 2));

export const MAX_COMMENT_LENGTH = 200;
const RATINGS_PER_MINUTE = 30;

async function finishedRun(runId: string): Promise<Run> {
  const run = await loadRun(runId);
  if (!run.finishedAt) throw new GameError("run_not_finished", 409);
  return run;
}

/** A dive can be rated until the next one is published. */
const isOpen = async (run: Run) => run.puzzleNumber >= ((await currentDive())?.puzzleNumber ?? 0);

const idFor = (run: Run) => `${run.puzzleNumber}:${ratingKey(run.playerId)}`;

/** What the player's buttons need. Never the comment: comments leave the server for admins only. */
export async function ratingState(runId: string) {
  const run = await finishedRun(runId);
  const saved = await getStore().getRating(idFor(run));
  return { open: await isOpen(run), rating: saved ? fivePoint(saved) : null };
}

/** `comment` left out keeps the one already saved. */
export async function submitRating(runId: string, input: Record<string, unknown>, now = Date.now()) {
  const store = getStore();
  const run = await finishedRun(runId);
  if (!(await store.rateLimit(`rating:${run.playerId}`, RATINGS_PER_MINUTE, 60_000))) throw new GameError("rate_limited", 429);
  const { rating, comment } = input;
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > MAX_RATING) throw new GameError("bad_rating");
  if (comment !== undefined && typeof comment !== "string") throw new GameError("bad_body");
  const text = comment?.replace(/\s+/g, " ").trim();
  if (text !== undefined && text.length > MAX_COMMENT_LENGTH) throw new GameError("comment_too_long");
  if (!(await isOpen(run))) throw new GameError("rating_closed", 409);
  await store.saveRating({ id: idFor(run), puzzleNumber: run.puzzleNumber, playerHash: ratingKey(run.playerId), rating, scale: 5, at: now, ...(text === undefined ? {} : { comment: text }) });
  return { rating };
}
