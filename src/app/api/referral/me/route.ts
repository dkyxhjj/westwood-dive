import { handle, json, knownPlayerId } from "@/lib/http";
import { limitPlayer } from "@/lib/limits";
import { myReferral } from "@/lib/referrals";

export const dynamic = "force-dynamic";

/** The invite card: this player's link and how many friends it brought. Sets no cookie. */
export async function GET() {
  return handle(async () => {
    const player = await knownPlayerId();
    await limitPlayer("refMe", player);
    return json(await myReferral(player));
  });
}
