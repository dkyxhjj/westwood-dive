import { GameError, getReveal } from "@/lib/game";
import { handle, json } from "@/lib/http";
import { isDateString } from "@/lib/time";

export async function GET(_req: Request, ctx: { params: Promise<{ date: string }> }) {
  return handle(async () => {
    const { date } = await ctx.params;
    if (!isDateString(date)) throw new GameError("bad_date");
    return json(await getReveal(date));
  });
}
