import { handle, json, knownPlayerId } from "@/lib/http";
import { limitPlayer } from "@/lib/limits";
import { chooseColor } from "@/lib/referrals";

/** PUT { color }: the player's report card colour, if they've unlocked it. */
export async function PUT(req: Request) {
  return handle(async () => {
    const player = await knownPlayerId();
    await limitPlayer("refColor", player);
    const body = (await req.json().catch(() => null)) as { color?: unknown } | null;
    await chooseColor(player, body?.color);
    return json({ ok: true });
  });
}
