import { cookies } from "next/headers";
import { handle, json, PLAYER_COOKIE } from "@/lib/http";
import { autoPublish } from "@/lib/schedule";
import { getStore } from "@/lib/store";
import { addDays, msToReset, pacificDate } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Today's average is only shown once this many counted runs have finished. */
const MIN_RUNS_FOR_AVERAGE = 5;

/** What the home screen shows a player who has finished today. Sets no cookie. */
export async function GET() {
  return handle(async () => {
    const store = getStore();
    const now = Date.now();
    const date = pacificDate(now);
    const [daily, tomorrow, player] = await Promise.all([store.getDaily(date), store.getDaily(addDays(date, 1)), cookies().then((jar) => jar.get(PLAYER_COOKIE)?.value)]);
    const scores = daily ? await store.scoreStats(date, daily.version ?? 1) : { count: 0, total: 0 };
    return json({
      dives: player ? await store.countPlayerRuns(player) : 0,
      average: scores.count >= MIN_RUNS_FOR_AVERAGE ? Math.round(scores.total / scores.count) : null,
      nextPublished: !!tomorrow || autoPublish(),
      msToReset: msToReset(now),
    });
  });
}
