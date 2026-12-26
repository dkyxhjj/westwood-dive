"use client";

import { ReviewActions } from "../ReviewActions";
import { TierChip } from "../Tier";
import { api, num, useData, type OnMsg } from "./shared";
import type { promptPicks } from "@/lib/stats";

type Picks = Awaited<ReturnType<typeof promptPicks>>;

/** What a prompt opens to: picks (before the tier, so a narrow screen always shows the count), average points and misses, and rejected inputs with their review actions. */
export function PromptPicks({ dive, promptId, averagePoints, misses, onMsg }: { dive: number; promptId: string; averagePoints: number | null; misses: number; onMsg: OnMsg }) {
  const [data, reload] = useData<Picks>(`${api}/answers?dive=${dive}&prompt=${encodeURIComponent(promptId)}`, onMsg);
  if (!data) return <p className="text-sm text-muted">Loading…</p>;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>
        <strong className="font-display text-base">{num(averagePoints)}</strong> average points · <strong className="font-display text-base">{num(misses)}</strong> {misses === 1 ? "miss" : "misses"}
      </p>
      <div className="table-wrap">
        <table className="w-full text-left text-xs">
          <thead>
            <tr>
              <th className="py-1">Answer</th>
              <th className="text-right">Picks</th>
              <th>Tier</th>
            </tr>
          </thead>
          <tbody>
            {data.answers.map((a) => (
              <tr key={a.id} className="border-t border-navy/15">
                <td className="py-1 break-words">
                  {a.name}
                  {a.deleted ? " (deleted)" : ""}
                </td>
                <td className="text-right tabular-nums">{a.count}</td>
                <td>
                  <TierChip name={a.tier} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 className="font-display text-base font-medium">Rejected inputs</h3>
      {data.rejected.length === 0 && <p className="text-xs text-muted">None.</p>}
      {data.rejected.map((r) => (
        <div key={r.id} className="flex flex-col gap-1 border-t border-navy/15 pt-2">
          <p className="break-words">
            &ldquo;{r.example}&rdquo; <span className="text-xs text-muted">×{r.count}</span>
          </p>
          {r.matchesNow ? (
            <p className="text-xs text-muted">Now matches {r.matchesNow}.</p>
          ) : (
            <ReviewActions item={{ id: r.id, promptId, example: r.example, promptText: data.text, promptCategory: data.category }} choices={data.choices} onDone={reload} onMsg={onMsg} />
          )}
        </div>
      ))}
    </div>
  );
}
