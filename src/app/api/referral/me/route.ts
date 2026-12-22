import { handle, json, knownPlayerId, rateLimit } from "@/lib/http";
import { myReferral } from "@/lib/referrals";

export const dynamic = "force-dynamic";

/** The invite card: this player's link and how many friends it brought. Sets no cookie. */
export async function GET() {
  return handle(async () => {
    await rateLimit("ref-me", 30);
    return json(await myReferral(await knownPlayerId()));
  });
}
