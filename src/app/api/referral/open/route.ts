import { handle, json, playerId, rateLimit } from "@/lib/http";
import { openReferral } from "@/lib/referrals";

/** POST { code }: someone opened /?r=CODE. A code that isn't real gets the same answer as no code. */
export async function POST(req: Request) {
  return handle(async () => {
    await rateLimit("ref-open", 20);
    const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
    return json(await openReferral(await playerId(), body?.code));
  });
}
