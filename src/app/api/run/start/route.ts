import { startRun } from "@/lib/game";
import { clientIp, handle, json, playerId } from "@/lib/http";
import { limitPlayer } from "@/lib/limits";

export async function POST() {
  return handle(async () => {
    const [player, ip] = [await playerId(), await clientIp()];
    await limitPlayer("start", player, ip);
    return json(await startRun({ playerId: player, ip }));
  });
}
