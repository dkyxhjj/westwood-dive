import { currentDive } from "@/lib/game";
import { TIERS } from "@/lib/scoring";
import { remindersOn } from "@/lib/reminderSetting";
import { roastsOn } from "@/lib/roastSetting";
import { handle, json } from "@/lib/http";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * Public info for the home screen about the current dive (no prompt text). "today" is only the
 * path's old name: nothing here depends on the clock.
 */
export async function GET() {
  return handle(async () => {
    const dive = await currentDive();
    return json({
      date: dive?.date ?? null,
      published: !!dive,
      version: dive?.version ?? 1,
      puzzleNumber: dive?.puzzleNumber ?? null,
      /** The most a run of it can score: what a "beat my score" link is checked against. */
      maxScore: dive ? dive.promptIds.length * TIERS[0].points : null,
      previous: dive && dive.puzzleNumber > 1 ? dive.puzzleNumber - 1 : null,
      /** The admin's "Remind me" switch. */
      reminders: await remindersOn(),
      /** The admin's "Roasts" switch. */
      roasts: await roastsOn(),
      // only the first queued time: nothing else about the queue is public
      nextAt: (await getStore().getQueue()).dives[0]?.at ?? null,
    });
  });
}
