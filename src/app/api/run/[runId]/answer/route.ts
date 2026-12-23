import { GameError, submitAnswer } from "@/lib/game";
import { authorizeRun, handle, json, rateLimit } from "@/lib/http";

export async function POST(req: Request, ctx: { params: Promise<{ runId: string }> }) {
  return handle(async () => {
    const { runId } = await ctx.params;
    await authorizeRun(runId, req);
    await rateLimit("answer", 30);
    const body = (await req.json().catch(() => null)) as { index?: unknown; text?: unknown; final?: unknown } | null;
    if (!body || typeof body.index !== "number" || typeof body.text !== "string") throw new GameError("bad_body");
    // `final`: what was in the box when the timer reached 0
    return json(await submitAnswer(runId, body.index, body.text, Date.now(), body.final === true));
  });
}
