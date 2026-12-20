import { allAnswers, GameError } from "@/lib/game";
import { handle, json, knownPlayerId } from "@/lib/http";

/** ?dive={number}&prompt={place in the dive}. Who may see what is decided from the player cookie. */
export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const dive = q.get("dive");
    const prompt = q.get("prompt");
    if (!dive || !prompt) throw new GameError("bad_body");
    return json(await allAnswers(dive, Number(prompt), await knownPlayerId()));
  });
}
