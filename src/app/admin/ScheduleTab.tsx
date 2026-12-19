"use client";

import { useCallback, useEffect, useState } from "react";
import { DraftDive } from "./DraftDive";
import { MatchReport, runCheck } from "./MatchReport";
import { btn, call, card } from "./shared";
import { loadDraft, saveDraft, tidy, type BankPrompt, type Slots } from "@/lib/diveDraft";
import type { CheckReport } from "@/lib/promptCheck";

interface Dive {
  puzzleNumber: number;
  promptIds: string[];
  version: number;
  players: number;
  runs: number;
}

interface Schedule {
  published: Dive[];
  approved: BankPrompt[];
  names: Record<string, string>;
  perDive: number;
}

function Confirm({ question, yes, onYes, onNo, busy }: { question: string; yes: string; onYes: () => void; onNo: () => void; busy: boolean }) {
  return (
    <div role="alertdialog" aria-label={question} className="flex flex-col gap-2">
      <p className="text-sm font-semibold">{question}</p>
      <div className="flex gap-2">
        <button className="chunk bg-gold px-3 py-1 text-xs font-medium text-navy disabled:opacity-40" disabled={busy} onClick={onYes}>
          {yes}
        </button>
        <button className={btn} onClick={onNo}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function ScheduleTab({ onMsg }: { onMsg: (m: string) => void }) {
  const [data, setData] = useState<Schedule | null>(null);
  const [draft, setDraft] = useState<Slots | null>(null); // null: not changed since the page loaded
  const [asking, setAsking] = useState<"new" | "replace" | null>(null);
  const [busy, setBusy] = useState(false);
  /** The matching check of the picks it was run on. */
  const [checked, setChecked] = useState<{ ids: string; reports: CheckReport[] | null } | null>(null);
  const load = useCallback(() => call<Schedule>("/api/admin/schedule").then(setData), []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!data) return null;

  // picks so far, else what was saved last time, else blank
  const slots = tidy(draft ?? loadDraft(localStorage), data.perDive, data.approved.map((p) => p.id));
  const ids = slots.filter((id): id is string => id !== null);
  const left = data.perDive - ids.length;
  const change = (next: Slots) => {
    setDraft(next);
    saveDraft(localStorage, next);
    setAsking(null); // the question on screen was about the old picks
  };
  const current = data.published.at(-1);
  const past = data.published.slice(0, -1).reverse();
  const next = (current?.puzzleNumber ?? 0) + 1;

  function question() {
    if (asking === "new") {
      return `Publish Dive #${next} as a new dive? It goes live now${current ? `, and Dive #${current.puzzleNumber} closes and its answers are revealed` : ""}.`;
    }
    const n = current!.players;
    const played = n === 0 ? "Nobody has played it yet." : `${n} ${n === 1 ? "player has" : "players have"} already played it. Their old scores stay in history, and everyone can play the new one.`;
    return `Replace the current Dive #${current!.puzzleNumber}? ${played}`;
  }

  const tested = checked?.ids === ids.join() ? checked.reports : null;
  const testing = checked?.ids === ids.join() && !checked.reports;
  const failing = tested?.filter((r) => r.failed > 0) ?? [];
  async function test() {
    const key = ids.join();
    setChecked({ ids: key, reports: null });
    try {
      setChecked({ ids: key, reports: await runCheck(ids) });
    } catch (e) {
      setChecked(null);
      onMsg((e as Error).message);
    }
  }
  /** Asks, and checks the picks meanwhile: a problem warns but never blocks. */
  const ask = (kind: "new" | "replace") => {
    setAsking(kind);
    void test();
  };

  async function publish() {
    const replace = asking === "replace";
    setBusy(true);
    try {
      await call("/api/admin/schedule", { method: "PUT", body: JSON.stringify({ promptIds: ids, number: replace ? current!.puzzleNumber : next, replace }) });
      saveDraft(localStorage, []);
      setDraft(null);
    } catch (e) {
      onMsg((e as Error).message);
    }
    setAsking(null);
    // reload either way: the current dive may have changed since the list was drawn
    await load().catch(() => {});
    setBusy(false);
  }

  function dive(d: Dive) {
    if (!data) return null;
    return (
      <div key={d.puzzleNumber} className={card}>
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold">
            Dive #{d.puzzleNumber}
            <span className="ml-1.5 text-xs font-normal text-muted">v{d.version}</span>
            {d === current && <span className="ml-2 rounded-full bg-tint/10 px-2 text-xs">current</span>}
          </p>
          <span className="text-right text-xs text-muted">
            {d.runs.toLocaleString("en-US")} {d.runs === 1 ? "run" : "runs"}
          </span>
        </div>
        <ol className="mt-1 list-decimal pl-5 text-xs text-muted">
          {d.promptIds.map((id) => (
            <li key={id}>{data.names[id] ?? id}</li>
          ))}
        </ol>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {data.approved.length < data.perDive && (
        <p className="paper px-4 py-2.5 text-sm text-error">
          Only {data.approved.length} approved prompts: a full dive needs {data.perDive}.
        </p>
      )}
      <p className="text-xs text-muted">Nothing changes until you publish it here. The current dive stays live until then.</p>

      <h2 className="label mt-2 text-muted">Published</h2>
      {current ? dive(current) : <p className="text-sm text-muted">Nothing is published yet.</p>}
      {past.length > 0 && (
        <details>
          <summary className="chunk w-fit bg-cream px-4 py-1.5 text-sm font-semibold">Past dives ({past.length})</summary>
          <div className="mt-2 flex flex-col gap-2">{past.map(dive)}</div>
        </details>
      )}

      <h2 className="label mt-4 text-muted">Next dive (draft)</h2>
      <div className={`${card} flex flex-col gap-3`}>
        {data.approved.length === 0 ? (
          <p className="text-sm text-muted">Approve a prompt to start a dive.</p>
        ) : (
          <>
            <DraftDive slots={slots} bank={data.approved} onChange={change} />
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted">{left > 0 ? `${left} ${left === 1 ? "slot" : "slots"} left to fill before you can publish.` : "All slots filled."}</p>
              <button className={`${btn} shrink-0 whitespace-nowrap`} disabled={ids.length === 0} onClick={() => change(slots.map(() => null))}>
                Clear all
              </button>
            </div>
            <button className={`${btn} self-start`} disabled={left > 0 || testing} onClick={test}>
              {testing ? "Testing…" : "Test this dive"}
            </button>
            {tested?.map((r) => (
              <details key={r.promptId}>
                <summary className={`text-xs font-semibold ${r.failed ? "text-error" : ""}`}>
                  {r.failed ? `${r.failed} failed` : "OK"}: {r.text}
                </summary>
                <MatchReport report={r} onAdded={test} />
              </details>
            ))}
            {asking && testing && <p className="text-xs text-muted">Checking matching…</p>}
            {asking && failing.length > 0 && (
              <p className="text-sm font-semibold text-error">
                Warning: {failing.length} of these prompts {failing.length === 1 ? "has" : "have"} matching problems. You can still publish.
              </p>
            )}
            {asking ? (
              <Confirm question={question()} yes={asking === "replace" ? "Yes, replace" : "Yes, publish"} busy={busy || testing} onNo={() => setAsking(null)} onYes={publish} />
            ) : (
              <div className="flex flex-col items-start gap-2">
                <button className="chunk bg-gold px-4 py-2 font-medium text-navy disabled:opacity-40" disabled={left > 0} onClick={() => ask("new")}>
                  Publish as new dive
                </button>
                <button className={btn} disabled={left > 0 || !current} onClick={() => ask("replace")}>
                  Replace current dive
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
