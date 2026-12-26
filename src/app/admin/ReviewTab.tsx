"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pacificTime } from "@/lib/time";
import { ReviewActions } from "./ReviewActions";
import { More } from "./More";
import { btn, call, danger, last, load as fetchLatest } from "./shared";
import { DivePicker } from "./stats/DivePicker";
import { num } from "./stats/shared";
import { DiveCard, Views } from "./Water";
import type { reviewQueue, ReviewView } from "@/lib/review";

type Queue = Awaited<ReturnType<typeof reviewQueue>>;

const VIEWS: [ReviewView, string][] = [
  ["open", "Open"],
  ["filtered", "Filtered"],
  ["archived", "Archived"],
  ["dismissed", "Dismissed"],
];

/** Guesses drawn at first, and added each time the end is reached: each has its own list of answers. */
const STEP = 20;

const EMPTY: Record<ReviewView, string> = {
  open: "Nothing to review.",
  filtered: "Nothing filtered on this dive.",
  archived: "Nothing archived.",
  dismissed: "Nothing dismissed.",
};

export function ReviewTab({ onMsg }: { onMsg: (m: string) => void }) {
  const [view, setView] = useState<ReviewView>("open");
  const [dive, setDive] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const [loaded, setLoaded] = useState<{ url: string; data: Queue } | null>(null);
  const [limit, setLimit] = useState(STEP);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const url = `/api/admin/review?view=${view}${dive === null ? "" : `&dive=${dive}`}${all ? "&all=1" : ""}`;
  // the newest address asked for: a slow answer for an earlier one is left out
  const wanted = useRef(url);
  const load = useCallback(
    () =>
      fetchLatest<Queue>(url)
        .then((data) => wanted.current === url && setLoaded({ url, data }))
        .catch((e: Error) => onMsg(e.message)),
    [url, onMsg],
  );
  useEffect(() => {
    // a selection never carries over to a list it isn't on
    setSelected(new Set());
    setLimit(STEP);
    wanted.current = url;
    void load();
  }, [load, url]);

  async function post(body: object) {
    setBusy(true);
    try {
      await call("/api/admin/review", { method: "POST", body: JSON.stringify(body) });
      setSelected(new Set());
      await load();
    } catch (e) {
      onMsg((e as Error).message);
    }
    setBusy(false);
  }

  // a list opened before shows as it was while the newest loads; else the one on screen stays
  const data = loaded?.url === url ? loaded.data : (last<Queue>(url) ?? loaded?.data);
  if (!data) return <p className="st-quiet">Loading the guesses…</p>;
  // the list on screen may still be the last view's while the next one loads
  const loading = data.view !== view;
  const items = loading ? [] : data.items;
  const picked = items.filter((i) => selected.has(i.id)).map((i) => i.id);
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  };

  const shownDive = dive ?? data.dive;
  const count = data.counts[view];
  const things = count === 1 ? "guess" : "guesses";
  const LINE: Record<ReviewView, string> = {
    open: `${things} to review${shownDive === null ? "" : ` on Dive\u00a0#${shownDive}`}`,
    filtered: `${things} filtered out${shownDive === null ? "" : ` on Dive\u00a0#${shownDive}`}`,
    archived: `${things} left over from earlier dives`,
    dismissed: `${things} dismissed`,
  };
  const bulk = view !== "dismissed" && (items.length > 0 || (view === "open" && data.counts.open > 0));

  return (
    <div className="flex flex-col gap-5">
      {(view === "open" || view === "filtered") && data.dives.length > 0 && (
        <DivePicker dives={data.dives.map((d) => d.number)} shown={shownDive} onPick={setDive} note={(n) => (n === shownDive ? "" : ` · ${data.dives.find((d) => d.number === n)?.open ?? 0} open`)} />
      )}
      <Views label="Which guesses" value={view} onPick={setView} options={VIEWS.map(([v, label]) => [v, label, data.counts[v]])} />
      <DiveCard
        label="Guesses to review"
        big={num(count)}
        line={LINE[view]}
        sand={
          view === "open" && !loading && data.hidden > 0 ? (
            <p>
              Showing inputs from 2+ players; {data.hidden} {data.hidden === 1 ? "one-off is" : "one-offs are"} hidden.
            </p>
          ) : (
            !loading && count > 0 && <p>That&apos;s the bottom.</p>
          )
        }
      >
        {(bulk || view === "open") && (
          <div className="dv-tools">
            {view === "open" && (
              <label className="dv-check">
                <input type="checkbox" className="h-4 w-4 accent-navy" checked={all} onChange={(e) => setAll(e.target.checked)} />
                Show all, including one-offs
              </label>
            )}
            {bulk && items.length > 0 && (
              <label className="dv-check">
                <input type="checkbox" className="h-4 w-4 accent-navy" checked={picked.length === items.length} onChange={(e) => setSelected(new Set(e.target.checked ? items.map((i) => i.id) : []))} />
                Select all
              </label>
            )}
            {bulk && (
              <div className="dv-actions">
                <button className={danger} disabled={busy || picked.length === 0} onClick={() => post({ action: "dismiss", ids: picked })}>
                  Dismiss selected ({picked.length})
                </button>
                {view === "archived" && (
                  <button className={btn} disabled={busy || picked.length === 0} onClick={() => post({ action: "restore", ids: picked })}>
                    Restore selected
                  </button>
                )}
                {view === "open" && (
                  <button className={danger} disabled={busy || data.dive === null} onClick={() => post({ action: "dismiss-one-offs", dive: data.dive })}>
                    Dismiss all one-offs on this dive
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {!loading && items.length === 0 && (view !== "dismissed" || data.dismissed.length === 0) && <p className="st-pcard dv-empty">{EMPTY[view]}</p>}

        {view === "dismissed" && !loading && data.dismissed.length > 0 && (
          <ul className="dv-list">
            {data.dismissed.map((d) => (
              <li key={d.key} className="st-pcard dv-side">
                <div className="min-w-0">
                  <p className="st-ptext">&ldquo;{d.example}&rdquo;</p>
                  <p className="st-caption">{d.promptText ?? "Every prompt"}</p>
                </div>
                <button className={btn} disabled={busy} onClick={() => post({ action: "undo", key: d.key })}>
                  Undo
                </button>
              </li>
            ))}
          </ul>
        )}

        {items.length > 0 && (
          <ul className="dv-list">
            {items.slice(0, limit).map((u) => (
              <li key={u.id} className="st-pcard" data-picked={selected.has(u.id) || undefined}>
                <div className="flex items-start gap-2.5">
                  <input type="checkbox" aria-label={`Select ${u.example}`} className="mt-1 h-4 w-4 shrink-0 accent-navy" checked={selected.has(u.id)} onChange={() => toggle(u.id)} />
                  <div className="min-w-0 flex-1">
                    <p className="dv-guess">&ldquo;{u.example}&rdquo;</p>
                    <p className="st-caption">{u.promptText}</p>
                  </div>
                  <p className="dv-count">
                    <span className="st-num">{num(u.players)}</span> {u.players === 1 ? "player" : "players"}
                  </p>
                </div>
                <p className="st-caption break-words">
                  Last typed {pacificTime(u.lastAt)}
                  {view === "archived" ? ` · ${u.puzzleNumber ? `Dive #${u.puzzleNumber}` : u.date}` : ""}
                  {u.reason ? ` · ${u.reason}` : ""}
                </p>
                {u.submitted.length > 0 && (
                  <p className="break-words text-sm">
                    Then submitted: <strong>{u.submitted.map((s) => `${s.text}${s.players > 1 ? ` ×${s.players}` : ""}`).join(", ")}</strong>
                  </p>
                )}
                {view === "archived" && (
                  <button className={`${btn} self-start`} disabled={busy} onClick={() => post({ action: "restore", ids: [u.id] })}>
                    Restore
                  </button>
                )}
                <ReviewActions item={u} choices={data.answers[u.promptId] ?? []} dismissable onDone={load} onMsg={onMsg} />
              </li>
            ))}
            <More drawn={Math.min(limit, items.length)} left={items.length - limit} onMore={() => setLimit((n) => n + STEP)} />
          </ul>
        )}
      </DiveCard>
    </div>
  );
}
