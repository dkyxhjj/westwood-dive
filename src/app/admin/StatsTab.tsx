"use client";

import { useEffect } from "react";
import { Descent } from "./stats/Descent";
import { DivePicker } from "./stats/DivePicker";
import { Landed } from "./stats/Landed";
import { PlaysPerDive } from "./stats/PlaysPerDive";
import { api, num, plural, share, shortPct, useData, type OnMsg, type Summary } from "./stats/shared";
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
  return (
    <>
      <Descent data={data} onMsg={onMsg} />
      <SharesCard data={data} />
      <Landed data={data} />
      <CountedOnly />
      <PlaysPerDive data={data} onPick={onPick} />
      <TierMix data={data} />
      <CountedOnly />
      <Thoughts data={data} />
    </>
  );
}

/** Under a card built from counted runs alone. */
function CountedOnly() {
  return <p className="st-under">Counted runs only</p>;
}

/**
 * The Shares card's words: the share rate (browsers that tapped either Share, out of finished
 * counted runs), what it's out of, and roast pictures. Counted on the server per dive, by tap.
 */
export function sharesView({ shares, finished }: Pick<Summary, "shares" | "finished">): { big: string | null; line: string; roast: string } {
  const roast = `Roast pictures: ${num(shares.roast)}`;
  if (finished === 0) return { big: null, line: "No finished runs yet", roast };
  return { big: shortPct(share(shares.any, finished)), line: `${num(shares.any)} of ${plural(finished, "finished run")} shared`, roast };
}

function SharesCard({ data }: { data: Summary }) {
  const v = sharesView(data);
  return (
    <section className="paper st-card st-shares">
      <h2 className="st-h">Shares</h2>
      {v.big !== null && <p className="st-shares-num">{v.big}</p>}
      <p className={v.big === null ? "font-display text-base" : "st-caption"}>{v.line}</p>
      <p className="st-caption">{v.roast}</p>
    </section>
  );
}
