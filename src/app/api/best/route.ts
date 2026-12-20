import { bestOfDive } from "@/lib/game";
import { handle, json } from "@/lib/http";

export async function GET(req: Request) {
  return handle(async () => json(await bestOfDive(new URL(req.url).searchParams.get("dive"))));
}
