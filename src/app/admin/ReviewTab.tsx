"use client";

import { useCallback, useEffect, useState } from "react";
import { pacificTime } from "@/lib/time";
import { ReviewActions } from "./ReviewActions";
import { btn, call, card, danger } from "./shared";
import type { reviewQueue, ReviewView } from "@/lib/review";

type Queue = Awaited<ReturnType<typeof reviewQueue>>;

const VIEWS: [ReviewView, string][] = [
  ["open", "Open"],
  ["filtered", "Filtered"],
  ["archived", "Archived"],
  ["dismissed", "Dismissed"],
];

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
  const [data, setData] = useState<Queue | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const url = `/api/admin/review?view=${view}${dive === null ? "" : `&dive=${dive}`}${all ? "&all=1" : ""}`;
  const load = useCallback(
    () =>
      call<Queue>(url)
        .then(setData)
        .catch((e: Error) => onMsg(e.message)),
    [url, onMsg],
  );
  useEffect(() => {
    // a selection never carries over to a list it isn't on
    setSelected(new Set());
    void load();
  }, [load]);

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

  if (!data) return null;
  // the list on screen may still be the last view's while the next one loads
  const loading = data.view !== view;
  const items = loading ? [] : data.items;
  const picked = items.filter((i) => selected.has(i.id)).map((i) => i.id);
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {VIEWS.map(([v, label]) => (
          <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={`chunk px-3 py-1 text-xs font-semibold ${view === v ? "bg-gold text-navy" : "bg-cream"}`}>
            {label} ({data.counts[v]})
          </button>
        ))}
      </div>
      {(view === "open" || view === "filtered") && data.dives.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <select aria-label="Dive" value={dive ?? data.dive ?? ""} onChange={(e) => setDive(Number(e.target.value))} className="field px-2 py-1 text-sm">
            {data.dives.map((d, i) => (
              <option key={d.number} value={d.number}>
                Dive #{d.number}
                {i === 0 ? " (current)" : ""} · {d.open} open
              </option>
            ))}
          </select>
          {view === "open" && (
            <label className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4 accent-navy" checked={all} onChange={(e) => setAll(e.target.checked)} />
              Show all, including one-offs
            </label>
          )}
        </div>
      )}
      {view === "open" && !loading && data.hidden > 0 && (
        <p className="text-xs">
          Showing inputs from 2+ players; {data.hidden} {data.hidden === 1 ? "one-off is" : "one-offs are"} hidden.
        </p>
      )}

      {view !== "dismissed" && (items.length > 0 || (view === "open" && data.counts.open > 0)) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {items.length > 0 && (
            <label className="flex items-center gap-2 pr-2">
              <input type="checkbox" className="h-4 w-4 accent-navy" checked={picked.length === items.length} onChange={(e) => setSelected(new Set(e.target.checked ? items.map((i) => i.id) : []))} />
              Select all
            </label>
          )}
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

      {!loading && items.length === 0 && (view !== "dismissed" || data.dismissed.length === 0) && <p className="text-muted">{EMPTY[view]}</p>}

      {view === "dismissed" && !loading && (
        <ul className="flex flex-col gap-2">
          {data.dismissed.map((d) => (
            <li key={d.key} className={`${card} flex items-center justify-between gap-3`}>
              <div>
                <p className="font-semibold">&ldquo;{d.example}&rdquo;</p>
                <p className="text-xs text-muted">{d.promptText ?? "Every prompt"}</p>
              </div>
              <button className={btn} disabled={busy} onClick={() => post({ action: "undo", key: d.key })}>
                Undo
              </button>
            </li>
          ))}
        </ul>
      )}

      <ul className="flex flex-col gap-2">
        {items.map((u) => (
          <li key={u.id} className={card}>
            <div className="flex items-start gap-3">
              <input type="checkbox" aria-label={`Select ${u.example}`} className="mt-1 h-4 w-4 shrink-0 accent-navy" checked={selected.has(u.id)} onChange={() => toggle(u.id)} />
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold">&ldquo;{u.example}&rdquo;</p>
                <p className="text-xs text-muted">
                  {u.players} {u.players === 1 ? "player" : "players"} · last typed {pacificTime(u.lastAt)}
                  {view === "archived" ? ` · ${u.puzzleNumber ? `Dive #${u.puzzleNumber}` : u.date}` : ""}
                  {u.reason ? ` · ${u.reason}` : ""}
                </p>
                <p className="mb-2 text-xs text-muted">{u.promptText}</p>
                {u.submitted.length > 0 && (
                  <p className="mb-2 break-words text-xs">Then submitted: {u.submitted.map((s) => `${s.text}${s.players > 1 ? ` ×${s.players}` : ""}`).join(", ")}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {view === "archived" && (
                    <button className={btn} disabled={busy} onClick={() => post({ action: "restore", ids: [u.id] })}>
                      Restore
                    </button>
                  )}
                  <ReviewActions item={u} choices={data.answers[u.promptId] ?? []} dismissable onDone={load} onMsg={onMsg} />
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
