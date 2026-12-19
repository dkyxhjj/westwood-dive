import { getReveal } from "@/lib/game";
import { handle, json } from "@/lib/http";

/** `date` is a dive number, or the id of an older dive. */
export async function GET(_req: Request, ctx: { params: Promise<{ date: string }> }) {
  return handle(async () => json(await getReveal((await ctx.params).date)));
}
