"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { pacificTime } from "@/lib/time";
import { ReviewActions } from "./ReviewActions";
import { btn, call, card } from "./shared";
import { TierChip } from "./Tier";
import { CLASSIC } from "@/lib/tierThemes";
import type { diveRunPage, diveSummary, playerHistory, promptPicks, runDetail } from "@/lib/stats";

type Summary = Awaited<ReturnType<typeof diveSummary>>;
type Picks = Awaited<ReturnType<typeof promptPicks>>;
type Page = Awaited<ReturnType<typeof diveRunPage>>;
type Row = Page["runs"][number];
type Detail = Awaited<ReturnType<typeof runDetail>>;
type Player = Awaited<ReturnType<typeof playerHistory>>;
type OnMsg = (m: string) => void;

const api = "/api/admin/stats";
const STATUS = { finished: "Finished", quit: "Quit", abandoned: "Abandoned", in_progress: "Playing" };
const num = (n: number | null) => (n === null ? "–" : n.toLocaleString("en-US"));

/** Loads `url` again whenever it changes; `reload` fetches it once more. */
function useData<T>(url: string, onMsg: OnMsg) {
  const [state, setState] = useState<{ url: string; data: T } | null>(null);
  const reload = useCallback(
    () =>
      call<T>(url)
        .then((data) => setState({ url, data }))
        .catch((e: Error) => onMsg(e.message)),
    [url, onMsg],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  // never another dive's or prompt's numbers while the next ones load
  return [state?.url === url ? state.data : null, reload] as const;
}

export function StatsTab({ onMsg }: { onMsg: OnMsg }) {
  const [dive, setDive] = useState<number | null>(null);
  const [data] = useData<Summary>(`${api}/summary${dive === null ? "" : `?dive=${dive}`}`, onMsg);
  const [dives, setDives] = useState<number[]>([]);
  if (data && data.dives.join() !== dives.join()) setDives(data.dives);
  const shown = dive ?? data?.dive ?? null;

  return (
    <div className="flex flex-col gap-5">
      {dives.length > 0 && (
        <select aria-label="Dive" value={shown ?? ""} onChange={(e) => setDive(Number(e.target.value))} className="field self-start px-2 py-1 text-sm">
          {dives.map((n, i) => (
            <option key={n} value={n}>
              Dive #{n}
              {i === 0 ? " (current)" : ""}
            </option>
          ))}
        </select>
      )}
      {data && <SummaryView key={`summary-${data.dive}`} data={data} onMsg={onMsg} />}
      {shown !== null && <Runs key={`runs-${shown}`} dive={shown} onMsg={onMsg} />}
    </div>
  );
}

/**
 * Label | bar | count, all rows in one grid so every bar starts at the same x and the label
 * column is as wide as the widest label (tier pills never shrink or wrap). In a narrow card the
 * bar drops under its label instead.
 */
function Bars({ rows }: { rows: { label: string; count: number; note?: string; color?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="@container">
      <ul className="grid gap-y-1 text-xs @sm:grid-cols-[max-content_1fr_auto] @sm:items-center @sm:gap-x-3">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 @sm:col-span-3 @sm:grid-cols-subgrid">
            <span className="shrink-0 whitespace-nowrap">{r.color ? <TierChip name={r.label} /> : r.label}</span>
            <span className="order-last col-span-2 min-w-0 @sm:order-none @sm:col-span-1">
              <span className={`block h-3 rounded-sm bg-navy ${r.color && r.count ? "border border-navy" : ""}`} style={{ width: `${(r.count / max) * 100}%`, ...(r.color ? { background: r.color } : {}) }} />
            </span>
            <span className="whitespace-nowrap text-right tabular-nums">
              {num(r.count)}
              {r.note}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SummaryView({ data, onMsg }: { data: Summary; onMsg: OnMsg }) {
  const [open, setOpen] = useState<string | null>(null);
  const t = data.tiles;
  const tiles: [string, number | null][] = [
    ["Counted runs", t.counted],
    ["Practice runs", t.practice],
    ["Unique players", t.players],
    ["Average score", t.average],
    ["Median score", t.median],
    ["Highest score", t.highest],
    ["Quit button", t.quitButton],
    ["Abandoned", t.abandoned],
    ["Runs all time", t.allTime],
  ];
  return (
    <>
      <div>
        <dl className="grid grid-cols-3 gap-2">
          {tiles.map(([label, n]) => (
            <div key={label} className="paper px-3 py-2 text-center">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="text-lg font-semibold">{num(n)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs">
          Scores, tiers and picks are counted runs only.
          {data.version > 1 && ` This dive was replaced: these numbers are for version ${data.version}.`}
        </p>
      </div>
      <section className={`${card} flex flex-col gap-2`}>
        <h2 className="font-semibold">Ratings</h2>
        <p className="text-sm">
          {data.ratings.count === 0 ? "No ratings yet." : `Average ${data.ratings.average} from ${num(data.ratings.count)} ${data.ratings.count === 1 ? "rating" : "ratings"}.`}
        </p>
        <Bars rows={data.ratings.spread.map((count, i) => ({ label: String(i + 1), count }))} />
        {data.ratings.comments.length > 0 && (
          <ul aria-label="Comments" className="flex max-h-72 flex-col gap-2 overflow-y-auto break-words text-sm">
            {data.ratings.comments.map((c) => (
              <li key={c.player} className="border-t border-navy/15 pt-2">
                <span className="block text-xs text-muted">
                  {c.rating}/5 · <span className="font-mono">{c.player}</span> · {pacificTime(c.at)}
                </span>
                {c.comment}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={`${card} flex flex-col gap-2`}>
        <h2 className="font-semibold">Drop-off</h2>
        <Bars rows={data.dropOff.map((count, i) => ({ label: `Prompt ${i + 1}`, count }))} />
        <p className="text-sm">{data.quitsAfterMiss === null ? "No quits yet." : `${data.quitsAfterMiss}% of quits came right after a miss.`}</p>
        <p className="text-xs text-muted">Counted runs that reached each prompt. Quits are the Quit button and abandoned runs; a timeout counts as a miss.</p>
      </section>
      <section className={`${card} flex flex-col gap-2`}>
        <h2 className="font-semibold">Score spread</h2>
        <Bars rows={data.spread.map((count, i) => ({ label: i === 6 ? "600-700" : `${i * 100}-${i * 100 + 99}`, count }))} />
      </section>
      <section className={`${card} flex flex-col gap-2`}>
        <h2 className="font-semibold">Tier mix</h2>
        <Bars rows={data.tiers.map((x) => ({ label: x.name, count: x.count, note: ` (${x.percent}%)`, color: CLASSIC.tiers[x.name as keyof typeof CLASSIC.tiers]?.color }))} />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Prompts</h2>
        {data.prompts.map((p) => (
          <div key={p.promptId} className={`${card} flex flex-col gap-3 text-sm`}>
            <button className="text-left" aria-expanded={open === p.promptId} onClick={() => setOpen(open === p.promptId ? null : p.promptId)}>
              <span className="block font-semibold">{p.text}</span>
              <span className="block text-xs text-muted">
                {p.acceptedPercent}% accepted · {num(p.averagePoints)} avg points · top: {p.topAnswer ? `${p.topAnswer.name} (${p.topAnswer.count})` : "none"} · {p.misses} {p.misses === 1 ? "miss" : "misses"}
              </span>
            </button>
            {open === p.promptId && <PromptPicks dive={data.dive} promptId={p.promptId} onMsg={onMsg} />}
          </div>
        ))}
      </section>
    </>
  );
}

function PromptPicks({ dive, promptId, onMsg }: { dive: number; promptId: string; onMsg: OnMsg }) {
  const [data, reload] = useData<Picks>(`${api}/answers?dive=${dive}&prompt=${encodeURIComponent(promptId)}`, onMsg);
  if (!data) return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="table-wrap">
      <table className="w-full text-left text-xs">
        <thead>
          <tr>
            <th className="py-1">Answer</th>
            <th>Tier</th>
            <th className="text-right">Picks</th>
          </tr>
        </thead>
        <tbody>
          {data.answers.map((a) => (
            <tr key={a.id} className="border-t border-navy/15">
              <td className="py-1">
                {a.name}
                {a.deleted ? " (deleted)" : ""}
              </td>
              <td>
                <TierChip name={a.tier} />
              </td>
              <td className="text-right tabular-nums">{a.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <h3 className="font-semibold">Rejected inputs</h3>
      {data.rejected.length === 0 && <p className="text-xs text-muted">None.</p>}
      {data.rejected.map((r) => (
        <div key={r.id} className="flex flex-col gap-1 border-t border-navy/15 pt-2">
          <p>
            &ldquo;{r.example}&rdquo; <span className="text-xs text-muted">×{r.count}</span>
          </p>
          {r.matchesNow ? (
            <p className="text-xs text-muted">Now matches {r.matchesNow}.</p>
          ) : (
            <ReviewActions item={{ id: r.id, example: r.example, promptText: data.text, promptCategory: data.category }} choices={data.choices} onDone={reload} onMsg={onMsg} />
          )}
        </div>
      ))}
    </div>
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
      <h2 className="font-semibold">Runs</h2>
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
      <td className="whitespace-nowrap text-[0.5rem]">{r.squares.join("")}</td>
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
