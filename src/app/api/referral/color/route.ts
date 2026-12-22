import { handle, json, knownPlayerId, rateLimit } from "@/lib/http";
import { chooseColor } from "@/lib/referrals";

/** PUT { color }: the player's report card colour, if they've unlocked it. */
export async function PUT(req: Request) {
  return handle(async () => {
    await rateLimit("ref-color", 30);
    const body = (await req.json().catch(() => null)) as { color?: unknown } | null;
    await chooseColor(await knownPlayerId(), body?.color);
    return json({ ok: true });
  });
}
