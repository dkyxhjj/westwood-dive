"use client";

import { useCallback, useEffect, useState } from "react";
import { DraftDive } from "./DraftDive";
import { btn, call, card } from "./shared";
import { loadDraft, saveDraft, tidy, type BankPrompt, type Slots as DraftSlots } from "@/lib/diveDraft";

interface Dive {
  date: string;
  puzzleNumber: number;
  promptIds: string[];
  locked: { edit: string | null; unpublish: string | null };
  version: number;
  players: number;
  runs: number;
}

interface Schedule {
  today: string;
  tomorrow: string;
  published: Dive[];
  next: string[];
  approved: BankPrompt[];
  names: Record<string, string>;
  perDay: number;
  autoPublish: boolean;
}

const LOCK_TEXT: Record<string, string> = {
  dive_played: "Locked: someone has already played this dive.",
  later_dive_played: "Can't unpublish: a later dive has been played, and its number would change.",
};

const longDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

/** For editing a published dive. One row per slot: pick a prompt (picking one already used swaps the two) or move it. */
function Slots({ ids, data, onChange }: { ids: string[]; data: Schedule; onChange: (ids: string[]) => void }) {
  const swap = (a: number, b: number) => {
    const next = [...ids];
    [next[a], next[b]] = [next[b], next[a]];
    onChange(next);
  };
  const replace = (i: number, id: string) => {
    const other = ids.indexOf(id);
    if (other >= 0) swap(i, other);
    else onChange(ids.map((x, j) => (j === i ? id : x)));
  };
  return (
    <ol className="flex flex-col gap-2">
      {ids.map((id, i) => (
        <li key={i} className="flex items-center gap-1.5">
          <span className="w-4 shrink-0 text-right text-xs text-muted">{i + 1}</span>
          <select aria-label={`Prompt ${i + 1}`} value={id} onChange={(e) => replace(i, e.target.value)} className="field min-w-0 flex-1 px-2 py-1 text-xs">
            {/* a prompt retired since it was published stays visible until replaced */}
            {!data.approved.some((a) => a.id === id) && <option value={id}>{data.names[id] ?? id} (not approved)</option>}
            {data.approved.map((a) => (
              <option key={a.id} value={a.id}>
                {a.text}
              </option>
            ))}
          </select>
          <button className={btn} aria-label={`Move prompt ${i + 1} up`} disabled={i === 0} onClick={() => swap(i, i - 1)}>
            ↑
          </button>
          <button className={btn} aria-label={`Move prompt ${i + 1} down`} disabled={i === ids.length - 1} onClick={() => swap(i, i + 1)}>
            ↓
          </button>
        </li>
      ))}
    </ol>
  );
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
  const [draft, setDraft] = useState<DraftSlots | null>(null); // null: not changed since the page loaded
  const [later, setLater] = useState("");
  const [publishing, setPublishing] = useState<string | null>(null); // date awaiting confirmation
  const [editing, setEditing] = useState<{ date: string; ids: string[] } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => call<Schedule>("/api/admin/schedule").then(setData), []);
  useEffect(() => {
    void load();
  }, [load]);
  if (!data) return null;

  // picks so far, else what was saved last time; blank unless auto publish suggests a dive
  const slots = tidy(draft ?? loadDraft(localStorage) ?? data.next, data.perDay, data.approved.map((p) => p.id));
  const ids = slots.filter((id): id is string => id !== null);
  const left = data.perDay - ids.length;
  const change = (next: DraftSlots) => {
    setDraft(next);
    saveDraft(localStorage, next);
    setPublishing(null); // the question on screen was about the old picks
  };
  const date = later || data.tomorrow;
  const taken = (d: string) => data.published.some((x) => x.date === d);
  const todays = data.published.find((x) => x.date === data.today);
  const replacing = publishing === data.today && !!todays;
  const replaceQuestion = () => {
    const n = todays!.players;
    const played = n === 0 ? "Nobody has played it yet." : `${n} ${n === 1 ? "player has" : "players have"} already played it. Their old scores stay in history, and everyone can play the new one.`;
    return `Replace today's Dive #${todays!.puzzleNumber}? ${played}`;
  };
  /** Same rule as the server: one more than the dive before that day. */
  const numberFor = (d: string) => (data.published.filter((x) => x.date < d).at(-1)?.puzzleNumber ?? 0) + 1;

  async function run(f: () => Promise<unknown>, done: () => void) {
    setBusy(true);
    try {
      await f();
      done();
    } catch (e) {
      onMsg((e as Error).message);
    }
    // reload either way: a dive may have been played since the list was drawn
    await load().catch(() => {});
    setBusy(false);
  }

  const put = (body: object) => call("/api/admin/schedule", { method: "PUT", body: JSON.stringify(body) });

  function dive(d: Dive) {
    if (!data) return null;
    const why = d.locked.edit ?? d.locked.unpublish;
    return (
      <div key={d.date} className={card}>
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold">
            Dive #{d.puzzleNumber}
            <span className="ml-1.5 text-xs font-normal text-muted">v{d.version}</span>
            {d.date === data.today && <span className="ml-2 rounded-full bg-tint/10 px-2 text-xs">today</span>}
          </p>
          <span className="text-right text-xs text-muted">
            {longDate(d.date)} · {d.runs.toLocaleString("en-US")} {d.runs === 1 ? "run" : "runs"}
          </span>
        </div>
        {editing?.date === d.date ? (
          <div className="mt-2 flex flex-col gap-2">
            <Slots ids={editing.ids} data={data} onChange={(next) => setEditing({ date: d.date, ids: next })} />
            <div className="flex gap-2">
              <button className={btn} disabled={busy} onClick={() => run(() => put({ date: d.date, promptIds: editing.ids, edit: true }), () => setEditing(null))}>
                Save changes
              </button>
              <button className={btn} onClick={() => setEditing(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <ol className="mt-1 list-decimal pl-5 text-xs text-muted">
              {d.promptIds.map((id) => (
                <li key={id}>{data.names[id] ?? id}</li>
              ))}
            </ol>
            <div className="mt-2">
              {removing === d.date ? (
                <Confirm
                  question={`Unpublish Dive #${d.puzzleNumber} for ${longDate(d.date)}?`}
                  yes="Yes, unpublish"
                  busy={busy}
                  onNo={() => setRemoving(null)}
                  onYes={() => run(() => call(`/api/admin/schedule/${d.date}`, { method: "DELETE" }), () => setRemoving(null))}
                />
              ) : (
                <div className="flex gap-2">
                  <button className={btn} disabled={!!d.locked.edit} onClick={() => setEditing({ date: d.date, ids: d.promptIds })}>
                    Edit
                  </button>
                  <button className={btn} disabled={!!d.locked.unpublish} onClick={() => setRemoving(d.date)}>
                    Unpublish
                  </button>
                </div>
              )}
              {why && <p className="mt-1.5 text-xs text-muted">{LOCK_TEXT[why]}</p>}
            </div>
          </>
        )}
      </div>
    );
  }

  const current = data.published.filter((d) => d.date >= data.today);
  const past = data.published.filter((d) => d.date < data.today).reverse();
  const ready = left === 0;

  return (
    <div className="flex flex-col gap-2">
      {data.approved.length < data.perDay && (
        <p className="paper px-4 py-2.5 text-sm text-error">
          Only {data.approved.length} approved prompts: a full dive needs {data.perDay}.
        </p>
      )}
      <p className="text-xs text-muted">
        {data.autoPublish ? "Auto publish is on: a day with no dive gets one when a player arrives." : "Nothing is published until you publish it here."}
      </p>

      <h2 className="label mt-2 text-muted">Published</h2>
      {current.length === 0 && <p className="text-sm text-muted">No dive is published for today or later.</p>}
      {current.map(dive)}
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
            {publishing ? (
              <Confirm
                question={replacing ? replaceQuestion() : `Publish Dive #${numberFor(publishing)} for ${longDate(publishing)}?`}
                yes={replacing ? "Yes, replace" : "Yes, publish"}
                busy={busy}
                onNo={() => setPublishing(null)}
                onYes={() =>
                  run(
                    () => put({ date: publishing, promptIds: ids, replace: replacing }),
                    () => {
                      saveDraft(localStorage, []);
                      setDraft(null);
                      setLater("");
                      setPublishing(null);
                    },
                  )
                }
              />
            ) : (
              <>
                <button
                  className="chunk self-start bg-gold px-4 py-2 font-medium text-navy disabled:opacity-40"
                  disabled={!ready}
                  onClick={() => setPublishing(data.today)}
                >
                  Publish for today
                </button>
                {todays && <p className="text-xs text-muted">Today already has Dive #{todays.puzzleNumber}. Publishing replaces it.</p>}
                <div className="flex flex-wrap items-center gap-2">
                  <input type="date" aria-label="Day to publish" min={data.tomorrow} value={date} onChange={(e) => setLater(e.target.value)} className="field px-2 py-1 text-sm" />
                  <button className={btn} disabled={!ready || date < data.tomorrow || taken(date)} onClick={() => setPublishing(date)}>
                    Publish for that day
                  </button>
                </div>
                {taken(date) && <p className="text-xs text-muted">That day already has a dive.</p>}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
