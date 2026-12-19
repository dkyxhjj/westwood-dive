import { getRunPrompt } from "@/lib/game";
import { authorizeRun, handle, json } from "@/lib/http";

export async function GET(req: Request, ctx: { params: Promise<{ runId: string; i: string }> }) {
  return handle(async () => {
    const { runId, i } = await ctx.params;
    await authorizeRun(runId, req);
    return json(await getRunPrompt(runId, Number(i)));
  });
}
