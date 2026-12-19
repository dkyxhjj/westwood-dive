import { currentDive } from "@/lib/game";
import { handle, json } from "@/lib/http";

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
      previous: dive && dive.puzzleNumber > 1 ? dive.puzzleNumber - 1 : null,
    });
  });
}
