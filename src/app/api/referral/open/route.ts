import { handle, json, playerId } from "@/lib/http";
import { limitPlayer } from "@/lib/limits";
import { openReferral } from "@/lib/referrals";

/** POST { code }: someone opened /?r=CODE. A code that isn't real gets the same answer as no code. */
export async function POST(req: Request) {
  return handle(async () => {
    const player = await playerId();
    await limitPlayer("refOpen", player);
    const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
    return json(await openReferral(player, body?.code));
  });
}
