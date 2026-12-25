"use client";

import { useEffect } from "react";
import { Descent } from "./stats/Descent";
import { DivePicker } from "./stats/DivePicker";
import { Landed } from "./stats/Landed";
import { PlaysPerDive } from "./stats/PlaysPerDive";
import { api, num, plural, useData, type OnMsg, type Summary } from "./stats/shared";
import { Thoughts } from "./stats/Thoughts";
import { TierMix } from "./stats/TierMix";

/** The dive picked is held by the admin panel, so Players shows the same one. */
export function StatsTab({ dive, dives, onPick, onDives, onPlayers, onMsg }: { dive: number | null; dives: number[]; onPick: (dive: number) => void; onDives: (dives: number[]) => void; onPlayers: () => void; onMsg: OnMsg }) {
  // the dive on screen stays, faded, while the next one loads
  const [data, , loading] = useData<Summary>(`${api}/summary${dive === null ? "" : `?dive=${dive}`}`, onMsg, true);
  useEffect(() => {
    if (data) onDives(data.dives);
  }, [data, onDives]);
  const shown = dive ?? data?.dive ?? null;

  return (
    <div className="st-page flex flex-col gap-5">
      {dives.length > 0 && <DivePicker dives={dives} shown={shown} onPick={onPick} />}
      {data && (
        <div className={`flex flex-col gap-5 ${loading ? "st-loading" : ""}`} aria-busy={loading} inert={loading}>
          <SummaryView key={`summary-${data.dive}`} data={data} onPick={onPick} onMsg={onMsg} />
        </div>
      )}
      <p className="st-quiet">
        <button type="button" className="underline" onClick={onPlayers}>
          See every run
        </button>
      </p>
    </div>
  );
}

function SummaryView({ data, onPick, onMsg }: { data: Summary; onPick: (dive: number) => void; onMsg: OnMsg }) {
  const t = data.tiles;
  return (
    <>
      <Descent data={data} onMsg={onMsg} />
      <Landed data={data} />
      <PlaysPerDive data={data} onPick={onPick} />
      <TierMix data={data} />
      <Thoughts data={data} />
      <p className="st-quiet">{sharesLine(data)}</p>
      <p className="st-quiet">
        Also on this dive: {plural(t.practice, "practice run")}, {num(t.quitButton)} quit with the button, {num(t.abandoned)} abandoned. {plural(t.allTime, "run")} all time. Scores, tiers and picks are counted runs only.
        {data.version > 1 && ` This dive was replaced: these numbers are for version ${data.version}.`}
      </p>
    </>
  );
}

/** "Shared by 12 of 80 finished runs (15%). Roast pictures: 9." Counted on the server per dive, by tap. */
export function sharesLine({ shares, finished }: Pick<Summary, "shares" | "finished">): string {
  if (shares.any + shares.result + shares.roast === 0) return "No share data";
  const pct = finished > 0 ? ` (${Math.round((shares.any / finished) * 100)}%)` : "";
  return `Shared by ${num(shares.any)} of ${plural(finished, "finished run")}${pct}. Roast pictures: ${num(shares.roast)}.`;
}
