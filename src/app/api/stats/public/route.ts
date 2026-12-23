import { NextResponse } from "next/server";
import { currentDive } from "@/lib/game";
import { handle } from "@/lib/http";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Runs started (quit and practice ones too), all time and on the current dive. Nothing else: this one is public and cached. */
export async function GET() {
  return handle(async () => {
    let total: number | null = null;
    let dive: number | null = null;
    if (process.env.SHOW_RUN_COUNT?.toLowerCase() !== "false") {
      const id = (await currentDive())?.date;
      const totals = await getStore().getRunTotals(id ? ["all", id] : ["all"]);
      total = totals.all;
      dive = id ? totals[id] : 0;
    }
    return NextResponse.json({ total, dive }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=30" } });
  });
}
