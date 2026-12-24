"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DraftDive } from "./DraftDive";
import { MatchReport, runCheck } from "./MatchReport";
import { btn, call, primary, danger } from "./shared";
import { plural } from "./stats/shared";
import { DepthRow, DiveCard } from "./Water";
import { loadDraft, saveDraft, tidy, type BankPrompt, type Slots } from "@/lib/diveDraft";
import type { CheckReport } from "@/lib/promptCheck";
import { pacificDayTime, pacificInput } from "@/lib/time";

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
  scheduled: { puzzleNumber: number; promptIds: string[]; at: number } | null;
}

function Confirm({ question, yes, onYes, onNo, busy, destructive }: { question: string; yes: string; onYes: () => void; onNo: () => void; busy: boolean; destructive?: boolean }) {
  return (
    <div role="alertdialog" aria-label={question} className="flex flex-col gap-2">
      <p className="text-sm font-semibold">{question}</p>
      <div className="flex gap-2">
        <button className={destructive ? danger : primary} disabled={busy} onClick={onYes}>
          {yes}
        </button>
        <button className={btn} onClick={onNo}>
          Cancel
        </button>
      </div>
    </div>
  );
}

type Send = (url: string, method: string, body: object | undefined, used?: boolean) => Promise<void>;

function TimeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted">
      Date and time, Pacific (PT)
      <input type="datetime-local" value={value} min={pacificInput(Date.now())} onChange={(e) => onChange(e.target.value)} className="field px-2 py-1 text-sm" />
    </label>
  );
}

function ScheduleDialog({ number, goesLive, notes, busy, onSchedule, onNow, onClose }: { number: number; goesLive: string; notes: React.ReactNode; busy: boolean; onSchedule: (at: string) => void; onNow: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState("");
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} onClose={onClose} aria-label={`Schedule Dive #${number}`} className="paper m-auto w-[min(26rem,calc(100vw-2rem))] p-4 text-navy backdrop:bg-black/50">
      <div className="flex flex-col gap-3">
        <p className="font-semibold">Schedule Dive #{number}</p>
        <TimeField value={at} onChange={setAt} />
        <p className="text-xs text-muted">When it goes live, it&apos;s published just like by hand{goesLive}.</p>
        {notes}
        <div className="flex flex-wrap gap-2">
          <button className="chunk bg-gold px-4 py-1.5 text-sm font-medium text-navy disabled:opacity-40" disabled={busy || !at} onClick={() => onSchedule(at)}>
            Schedule
          </button>
          <button className={btn} disabled={busy} onClick={onNow}>
            Publish now
          </button>
          <button className={btn} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </dialog>
  );
}

function Scheduled({ scheduled, names, goesLive, busy, send }: { scheduled: NonNullable<Schedule["scheduled"]>; names: Record<string, string>; goesLive: string; busy: boolean; send: Send }) {
  const [doing, setDoing] = useState<"edit" | "cancel" | "publish" | null>(null);
  const [at, setAt] = useState(() => pacificInput(scheduled.at));
  const n = scheduled.puzzleNumber;
  return (
    <DiveCard
      label={`Scheduled Dive #${n}`}
      big={`Dive #${n}`}
      line={`goes live ${pacificDayTime(scheduled.at)}`}
      sand={
        <div className="flex flex-col gap-2">
          {doing === null && (
            <div className="flex flex-wrap gap-2">
              <button className={btn} onClick={() => setDoing("edit")}>
                Edit time
              </button>
              <button className={danger} onClick={() => setDoing("cancel")}>
                Cancel
              </button>
              <button className={btn} onClick={() => setDoing("publish")}>
                Publish now
              </button>
            </div>
          )}
          {doing === "edit" && (
            <div className="flex flex-col items-start gap-2">
              <TimeField value={at} onChange={setAt} />
              <div className="flex gap-2">
                <button className={primary} disabled={busy || !at} onClick={() => send("/api/admin/schedule/next", "PATCH", { at })}>
                  Save time
                </button>
                <button className={btn} onClick={() => setDoing(null)}>
                  Back
                </button>
              </div>
            </div>
          )}
          {doing === "cancel" && <Confirm destructive question={`Cancel the scheduled Dive #${n}?`} yes="Yes, cancel it" busy={busy} onNo={() => setDoing(null)} onYes={() => send("/api/admin/schedule/next", "DELETE", undefined)} />}
          {doing === "publish" && <Confirm question={`Publish Dive #${n} now? It goes live${goesLive}.`} yes="Yes, publish" busy={busy} onNo={() => setDoing(null)} onYes={() => send("/api/admin/schedule/publish", "POST", undefined)} />}
        </div>
      }
    >
      <PromptList ids={scheduled.promptIds} names={names} />
    </DiveCard>
  );
}

/** A dive's prompts, each on the band for its depth. */
function PromptList({ ids, names }: { ids: string[]; names: Record<string, string> }) {
  return (
    <ol className="dv-depths">
      {ids.map((id, i) => (
        <DepthRow key={id} i={i} n={ids.length}>
          <p className="st-ptext">{names[id] ?? id}</p>
        </DepthRow>
      ))}
    </ol>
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
  const slots = tidy(
    draft ?? loadDraft(localStorage),
    data.perDive,
    data.approved.map((p) => p.id),
  );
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
  const scheduled = data.scheduled;

  const goesLive = current ? `, and Dive #${current.puzzleNumber} closes and its answers are revealed` : "";

  function question() {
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

  /** Sends one change to the schedule; `used` empties the draft it was made from. */
  const notes = (
    <>
      {asking && testing && <p className="text-xs text-muted">Checking matching…</p>}
      {asking && failing.length > 0 && (
        <p className="text-sm font-semibold text-error">
          Warning: {failing.length} of these prompts {failing.length === 1 ? "has" : "have"} matching problems. You can still publish.
        </p>
      )}
    </>
  );

  async function send(url: string, method: string, body: object | undefined, used = false) {
    setBusy(true);
    try {
      await call(url, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      if (used) {
        saveDraft(localStorage, []);
        setDraft(null);
      }
    } catch (e) {
      onMsg((e as Error).message);
    }
    setAsking(null);
    // reload either way: the current dive may have changed since the list was drawn
    await load().catch(() => {});
    setBusy(false);
  }
  const replace = () => send("/api/admin/schedule", "PUT", { promptIds: ids, number: current!.puzzleNumber, replace: true }, true);

  return (
    <div className="flex flex-col gap-5">
      {data.approved.length < data.perDive && (
        <p className="paper px-4 py-2.5 text-sm text-error">
          Only {data.approved.length} approved prompts: a full dive needs {data.perDive}.
        </p>
      )}

      {current ? (
        <DiveCard
          label="Published dive"
          big={`Dive #${current.puzzleNumber}`}
          line={`is live, with ${plural(current.runs, "run")} so far`}
          sand={
            <p>
              Nothing changes until you publish it here. The current dive stays live until then.
              {current.version > 1 && ` This is version ${current.version}.`}
            </p>
          }
        >
          <PromptList ids={current.promptIds} names={data.names} />
        </DiveCard>
      ) : (
        <p className="st-quiet">Nothing is published yet.</p>
      )}

      {scheduled && <Scheduled key={scheduled.at} scheduled={scheduled} names={data.names} goesLive={goesLive} busy={busy} send={send} />}

      <DiveCard
        label="Next dive (draft)"
        big={`Dive #${scheduled ? scheduled.puzzleNumber + 1 : next}`}
        line={left > 0 ? `is a draft, with ${plural(left, "slot")} left to fill` : "is a draft, with every slot filled"}
        sand={
          data.approved.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="dv-actions">
                <button className={primary} disabled={left > 0 || testing} onClick={test}>
                  {testing ? "Testing…" : "Test this dive"}
                </button>
                <button className={btn} disabled={ids.length === 0} onClick={() => change(slots.map(() => null))}>
                  Clear all
                </button>
              </div>
              {tested?.map((r) => (
                <details key={r.promptId}>
                  <summary className={`text-xs font-semibold ${r.failed ? "text-error" : "text-success"}`}>
                    {r.failed ? `${r.failed} failed` : "OK"}: {r.text}
                  </summary>
                  <div className="st-pcard dv-report">
                    <MatchReport report={r} onChanged={test} />
                  </div>
                </details>
              ))}
              {asking === "replace" && notes}
              {asking === "new" ? (
                <ScheduleDialog
                  number={next}
                  notes={notes}
                  goesLive={goesLive}
                  busy={busy || testing}
                  onClose={() => setAsking(null)}
                  onSchedule={(at) => send("/api/admin/schedule/next", "POST", { promptIds: ids, number: next, at }, true)}
                  onNow={() => send("/api/admin/schedule", "PUT", { promptIds: ids, number: next }, true)}
                />
              ) : asking ? (
                <Confirm question={question()} yes="Yes, replace" busy={busy || testing} onNo={() => setAsking(null)} onYes={replace} />
              ) : (
                <div className="flex flex-col items-start gap-2">
                  <button className="chunk bg-gold px-4 py-2 font-medium text-navy disabled:opacity-40" disabled={left > 0 || !!scheduled} onClick={() => ask("new")}>
                    Schedule next dive
                  </button>
                  {scheduled && <p className="text-xs">Dive #{scheduled.puzzleNumber} is already scheduled. Cancel or publish it to schedule another.</p>}
                  <button className={btn} disabled={left > 0 || !current} onClick={() => ask("replace")}>
                    Replace current dive
                  </button>
                </div>
              )}
            </div>
          )
        }
      >
        {data.approved.length === 0 ? <p className="st-pcard dv-empty">Approve a prompt to start a dive.</p> : <DraftDive slots={slots} bank={data.approved} onChange={change} />}
      </DiveCard>

      {past.length > 0 && (
        <details className="paper st-card dv-past">
          <summary className="st-h">Past dives ({past.length})</summary>
          {past.map((d) => (
            <details key={d.puzzleNumber}>
              <summary>
                <strong>Dive #{d.puzzleNumber}</strong>
                <span className="st-caption">
                  {plural(d.runs, "run")} · v{d.version}
                </span>
              </summary>
              <ol className="list-decimal pl-6 text-sm">
                {d.promptIds.map((id) => (
                  <li key={id}>{data.names[id] ?? id}</li>
                ))}
              </ol>
            </details>
          ))}
        </details>
      )}
    </div>
  );
}
