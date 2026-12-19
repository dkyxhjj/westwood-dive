import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { getStore } from "@/lib/store";
import { pacificDate } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Finished runs, all time and today. Nothing else: this one is public and cached. */
export async function GET() {
  return handle(async () => {
    let total: number | null = null;
    let today: number | null = null;
    if (process.env.SHOW_RUN_COUNT?.toLowerCase() !== "false") {
      const date = pacificDate();
      const totals = await getStore().getRunTotals(["all", date]);
      total = totals.all;
      today = totals[date];
    }
    return NextResponse.json({ total, today }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=30" } });
  });
}
