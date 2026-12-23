import { GameError, siteUrl } from "@/lib/game";
import { handle } from "@/lib/http";
import { reminderIcs } from "@/lib/reminder";
import { remindersOn } from "@/lib/reminderSetting";

export const dynamic = "force-dynamic";

// GET /api/reminder  the nightly reminder as an .ics file, for iPhone and desktop calendars
export async function GET() {
  return handle(async () => {
    if (!(await remindersOn())) throw new GameError("reminders_off", 404);
    return new Response(reminderIcs(Date.now(), siteUrl()), {
      headers: {
        "content-type": "text/calendar; charset=utf-8",
        "content-disposition": 'inline; filename="bruin-dive.ics"',
        "cache-control": "no-store",
      },
    });
  });
}
