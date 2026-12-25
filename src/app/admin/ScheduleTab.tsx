"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DraftDive } from "./DraftDive";
import { MatchReport, runCheck } from "./MatchReport";
import { btn, call, primary, danger } from "./shared";
import { plural } from "./stats/shared";
import { DepthRow, DiveCard } from "./Water";
import { loadDraft, saveDraft, tidy, type BankPrompt, type Slots } from "@/lib/diveDraft";
import type { CheckReport } from "@/lib/promptCheck";
import { nextSlot, pacificDay, pacificDayTime } from "@/lib/time";

interface Dive {
  puzzleNumber: number;
  promptIds: string[];
  version: number;
  players: number;
  runs: number;
}

interface Queued {
  puzzleNumber: number;
  promptIds: string[];
  at: number;
}

interface Schedule {
  published: Dive[];
  approved: BankPrompt[];
  names: Record<string, string>;
  perDive: number;
  /** Queued dives, first to go live first. */
  queue: Queued[];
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

type Send = (url: string, method: string, body: object | undefined, used?: boolean) => Promise<boolean>;

function AddDialog({ number, at, first, goesLive, notes, busy, onAdd, onNow, onClose }: { number: number; at: number; first: boolean; goesLive: string; notes: React.ReactNode; busy: boolean; onAdd: () => void; onNow: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} onClose={onClose} aria-label={`Add Dive #${number} to the queue`} className="paper m-auto w-[min(26rem,calc(100vw-2rem))] p-4 text-navy backdrop:bg-black/50">
      <div className="flex flex-col gap-3">
        <p className="font-semibold">Add Dive #{number} to the queue?</p>
        <p className="text-sm">It goes live {pacificDayTime(at)}, the next free night.</p>
        <p className="text-xs text-muted">When it goes live, it&apos;s published just like by hand{goesLive}.</p>
        {notes}
        <div className="flex flex-wrap gap-2">
          <button className="chunk bg-gold px-4 py-1.5 text-sm font-medium text-navy disabled:opacity-40" disabled={busy} onClick={onAdd}>
            Add to queue
          </button>
          {first && (
            <button className={btn} disabled={busy} onClick={onNow}>
              Publish now
            </button>
          )}
          <button className={btn} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** One queued dive: its number and time, opening to its prompts and what can be done with it. */
function QueueRow({ dive, i, count, names, goesLive, busy, editing, send, onEdit }: { dive: Queued; i: number; count: number; names: Record<string, string>; goesLive: string; busy: boolean; editing: boolean; send: Send; onEdit: () => void }) {
  const [doing, setDoing] = useState<"remove" | "publish" | null>(null);
  const n = dive.puzzleNumber;
  const url = `/api/admin/schedule/queue/${n}`;
  const was = dive.promptIds;
  return (
    <details className="dv-queued">
      <summary>
        <strong>Dive #{n}</strong>, {pacificDayTime(dive.at)}
        {editing && <span className="st-caption">editing below</span>}
      </summary>
      <ol className="list-decimal pl-6 text-sm">
        {dive.promptIds.map((id) => (
          <li key={id}>{names[id] ?? id}</li>
        ))}
      </ol>
      {doing === null && (
        <div className="dv-actions">
          <button className={btn} disabled={busy || editing} onClick={onEdit}>
            Edit prompts
          </button>
          <button className={btn} disabled={busy || i === 0} onClick={() => send(`${url}/move`, "POST", { was, by: -1 })}>
            Move up
          </button>
          <button className={btn} disabled={busy || i === count - 1} onClick={() => send(`${url}/move`, "POST", { was, by: 1 })}>
            Move down
          </button>
          <button className={danger} disabled={busy} onClick={() => setDoing("remove")}>
            Remove
          </button>
          {i === 0 && (
            <button className={btn} disabled={busy} onClick={() => setDoing("publish")}>
              Publish now
            </button>
          )}
        </div>
      )}
      {doing === "remove" && (
        <Confirm
          destructive
          question={`Remove Dive #${n} from the queue?${i < count - 1 ? " The dives after it move up a number and a night." : ""}`}
          yes="Yes, remove it"
          busy={busy}
          onNo={() => setDoing(null)}
          onYes={() => send(`${url}?was=${encodeURIComponent(was.join(","))}`, "DELETE", undefined)}
        />
      )}
      {doing === "publish" && <Confirm question={`Publish Dive #${n} now? It goes live${goesLive}. The rest of the queue keeps its times.`} yes="Yes, publish" busy={busy} onNo={() => setDoing(null)} onYes={() => send("/api/admin/schedule/publish", "POST", { number: n })} />}
    </details>
  );
}

/** The queue, under the live dive: what goes live each night at 9 PM. */
function UpNext({ queue, live, names, goesLive, busy, editing, send, onEdit }: { queue: Queued[]; live: number | null; names: Record<string, string>; goesLive: string; busy: boolean; editing: number | null; send: Send; onEdit: (d: Queued) => void }) {
  const last = queue.at(-1);
  return (
    <section className="paper st-card dv-queue" aria-label="Up next">
      <h2 className="st-h">Up next</h2>
      <p className="text-sm">
        {last ? `${plural(queue.length, "dive")} queued, covered through ${pacificDay(last.at)}` : `Nothing queued.${live ? ` Dive #${live} stays live.` : ""}`}
      </p>
      {queue.map((d, i) => (
        <QueueRow key={`${d.puzzleNumber}-${d.promptIds.join()}`} dive={d} i={i} count={queue.length} names={names} goesLive={i === 0 ? goesLive : ""} busy={busy} editing={editing === d.puzzleNumber} send={send} onEdit={() => onEdit(d)} />
      ))}
    </section>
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
  /** A queued dive whose prompts are being changed, in the draft's place. */
  const [editing, setEditing] = useState<{ number: number; was: string[]; slots: Slots } | null>(null);
  const [asking, setAsking] = useState<"new" | "replace" | "edit" | null>(null);
  const [busy, setBusy] = useState(false);
  /** The matching check of the picks it was run on. */
  const [checked, setChecked] = useState<{ ids: string; reports: CheckReport[] | null } | null>(null);
  const load = useCallback(() => call<Schedule>("/api/admin/schedule").then(setData), []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!data) return null;

  // a prompt in a queued dive can't go in another one: only the dive being edited keeps its own
  const bank = data.approved.filter((p) => p.queued === null || p.queued === editing?.number);
  // picks so far, else what was saved last time, else blank
  const slots = tidy(
    editing ? editing.slots : (draft ?? loadDraft(localStorage)),
    data.perDive,
    bank.map((p) => p.id),
  );
  const ids = slots.filter((id): id is string => id !== null);
  const left = data.perDive - ids.length;
  const change = (next: Slots) => {
    if (editing) setEditing({ ...editing, slots: next });
    else {
      setDraft(next);
      saveDraft(localStorage, next);
    }
    setAsking(null); // the question on screen was about the old picks
  };
  const current = data.published.at(-1);
  const past = data.published.slice(0, -1).reverse();
  const queue = data.queue;
  const next = (current?.puzzleNumber ?? 0) + 1 + queue.length;
  const nextAt = nextSlot(Math.max(Date.now(), queue.at(-1)?.at ?? 0));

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
  const ask = (kind: "new" | "replace" | "edit") => {
    setAsking(kind);
    void test();
  };

  const notes = (
    <>
      {asking && testing && <p className="text-xs text-muted">Checking matching…</p>}
      {asking && failing.length > 0 && (
        <p className="text-sm font-semibold text-error">
          Warning: {failing.length} of these prompts {failing.length === 1 ? "has" : "have"} matching problems. You can still {asking === "new" ? "add it" : asking === "edit" ? "save" : "publish"}.
        </p>
      )}
    </>
  );

  /** Sends one change to the schedule; `used` empties the draft it was made from. True if it was saved. */
  async function send(url: string, method: string, body: object | undefined, used = false) {
    setBusy(true);
    let ok = false;
    try {
      await call(url, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      ok = true;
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
    return ok;
  }
  const replace = () => send("/api/admin/schedule", "PUT", { promptIds: ids, number: current!.puzzleNumber, replace: true }, true);
  async function saveEdit() {
    if (await send(`/api/admin/schedule/queue/${editing!.number}`, "PATCH", { promptIds: ids, was: editing!.was })) setEditing(null);
  }
  const startEdit = (d: Queued) => {
    setEditing({ number: d.puzzleNumber, was: d.promptIds, slots: d.promptIds });
    setAsking(null);
  };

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
              {queue[0] ? `It stays live until Dive #${queue[0].puzzleNumber} goes up ${pacificDayTime(queue[0].at)}.` : "Nothing is queued, so it stays live until you publish another."}
              {current.version > 1 && ` This is version ${current.version}.`}
            </p>
          }
        >
          <PromptList ids={current.promptIds} names={data.names} />
        </DiveCard>
      ) : (
        <p className="st-quiet">Nothing is published yet.</p>
      )}

      <UpNext queue={queue} live={current?.puzzleNumber ?? null} names={data.names} goesLive={goesLive} busy={busy} editing={editing?.number ?? null} send={send} onEdit={startEdit} />

      <DiveCard
        label={editing ? `Editing Dive #${editing.number}` : "Next dive (draft)"}
        big={`Dive #${editing ? editing.number : next}`}
        line={editing ? "is queued: change its prompts, then save" : left > 0 ? `is a draft, with ${plural(left, "slot")} left to fill` : "is a draft, with every slot filled"}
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
              {editing ? (
                asking === "edit" ? (
                  <>
                    {notes}
                    <Confirm question={`Save these prompts to Dive #${editing.number}? Its number and time stay.`} yes="Yes, save" busy={busy || testing} onNo={() => setAsking(null)} onYes={saveEdit} />
                  </>
                ) : (
                  <div className="dv-actions">
                    <button className="chunk bg-gold px-4 py-2 font-medium text-navy disabled:opacity-40" disabled={left > 0} onClick={() => ask("edit")}>
                      Save Dive #{editing.number}
                    </button>
                    <button className={btn} onClick={() => setEditing(null)}>
                      Stop editing
                    </button>
                  </div>
                )
              ) : (
                <>
                  {asking === "replace" && notes}
                  {asking === "new" ? (
                    <AddDialog
                      number={next}
                      at={nextAt}
                      first={queue.length === 0}
                      notes={notes}
                      goesLive={goesLive}
                      busy={busy || testing}
                      onClose={() => setAsking(null)}
                      onAdd={() => send("/api/admin/schedule/queue", "POST", { promptIds: ids, number: next }, true)}
                      onNow={() => send("/api/admin/schedule", "PUT", { promptIds: ids, number: next }, true)}
                    />
                  ) : asking ? (
                    <Confirm question={question()} yes="Yes, replace" busy={busy || testing} onNo={() => setAsking(null)} onYes={replace} />
                  ) : (
                    <div className="flex flex-col items-start gap-2">
                      <button className="chunk bg-gold px-4 py-2 font-medium text-navy disabled:opacity-40" disabled={left > 0} onClick={() => ask("new")}>
                        Add to queue
                      </button>
                      <button className={btn} disabled={left > 0 || !current} onClick={() => ask("replace")}>
                        Replace current dive
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )
        }
      >
        {data.approved.length === 0 ? <p className="st-pcard dv-empty">Approve a prompt to start a dive.</p> : <DraftDive slots={slots} bank={bank} onChange={change} />}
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
