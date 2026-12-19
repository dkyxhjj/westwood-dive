import { GameError } from "@/lib/game";
import { authorizeRun, handle, json } from "@/lib/http";
import { reportForm, submitReport } from "@/lib/reports";

type Ctx = { params: Promise<{ runId: string }> };

export async function GET(req: Request, ctx: Ctx) {
  return handle(async () => {
    const { runId } = await ctx.params;
    await authorizeRun(runId, req);
    return json(await reportForm(runId));
  });
}

export async function POST(req: Request, ctx: Ctx) {
  return handle(async () => {
    const { runId } = await ctx.params;
    await authorizeRun(runId, req);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new GameError("bad_body");
    return json(await submitReport(runId, body));
  });
}
