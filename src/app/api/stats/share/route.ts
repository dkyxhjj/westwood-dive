import { handle, json, playerId } from "@/lib/http";
import { limitPlayer } from "@/lib/limits";
import { countShare } from "@/lib/shares";

/** POST { kind: "result" | "roast", first }: a Share tap on the finished page, counted on the current dive. */
export async function POST(req: Request) {
  return handle(async () => {
    await limitPlayer("share", await playerId());
    return json(await countShare(await req.json().catch(() => null)));
  });
}
