"use client";

import { useEffect, useState } from "react";
import { call, card } from "./shared";
import type { referralReport } from "@/lib/referrals";

type Report = Awaited<ReturnType<typeof referralReport>>;
const pct = (n: number | null) => (n === null ? "–" : `${n}%`);

/** Referrals, all time: links opened, friends who joined, and the codes that brought them. */
export function ReferralCard({ onMsg }: { onMsg: (m: string) => void }) {
  const [r, setR] = useState<Report | null>(null);
  useEffect(() => {
    call<Report>("/api/admin/referrals/stats")
      .then(setR)
      .catch((e: Error) => onMsg(e.message));
  }, [onMsg]);
  if (!r) return null;
  const tiles: [string, string, string?][] = [
    ["Links opened", r.opens.toLocaleString("en-US")],
    ["Invited, finished", r.joined.toLocaleString("en-US")],
    ["New players via referral", pct(r.fromReferrals), `of ${r.newPlayers}`],
    ["Played the next dive", pct(r.cameBack), `of ${r.canReturn}`],
  ];
  return (
    <section className={`${card} flex flex-col gap-2`}>
      <h2 className="font-semibold">
        Referrals <span className="text-xs font-normal text-muted">all time{r.enabled ? "" : " · off for players"}</span>
      </h2>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map(([label, value, note]) => (
          <div key={label} className="paper px-3 py-2 text-center">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="text-lg font-semibold">
              {value}
              {note && <span className="ml-1 text-xs font-normal text-muted">{note}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {r.top.length === 0 ? (
        <p className="text-sm text-muted">No code has been opened yet.</p>
      ) : (
        <table className="w-full text-sm">
          <caption className="text-left text-xs text-muted">Top codes</caption>
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1 font-normal">Code</th>
              <th className="py-1 text-right font-normal">Opened</th>
              <th className="py-1 text-right font-normal">Joined</th>
            </tr>
          </thead>
          <tbody>
            {r.top.map((t) => (
              <tr key={t.code} className="border-t border-navy/15">
                <td className="py-1 font-mono">{t.code}</td>
                <td className="py-1 text-right tabular-nums">{t.opens}</td>
                <td className="py-1 text-right tabular-nums">{t.joined}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-xs">
        New players: first finished counted dive after the first code was made. Next dive: joined players whose next dive is out.
      </p>
    </section>
  );
}
