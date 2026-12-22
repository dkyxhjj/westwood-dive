import { after } from "next/server";
import { finishRun } from "@/lib/game";
import { authorizeRun, handle, json } from "@/lib/http";
import { settleReferrals } from "@/lib/referrals";

export async function POST(req: Request, ctx: { params: Promise<{ runId: string }> }) {
  return handle(async () => {
    const { runId } = await ctx.params;
    const run = await authorizeRun(runId, req);
    const summary = await finishRun(runId);
    // after the response, so the results never wait on it; settleReferrals never throws
    try {
      after(() => settleReferrals(run.playerId));
    } catch {
      void settleReferrals(run.playerId); // outside a request (tests)
    }
    return json(summary);
  });
}
