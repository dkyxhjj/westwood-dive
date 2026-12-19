import { finalizeDay } from "@/lib/game";
import { autoPublish, diveFor } from "@/lib/schedule";
import { getStore } from "@/lib/store";
import { handle, json } from "@/lib/http";
import { addDays, pacificDate } from "@/lib/time";

/**
 * Nightly job (vercel.json runs it just after midnight Pacific): finalize yesterday's counts,
 * if that dive was published. Only with AUTO_PUBLISH=true does it also publish today's.
 */
export async function GET(req: Request) {
  return handle(async () => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "unauthorized" }, 401);
    const today = pacificDate();
    const result = await finalizeDay(addDays(today, -1));
    const published = autoPublish() && (await diveFor(today)) ? today : null;
    const approved = (await getStore().listPrompts()).filter((p) => p.status === "approved").length;
    return json({ ...result, published, approvedPrompts: approved, enoughFor7PerDay: approved >= 7 });
  });
}
