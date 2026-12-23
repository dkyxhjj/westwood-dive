"use client";

import { Fragment, useState } from "react";
import { pacificTime } from "@/lib/time";
import { CLASSIC } from "@/lib/tierThemes";
import { ReferralCard } from "./ReferralCard";
import { btn, card } from "./shared";
import { ComingBack } from "./stats/ComingBack";
import { Descent } from "./stats/Descent";
import { DivePicker } from "./stats/DivePicker";
import { Landed } from "./stats/Landed";
import { api, num, plural, useData, type OnMsg, type Summary } from "./stats/shared";
import { Thoughts } from "./stats/Thoughts";
import { TierMix } from "./stats/TierMix";
import type { diveRunPage, playerHistory, runDetail } from "@/lib/stats";

type Page = Awaited<ReturnType<typeof diveRunPage>>;
type Row = Page["runs"][number];
type Detail = Awaited<ReturnType<typeof runDetail>>;
type Player = Awaited<ReturnType<typeof playerHistory>>;

const STATUS = { finished: "Finished", quit: "Quit", abandoned: "Abandoned", in_progress: "Playing" };

export function StatsTab({ onMsg }: { onMsg: OnMsg }) {
  const [dive, setDive] = useState<number | null>(null);
  // the dive on screen stays, faded, while the next one loads
  const [data, , loading] = useData<Summary>(`${api}/summary${dive === null ? "" : `?dive=${dive}`}`, onMsg, true);
  const [dives, setDives] = useState<number[]>([]);
  if (data && data.dives.join() !== dives.join()) setDives(data.dives);
  const shown = dive ?? data?.dive ?? null;

  return (
    <div className="st-page flex flex-col gap-5">
      {dives.length > 0 && <DivePicker dives={dives} shown={shown} onPick={setDive} />}
      {data && (
        <div className={`flex flex-col gap-5 ${loading ? "st-loading" : ""}`} aria-busy={loading} inert={loading}>
          <SummaryView key={`summary-${data.dive}`} data={data} onPick={setDive} onMsg={onMsg} />
        </div>
      )}
      <ReferralCard onMsg={onMsg} />
      {shown !== null && <Runs key={`runs-${shown}`} dive={shown} onMsg={onMsg} />}
    </div>
  );
}

function SummaryView({ data, onPick, onMsg }: { data: Summary; onPick: (dive: number) => void; onMsg: OnMsg }) {
  const t = data.tiles;
  return (
    <>
      <Descent data={data} onMsg={onMsg} />
      <Landed data={data} />
      <ComingBack data={data} onPick={onPick} />
      <TierMix data={data} />
      <Thoughts data={data} />
      <p className="st-quiet">
        Also on this dive: {plural(t.practice, "practice run")}, {num(t.quitButton)} quit with the button, {num(t.abandoned)} abandoned. {plural(t.allTime, "run")} all time. Scores, tiers and picks are counted runs only.
        {data.version > 1 && ` This dive was replaced: these numbers are for version ${data.version}.`}
      </p>
    </>
  );
}

function Runs({ dive, onMsg }: { dive: number; onMsg: OnMsg }) {
  const [page, setPage] = useState(1);
  const [countedOnly, setCountedOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [player, setPlayer] = useState<string | null>(null);
  const filter = `dive=${dive}${countedOnly ? "&counted=1" : ""}&player=${encodeURIComponent(search.trim())}`;
  const [data] = useData<Page>(`${api}/runs?${filter}&page=${page}`, onMsg);

  return (
    <section className="flex flex-col gap-2">
      <h2 className="st-h">Runs</h2>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="h-4 w-4 accent-navy"
            checked={countedOnly}
            onChange={(e) => {
              setCountedOnly(e.target.checked);
              setPage(1);
            }}
          />
          Counted only
        </label>
        <input
          aria-label="Search by player id"
          placeholder="Player id"
          maxLength={6}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="field w-32 px-2 py-1 text-sm"
        />
        <a className={btn} href={`${api}/export?${filter}`} download>
          Export CSV
        </a>
      </div>
      {player && <PlayerView runId={player} onClose={() => setPlayer(null)} onMsg={onMsg} />}
      {data && data.total === 0 && <p className="text-sm">No runs.</p>}
      {data && data.total > 0 && (
        <>
          <div className={`${card} table-wrap`}>
            <table className="w-full text-left text-xs">
              <thead>
                <tr>
                  <th className="py-1 pr-2">Player</th>
                  <th className="pr-2">Started</th>
                  <th className="pr-2">Type</th>
                  <th className="pr-2 text-right">Score</th>
                  <th className="pr-2">State</th>
                  <th>Results</th>
                </tr>
              </thead>
              <tbody>
                {data.runs.map((r) => (
                  <Fragment key={r.id}>
                    <tr className="cursor-pointer border-t border-navy/15" onClick={() => setOpen(open === r.id ? null : r.id)}>
                      <td className="py-1.5 pr-2">
                        <button
                          className="font-mono underline"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPlayer(r.id);
                          }}
                        >
                          {r.player}
                        </button>
                      </td>
                      <td className="pr-2">
                        <button aria-expanded={open === r.id}>{pacificTime(r.startedAt)}</button>
                      </td>
                      <Cells r={r} old={r.version !== data.currentVersion} />
                    </tr>
                    {open === r.id && (
                      <tr>
                        <td colSpan={6} className="pb-2">
                          <RunDetail id={r.id} onMsg={onMsg} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <button className={btn} disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>
              Newer
            </button>
            <span>
              Page {data.page} of {data.pages} · {num(data.total)} runs
            </span>
            <button className={btn} disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>
              Older
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Cells({ r, old }: { r: Row; old?: boolean }) {
  return (
    <>
      <td className="pr-2">
        {r.counted ? "Counted" : "Practice"}
        {old ? ` (v${r.version})` : ""}
      </td>
      <td className="pr-2 text-right tabular-nums">{r.score}</td>
      <td className="pr-2">
        {STATUS[r.status]}
        {r.stoppedAt !== null && ` at ${r.stoppedAt}${r.afterMiss ? " after a miss" : ""}`}
      </td>
      <td>
        <Squares squares={r.squares} />
      </td>
    </>
  );
}

function RunDetail({ id, onMsg }: { id: string; onMsg: OnMsg }) {
  const [data] = useData<Detail>(`${api}/run?id=${encodeURIComponent(id)}`, onMsg);
  if (!data) return null;
  return (
    <ol className="flex list-decimal flex-col gap-2 pl-5">
      {data.answers.map((a) => (
        <li key={a.promptId}>
          <span className="block font-semibold">{a.prompt}</span>
          {a.outcome === "answered" ? (
            <span className="block">
              {a.turnedDown.length > 0 ? <>First typed &ldquo;{a.turnedDown[0]}&rdquo;, submitted</> : "Typed"} &ldquo;{a.typed}&rdquo; → {a.matched} · {a.tier} · {a.points} points
            </span>
          ) : (
            <span className="block">
              {a.typed ? <>Typed &ldquo;{a.typed}&rdquo; → no match</> : a.outcome === "unreached" ? "Not played" : "Timed out"}
              {a.typed && a.outcome !== "unreached" ? ", timed out" : ""} · 0 points
            </span>
          )}
          {a.turnedDown.length > 1 && <span className="block text-muted">Turned down: {a.turnedDown.join(", ")}</span>}
        </li>
      ))}
    </ol>
  );
}

function PlayerView({ runId, onClose, onMsg }: { runId: string; onClose: () => void; onMsg: OnMsg }) {
  const [data] = useData<Player>(`${api}/player?run=${encodeURIComponent(runId)}`, onMsg);
  if (!data) return null;
  return (
    <div className={`${card} flex flex-col gap-2 text-sm`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-semibold">
          Player <span className="font-mono">{data.player}</span>
        </h3>
        <button className={btn} onClick={onClose}>
          Close
        </button>
      </div>
      <p>
        Streak {data.streak} (best {data.bestStreak}) · best score {num(data.bestScore)}
      </p>
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-left text-xs">
          <tbody>
            {data.runs.map((r) => (
              <tr key={r.id} className="border-t border-navy/15">
                <td className="py-1 pr-2">Dive #{r.dive}</td>
                <td className="pr-2">{pacificTime(r.startedAt)}</td>
                <Cells r={r} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** What each result square stands for, from the Classic theme the server draws them with. */
const SQUARE: Record<string, { label: string; color: string }> = {
  ...Object.fromEntries(Object.values(CLASSIC.tiers).map((t) => [t.emoji, { label: t.label, color: t.color }])),
  [CLASSIC.missed.emoji]: { label: CLASSIC.missed.label, color: CLASSIC.missed.color },
  "⬜": { label: "Not played", color: "transparent" },
};

/** A run's results as 12px squares, in two rows (four, then three) so the column stays narrow. */
function Squares({ squares }: { squares: string[] }) {
  const looks = squares.map((s) => SQUARE[s] ?? { label: s, color: "transparent" });
  const label = looks.map((l) => l.label).join(", ");
  return (
    <span className="st-squares" role="img" aria-label={label} title={label}>
      {looks.map((l, i) => (
        <span key={i} style={{ background: l.color }} />
      ))}
    </span>
  );
}
