import { getReveal } from "@/lib/game";
import { handle, json, knownPlayerId } from "@/lib/http";

/**
 * `date` is a dive number, or the id of an older dive. Prompts the live dive uses again are only
 * in it for a player cookie that has finished the live dive (see `getReveal`).
 */
export async function GET(_req: Request, ctx: { params: Promise<{ date: string }> }) {
  return handle(async () => json(await getReveal((await ctx.params).date, Date.now(), await knownPlayerId())));
}
