import { cookies } from "next/headers";
import { currentDive } from "@/lib/game";
import { handle, json, PLAYER_COOKIE } from "@/lib/http";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** The current dive's average is only shown once this many counted runs have finished. */
const MIN_RUNS_FOR_AVERAGE = 5;

/** What the home screen shows a player who has finished the dive. Sets no cookie. */
export async function GET() {
  return handle(async () => {
    const store = getStore();
    const [dive, player] = await Promise.all([currentDive(), cookies().then((jar) => jar.get(PLAYER_COOKIE)?.value)]);
    const scores = dive ? await store.scoreStats(dive.date, dive.version ?? 1) : { count: 0, total: 0 };
    return json({
      dives: player ? await store.countPlayerRuns(player) : 0,
      average: scores.count >= MIN_RUNS_FOR_AVERAGE ? Math.round(scores.total / scores.count) : null,
    });
  });
}
