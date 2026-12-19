import { finishRun } from "@/lib/game";
import { authorizeRun, handle, json } from "@/lib/http";

export async function POST(req: Request, ctx: { params: Promise<{ runId: string }> }) {
  return handle(async () => {
    const { runId } = await ctx.params;
    await authorizeRun(runId, req);
    return json(await finishRun(runId));
  });
}
