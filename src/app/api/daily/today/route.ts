import { handle, json } from "@/lib/http";
import { autoPublish, numberFor } from "@/lib/schedule";
import { getStore } from "@/lib/store";
import { addDays, msToReset, pacificDate } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Public info for the home screen: today's date and dive number (no prompt text). Creates nothing. */
export async function GET() {
  return handle(async () => {
    const now = Date.now();
    const date = pacificDate(now);
    const dailies = await getStore().listDailies();
    const today = dailies.find((d) => d.date === date);
    const published = !!today || autoPublish();
    return json({
      date,
      published,
      version: today?.version ?? 1,
      puzzleNumber: today?.puzzleNumber ?? (published ? numberFor(date, dailies) : null),
      lastDive: dailies.filter((d) => d.date < date).at(-1)?.date ?? null,
      yesterday: addDays(date, -1),
      msToReset: msToReset(now),
      serverNow: now,
    });
  });
}
