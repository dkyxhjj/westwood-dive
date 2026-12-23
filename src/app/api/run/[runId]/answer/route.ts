import { GameError, submitAnswer, timeUpPass } from "@/lib/game";
import { authorizeRun, handle, json } from "@/lib/http";
import { limitPlayer } from "@/lib/limits";

export async function POST(req: Request, ctx: { params: Promise<{ runId: string }> }) {
  return handle(async () => {
    const { runId } = await ctx.params;
    const run = await authorizeRun(runId, req);
    const body = (await req.json().catch(() => null)) as { index?: unknown; text?: unknown; final?: unknown } | null;
    if (!body || typeof body.index !== "number" || typeof body.text !== "string") throw new GameError("bad_body");
    const now = Date.now();
    // `final`: what was in the box when the timer reached 0. That one is never rate limited.
    const final = body.final === true;
    if (!(await timeUpPass(run, body.index, final, now))) await limitPlayer("answer", run.playerId);
    return json(await submitAnswer(runId, body.index, body.text, now, final));
  });
}
