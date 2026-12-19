import { startRun } from "@/lib/game";
import { clientIp, handle, json, playerId, rateLimit } from "@/lib/http";

export async function POST() {
  return handle(async () => {
    await rateLimit("start", 10);
    const res = await startRun({ playerId: await playerId(), ip: await clientIp() });
    return json(res);
  });
}
