"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnswerDialog } from "./AnswerDialog";
import { AnswerList } from "./AnswerList";
import { DeletePromptDialog } from "./DeletePromptDialog";
import { SearchBar } from "./SearchBar";
import { promptMatches } from "@/lib/adminSearch";
import { statusSave } from "@/lib/promptToast";
import { MatchTest } from "./MatchTest";
import { PromptToast, type Toast } from "./PromptToast";
import { ReviewTab } from "./ReviewTab";
import { ScheduleTab } from "./ScheduleTab";
import { PlayersTab } from "./PlayersTab";
import { StatsTab } from "./StatsTab";
import { TierChip } from "./Tier";
import { SettingsTab } from "./SettingsTab";
import { num, plural } from "./stats/shared";
import { FIRST_TAB, TAB_ROWS, type Tab } from "./tabs";
import { DiveCard, Views } from "./Water";
import { ApiError, btn, call, forget, post, primary, danger, dangerOutline } from "./shared";
import { shelfOf, tierList, type PromptRow, type Shelf } from "@/lib/promptList";
import { TIERS } from "@/lib/scoring";
import type { PreviewRow, Problem } from "@/lib/importAnswers";
import type { OverwritePlan, OverwriteTarget } from "@/lib/importPrompt";
import { OverwritePanel, PromptPicker } from "./ImportOverwrite";
import type { Prompt } from "@/lib/types";

/** How old the Reports badge and the runs line may get before changing tabs refreshes them. */
const COUNTS_MS = 60_000;

export function AdminPanel() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>(FIRST_TAB);
  const [msg, setMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<(Toast & { key: number }) | null>(null);
  /** The prompt "View" asked for, until the Prompts tab has opened it. */
  const [viewing, setViewing] = useState<string | null>(null);
  const showToast = useCallback((t: Toast) => setToast({ ...t, key: Date.now() }), []);
  const closeToast = useCallback(() => setToast(null), []);
  const viewed = useCallback(() => setViewing(null), []);

  const [reportCount, setReportCount] = useState(0);
  const [stats, setStats] = useState<{ total: number; dive: number } | null>(null);
  /** The dive Stats and Players show (null: the current one), kept while switching tabs. */
  const [dive, setDive] = useState<number | null>(null);
  /** Every dive number, newest first, from the Stats summary. */
  const [dives, setDives] = useState<number[]>([]);
  const gotDives = useCallback((next: number[]) => setDives((had) => (had.join() === next.join() ? had : next)), []);

  useEffect(() => {
    call("/api/admin/session")
      .then(() => setAuthed(true))
      .catch(() => setAuthed(false));
  }, []);

  // refreshed on changing tabs, but not on every one: they'd slow down the tab being opened
  const counted = useRef(0);
  useEffect(() => {
    if (!authed || Date.now() - counted.current < COUNTS_MS) return;
    counted.current = Date.now();
    call<{ count: number }>("/api/admin/reports")
      .then((r) => setReportCount(r.count))
      .catch(() => {});
    call<{ total: number; dive: number }>("/api/admin/stats")
      .then(setStats)
      .catch(() => {});
  }, [authed, tab]);

  if (authed === null) return null;
  if (!authed) return <Login onDone={() => setAuthed(true)} />;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-medium text-heading">Admin</h1>
        <button
          className={btn}
          onClick={async () => {
            await call("/api/admin/logout", { method: "POST" });
            forget();
            counted.current = 0;
            setAuthed(false);
          }}
        >
          Sign out
        </button>
      </div>
      {/* two rows of four, the same on every screen; every tab is the same width */}
      <nav aria-label="Admin sections" className="admin-tabs paper flex flex-col gap-2 p-1.5">
        {TAB_ROWS.map((row) => (
          <div key={row[0]} className="grid grid-cols-4 gap-x-1.5">
            {row.map((t) => (
              <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? "page" : undefined} className={`admin-tab relative min-h-11 min-w-0 whitespace-nowrap px-0 capitalize text-navy ${tab === t ? "chunk bg-gold" : "tab"}`}>
                {t}
                {t === "reports" && reportCount > 0 && (
                  <>
                    <span className="sr-only"> ({reportCount})</span>
                    <span aria-hidden className="admin-tab-count">
                      {reportCount > 99 ? "99+" : reportCount}
                    </span>
                  </>
                )}
              </button>
            ))}
          </div>
        ))}
      </nav>
      {msg && (
        <p className="paper px-4 py-2.5 text-sm text-error" onClick={() => setMsg(null)}>
          {msg}
        </p>
      )}
      {tab === "review" && <ReviewTab onMsg={setMsg} />}
      {tab === "reports" && <Reports onMsg={setMsg} onCount={setReportCount} />}
      {tab === "stats" && <StatsTab dive={dive} dives={dives} onPick={setDive} onDives={gotDives} onPlayers={() => setTab("players")} onMsg={setMsg} />}
      {tab === "players" && <PlayersTab dive={dive} dives={dives} onPick={setDive} onDives={gotDives} onMsg={setMsg} />}
      {tab === "prompts" && <Prompts onMsg={setMsg} onSaved={showToast} view={viewing} onViewed={viewed} onSchedule={() => setTab("schedule")} />}
      {tab === "schedule" && <ScheduleTab onMsg={setMsg} />}
      {tab === "import" && <Import onMsg={setMsg} onSaved={showToast} />}
      {tab === "settings" && <SettingsTab onMsg={setMsg} />}
      {/* the Stats tab says all this itself */}
      {stats && tab !== "stats" && (
        <p className="st-quiet">
          {plural(stats.dive, "run")} on this dive, {num(stats.total)} all time.
        </p>
      )}
      {toast && (
        <PromptToast
          key={toast.key}
          toast={toast}
          onClose={closeToast}
          onView={(id) => {
            setViewing(id);
            setTab("prompts");
            closeToast();
          }}
        />
      )}
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="mx-auto mt-10 flex w-full max-w-xs flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await call("/api/admin/login", { method: "POST", body: JSON.stringify({ password: pw }) });
          onDone();
        } catch (e) {
          setErr((e as Error).message);
        }
      }}
    >
      <h1 className="text-2xl font-medium text-heading">Admin sign-in</h1>
      <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" className="field px-3 py-2.5" />
      <button className="chunk bg-gold px-4 py-2.5 font-medium text-navy">Sign in</button>
      {err && <p className="text-sm text-error">{err}</p>}
    </form>
  );
}

const REPORT_TAGS = { alias: "Wants alias", new_answer: "Wants new answer" };

interface ReportRow {
  id: string;
  type: keyof typeof REPORT_TAGS;
  typed: string;
  suggested: string;
  notes: string[];
  dives: number[];
  players: number;
}

interface ReportGroup {
  promptId: string;
  promptText: string;
  promptCategory: string;
  answers: { id: string; canonical: string }[];
  reports: ReportRow[];
}

function Reports({ onMsg, onCount }: { onMsg: (m: string) => void; onCount: (n: number) => void }) {
  const [groups, setGroups] = useState<ReportGroup[] | null>(null);
  const [pick, setPick] = useState<Record<string, { answerId?: string }>>({});
  const [adding, setAdding] = useState<{ group: ReportGroup; report: ReportRow } | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"" | ReportRow["type"]>("");
  const load = useCallback(
    () =>
      call<{ count: number; groups: ReportGroup[] }>("/api/admin/reports").then((d) => {
        setGroups(d.groups);
        onCount(d.count);
      }),
    [onCount],
  );
  useEffect(() => {
    void load();
  }, [load]);
  async function act(id: string, action: string, extra: object = {}) {
    setBusy(true);
    try {
      const notice = await post("/api/admin/reports", { id, action, ...extra });
      if (notice) onMsg(notice);
    } catch (e) {
      onMsg((e as Error).message);
    }
    await load();
    setBusy(false);
  }
  if (!groups) return null;
  const every = groups.flatMap((g) => g.reports);
  const shown = groups.map((g) => ({ ...g, reports: g.reports.filter((r) => !filter || r.type === filter) })).filter((g) => g.reports.length > 0);
  const wantsNew = adding?.report.type === "new_answer";
  const of = (type: ReportRow["type"]) => every.filter((r) => r.type === type).length;
  return (
    <div className="flex flex-col gap-5">
      <Views
        label="Request type"
        value={filter}
        onPick={setFilter}
        options={[
          ["", "All", every.length],
          ["alias", REPORT_TAGS.alias, of("alias")],
          ["new_answer", REPORT_TAGS.new_answer, of("new_answer")],
        ]}
      />
      <DiveCard label="Open reports" big={num(every.length)} line={`open ${every.length === 1 ? "report" : "reports"} from players`} sand={shown.length > 0 && <p>That&apos;s the bottom.</p>}>
        {shown.length === 0 && <p className="st-pcard dv-empty">{every.length === 0 ? "No open reports." : "No open reports of this type."}</p>}
        {shown.map((g) => (
          <section key={g.promptId} className="dv-group">
            <h2 className="st-h">{g.promptText}</h2>
            <ul className="dv-list">
              {g.reports.map((r) => {
                const p = pick[r.id] ?? {};
                const set = (next: object) => setPick({ ...pick, [r.id]: { ...p, ...next } });
                return (
                  <li key={r.id} className="st-pcard">
                    <span className="st-pills">
                      <span className={`st-pilltag ${r.type === "alias" ? "st-pill-tough" : "st-pill-easy"}`}>{REPORT_TAGS[r.type]}</span>
                    </span>
                    {r.type === "new_answer" ? (
                      <p className="text-base">
                        Add <strong>&ldquo;{r.suggested}&rdquo;</strong>
                        {r.typed && r.typed !== r.suggested && <> (typed &ldquo;{r.typed}&rdquo;)</>}
                      </p>
                    ) : (
                      <p className="text-base">
                        Typed <strong>&ldquo;{r.typed}&rdquo;</strong>, should count as <strong>&ldquo;{r.suggested}&rdquo;</strong>
                      </p>
                    )}
                    {r.notes.map((note, i) => (
                      <p key={i} className="dv-note">
                        <span className="sr-only">{r.type === "new_answer" ? "Why" : "Note"}: </span>
                        {note}
                      </p>
                    ))}
                    <p className="st-caption">
                      {plural(r.players, "player")} · {r.dives.map((d) => `Dive #${d}`).join(", ")}
                    </p>
                    {r.type === "new_answer" && (
                      <button className={`${primary} self-start`} disabled={busy} onClick={() => setAdding({ group: g, report: r })}>
                        Add as new answer
                      </button>
                    )}
                    <div className="dv-pick">
                      <select aria-label="Existing answer" value={p.answerId ?? ""} onChange={(e) => set({ answerId: e.target.value })} className="field px-2 py-1 text-xs">
                        <option value="">Alias of…</option>
                        {g.answers.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.canonical}
                          </option>
                        ))}
                      </select>
                      <button className={primary} disabled={busy || !p.answerId} onClick={() => act(r.id, "alias", { answerId: p.answerId })}>
                        Add as alias
                      </button>
                    </div>
                    <div className="dv-actions dv-last">
                      {r.type === "alias" && (
                        <button className={btn} disabled={busy} onClick={() => setAdding({ group: g, report: r })}>
                          Add as new answer
                        </button>
                      )}
                      <button className={danger} disabled={busy} onClick={() => act(r.id, "dismiss")}>
                        Dismiss
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </DiveCard>
      {adding && (
        <AnswerDialog
          prompt={{ text: adding.group.promptText, category: adding.group.promptCategory }}
          name={adding.report.suggested}
          tier={wantsNew ? "Rare" : ""}
          needsTier
          keep={wantsNew && adding.report.typed ? { field: "keepTyped", label: `Keep “${adding.report.typed}” as an alias`, original: adding.report.typed } : undefined}
          note={wantsNew ? undefined : `“${adding.report.typed}” will be accepted too.`}
          onClose={() => setAdding(null)}
          onSave={async (fields) => {
            await call("/api/admin/reports", { method: "POST", body: JSON.stringify({ ...fields, id: adding.report.id, action: "new-answer" }) });
            await load();
          }}
        />
      )}
    </div>
  );
}

function CompleteSetBox({ checked, min, onChange }: { checked: boolean; min?: number; onChange: (checked: boolean) => void }) {
  return (
    <div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-navy" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        Complete set (every valid answer is listed)
      </label>
      <p className="pl-6 text-xs text-muted">Lets this prompt be approved with fewer than {min ?? 17} answers.</p>
    </div>
  );
}

const SHELVES: { id: Shelf; name: string; line: string; sand: string; empty: string }[] = [
  { id: "new", name: "Unused", line: "not used yet", sand: "Never in a dive, A to Z. Once a prompt is in a dive it moves to Used by itself.", empty: "Every prompt has been used." },
  { id: "used", name: "Used", line: "used in a dive", sand: "Sorted by how many dives each prompt has been in, fewest first, then A to Z.", empty: "No prompt has been in a dive yet." },
  { id: "archive", name: "Archive", line: "in the archive", sand: "Archived or retired. They can't go in a dive, but past results still use them.", empty: "The archive is empty." },
];

function Prompts({ onMsg, onSaved, view, onViewed, onSchedule }: { onMsg: (m: string) => void; onSaved: (t: Toast) => void; view: string | null; onViewed: () => void; onSchedule: () => void }) {
  const [prompts, setPrompts] = useState<PromptRow[] | null>(null);
  /** The prompts opened so far, with their answers. */
  const [full, setFull] = useState<Record<string, Prompt>>({});
  /** The prompt whose answers couldn't be loaded, and why. */
  const [failed, setFailed] = useState<{ id: string; why: string } | null>(null);
  const [deleting, setDeleting] = useState<PromptRow | null>(null);
  const [shelf, setShelf] = useState<Shelf>("new");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<PromptRow | null>(null);
  const [normalMin, setNormalMin] = useState<number>();
  const [query, setQuery] = useState("");
  const load = useCallback(
    () =>
      call<{ normalMin: number; prompts: PromptRow[] }>("/api/admin/prompts").then((d) => {
        setNormalMin(d.normalMin);
        setPrompts(d.prompts);
      }),
    [],
  );
  useEffect(() => {
    load().catch((e: Error) => onMsg(e.message));
  }, [load, onMsg]);
  /** One prompt again from the server, its answers and its row; the others are left alone. */
  const reload = useCallback(async (id: string) => {
    const { prompt, row } = await call<{ prompt: Prompt; row: PromptRow }>(`/api/admin/prompts/${id}`);
    setFull((all) => ({ ...all, [id]: prompt }));
    setPrompts((all) => all && all.map((p) => (p.id === id ? row : p)));
  }, []);
  const openPrompt = useCallback(
    (id: string) => {
      setFailed(null);
      reload(id).catch((e: Error) => setFailed({ id, why: e.message }));
    },
    [reload],
  );
  const missing = open && !full[open] ? open : null;
  useEffect(() => {
    if (missing) openPrompt(missing);
  }, [missing, openPrompt]);
  const loaded = !!prompts;
  useEffect(() => {
    if (!view || !loaded) return;
    setQuery("");
    const viewed = prompts?.find((p) => p.id === view);
    if (viewed) setShelf(shelfOf(viewed));
    setOpen(view);
    onViewed();
    requestAnimationFrame(() => document.getElementById(`prompt-${view}`)?.scrollIntoView({ block: "start" }));
  }, [view, loaded, onViewed]);
  async function run(id: string, f: () => Promise<unknown>) {
    try {
      await f();
      await reload(id);
    } catch (e) {
      onMsg((e as Error).message);
    }
  }
  /** Changes a prompt's own fields, then says so. */
  function save(p: PromptRow, change: { status?: string; text?: string; sourceNote?: string; completeSet?: boolean }) {
    void run(p.id, async () => {
      await call(`/api/admin/prompts/${p.id}`, { method: "PATCH", body: JSON.stringify(change) });
      onSaved({
        kind: change.status ? statusSave(change.status) : "updated",
        promptId: p.id,
        text: change.text?.trim() || p.text,
        category: p.category,
        tiers: tierList(p.tiers),
      });
    });
  }
  const toast = (p: PromptRow, kind: Toast["kind"]) => onSaved({ kind, promptId: p.id, text: p.text, category: p.category, tiers: tierList(p.tiers) });
  function restore(p: PromptRow) {
    void run(p.id, async () => {
      await call(`/api/admin/prompts/${p.id}/restore`, { method: "POST" });
      toast(p, "restored");
    });
  }
  if (!prompts) return <p className="st-quiet">Loading the prompts…</p>;
  const on = SHELVES.find((s) => s.id === shelf)!;
  const listed = prompts.filter((p) => shelfOf(p) === shelf);
  // while searching, each list's number is how many of it match, so a match elsewhere can be found
  const matches = prompts.filter((p) => promptMatches(p, query));
  const shown = new Set(matches.filter((p) => shelfOf(p) === shelf).map((p) => p.id));
  return (
    <>
      <DiveCard
        label="Prompts"
        big={num(listed.length)}
        line={
          shelf === "archive"
            ? `${listed.length === 1 ? "prompt" : "prompts"} ${on.line}`
            : `${listed.length === 1 ? "prompt" : "prompts"} ${on.line}${listed.length ? ": " : ""}${(["approved", "draft"] as const)
                .map((s) => [listed.filter((p) => p.status === s).length, s] as const)
                .filter(([n]) => n > 0)
                .map(([n, s]) => `${num(n)} ${s}`)
                .join(", ")}`
        }
        sand={<p>{on.sand}</p>}
      >
        <div className="dv-tools">
          <SearchBar value={query} onChange={setQuery} label="Search prompts by text or category" shown={shown.size} total={listed.length} noun="prompts" />
        </div>
        <Views label="Which prompts" value={shelf} onPick={setShelf} options={SHELVES.map((s) => [s.id, s.name, matches.filter((p) => shelfOf(p) === s.id).length])} />
        {shown.size === 0 && listed.length > 0 && <p className="st-pcard dv-empty">{matches.length ? "No match in this list." : "No prompts match."}</p>}
        {listed.length === 0 && <p className="st-pcard dv-empty">{on.empty}</p>}
        <ul className="dv-list">
          {listed.map((p) => {
            const untiered = p.tiers.none ?? 0;
            const isOpen = open === p.id;
            const whole = full[p.id];
            return (
              <li key={p.id} id={`prompt-${p.id}`} className="st-pcard dv-prompt" data-picked={isOpen || undefined} hidden={!shown.has(p.id)}>
                <button className="dv-open" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.id)}>
                  <span className="min-w-0 flex-1">
                    {(p.completeSet || untiered > 0 || (p.timesUsed === 0 && shelf !== "new")) && (
                      <span className="st-pills mb-1">
                        {p.timesUsed === 0 && shelf !== "new" && <span className="st-pilltag st-pill-easy">Never used</span>}
                        {p.completeSet && <span className="st-pilltag dv-pill-plain">Complete set</span>}
                        {untiered > 0 && <span className="st-pilltag st-pill-tough">{untiered} need a tier</span>}
                      </span>
                    )}
                    <span className="st-ptext block">{p.text}</span>
                    <span className="st-caption block">
                      {p.category} · {plural(p.answerCount, "answer")} · <span className="whitespace-nowrap">as of {p.asOf}</span>
                      {p.timesUsed > 0 && ` · used ${p.timesUsed === 1 ? "once" : `${p.timesUsed} times`}`}
                      {p.lastUsedOn ? ` · last used ${p.lastUsedOn}` : ""}
                    </span>
                  </span>
                  <svg aria-hidden viewBox="0 0 12 8" width="14" height="10" className="dv-caret">
                    <path d="M1 1.5 6 6.5l5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <div className="dv-actions dv-last">
                  <select aria-label={`Status of “${p.text}”`} value={p.status} onChange={(e) => save(p, { status: e.target.value })} className={`field px-2 py-1 text-xs font-medium ${p.status === "retired" ? "text-muted" : ""}`}>
                    <option value="draft">draft</option>
                    <option value="approved">approved</option>
                    <option value="retired">retired</option>
                  </select>
                  {p.status === "draft" && p.answerCount < p.minAnswers && <span className="text-xs text-error">{p.minAnswers - p.answerCount} more to approve</span>}
                  {p.archivedAt ? (
                    <>
                      <span className="st-caption ml-auto">Archived {new Date(p.archivedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" })}</span>
                      <button className={btn} onClick={() => restore(p)}>
                        Restore
                      </button>
                    </>
                  ) : (
                    // a used prompt that is retired is in the archive already
                    !(p.timesUsed > 0 && p.status === "retired") && (
                      <button className={`${dangerOutline} ml-auto`} aria-label={`${p.timesUsed > 0 ? "Archive" : "Delete"} “${p.text}”`} onClick={() => setDeleting(p)}>
                        {p.timesUsed > 0 ? "Archive" : "Delete"}
                      </button>
                    )
                  )}
                </div>
                {p.warnings.length > 0 && <p className="text-xs text-error">{p.warnings.join(" · ")}</p>}
                {isOpen && !whole && (
                  <div className="dv-inside" aria-live="polite">
                    {failed?.id === p.id ? (
                      <>
                        <p className="text-error">{failed.why}</p>
                        <button className={`${btn} self-start`} onClick={() => openPrompt(p.id)}>
                          Try again
                        </button>
                      </>
                    ) : (
                      <p className="text-muted">Loading the answers…</p>
                    )}
                  </div>
                )}
                {isOpen && whole && (
                  <div className="dv-inside flex flex-col gap-4 text-sm">
                    <label className="flex flex-col gap-1 text-xs text-muted">
                      Prompt name
                      <textarea key={p.text} defaultValue={p.text} rows={2} maxLength={200} onBlur={(e) => e.target.value.trim() !== p.text && save(p, { text: e.target.value })} className="field p-2 text-sm" />
                    </label>
                    <CompleteSetBox checked={!!p.completeSet} min={normalMin} onChange={(completeSet) => save(p, { completeSet })} />
                    <label className="flex flex-col gap-1 text-xs text-muted">
                      Source note
                      <textarea defaultValue={whole.sourceNote} rows={3} onBlur={(e) => e.target.value !== whole.sourceNote && save(p, { sourceNote: e.target.value })} className="field p-2 text-sm" />
                    </label>
                    <p className="text-xs text-muted">Filler words: {whole.fillers.join(", ") || "none"}</p>
                    <MatchTest prompt={whole} onChanged={() => reload(p.id)} />
                    <button className={`${primary} self-start`} onClick={() => setAdding(p)}>
                      Add answer
                    </button>
                    <AnswerList promptId={p.id} answers={whole.answers} onChanged={() => reload(p.id)} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </DiveCard>
      {deleting && (
        <DeletePromptDialog
          prompt={deleting}
          onClose={() => setDeleting(null)}
          onSwap={() => {
            setDeleting(null);
            onSchedule();
          }}
          onDone={(result) => {
            const p = deleting;
            setDeleting(null);
            if (open === p.id) setOpen(null);
            // the list changes straight away; the next load agrees with it
            setPrompts((all) => (result === "deleted" ? all!.filter((x) => x.id !== p.id) : all!.map((x) => (x.id === p.id ? { ...x, archivedAt: Date.now() } : x))));
            toast(p, result);
          }}
        />
      )}
      {adding && (
        <AnswerDialog
          prompt={adding}
          onClose={() => setAdding(null)}
          onSave={async (fields) => {
            await call(`/api/admin/prompts/${adding.id}/answers`, { method: "POST", body: JSON.stringify(fields) });
            await reload(adding.id);
          }}
        />
      )}
    </>
  );
}

const IMPORT_EXAMPLE = `Name a UCLA residence hall
hill-housing
Built from the UCLA Housing site, checked December 2026.
https://housing.ucla.edu
Hedrick Hall,Hedrick,common
De Neve Plaza,De Neve|DNP,uncommon
Rieber Terrace,Rieber,rare`;

interface Preview {
  text: string;
  category: string;
  note: string;
  links: string[];
  completeSet: boolean;
  rows: PreviewRow[];
  problems: Problem[];
  minAnswers: number;
  minCompleteSet: number;
  /** Set when this overwrites a prompt that exists: its wording matches, or it was picked. */
  existing?: OverwriteTarget;
  /** What changes with the keep box ticked (keep) or not (exact). */
  plans?: { keep: OverwritePlan; exact: OverwritePlan };
  /** Why the overwrite can't be saved whichever way: live, archived, wording of another prompt. */
  blockers?: string[];
  /** When nothing matches: the prompts that could be overwritten instead. */
  choices?: { id: string; text: string; status: Prompt["status"] }[];
}

function Import({ onMsg, onSaved }: { onMsg: (m: string) => void; onSaved: (t: Toast) => void }) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  /** The preview checkbox; null until touched, so the note decides. */
  const [completeSet, setCompleteSet] = useState<boolean | null>(null);
  /** "Keep answers and aliases that aren't in this file", for an overwrite. */
  const [keep, setKeep] = useState(true);
  /** A prompt picked to overwrite when the file's wording matches none. */
  const [picked, setPicked] = useState<string | null>(null);

  function edit(next: string) {
    setText(next);
    setPreview(null); // an old preview must not enable saving changed text
    setCompleteSet(null);
    setPicked(null);
    setKeep(true);
  }

  async function load(over: { picked?: string | null; completeSet?: boolean | null } = {}) {
    const target = over.picked === undefined ? picked : over.picked;
    const box = over.completeSet === undefined ? completeSet : over.completeSet;
    setPreview(await call<Preview>("/api/admin/import", { method: "POST", body: JSON.stringify({ text, completeSet: box ?? undefined, overwrite: target ?? undefined }) }));
  }

  async function run(job: () => Promise<void>) {
    setBusy(true);
    try {
      await job();
    } catch (e) {
      onMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    // Save is only offered on a preview of this same text
    const p = preview!;
    const existing = p.existing;
    const body = existing ? { text, save: true, completeSet: completeSet ?? undefined, overwrite: existing.id, keep, stamp: existing.stamp } : { text, save: true, completeSet: completeSet ?? undefined };
    try {
      const r = await call<{ id: string; answers: number; warnings: string[]; tiers?: (string | undefined)[] }>("/api/admin/import", { method: "POST", body: JSON.stringify(body) });
      const tiers = r.tiers ?? p.rows.map((row) => row.tier || undefined);
      onSaved({ kind: existing ? "updated" : "draft", promptId: r.id, text: p.text, category: p.category, tiers, warnings: r.warnings.length });
      edit("");
    } catch (e) {
      // the check can fail at save time (the prompt changed, or was added meanwhile): show why
      if (e instanceof ApiError && ["has_problems", "prompt_changed"].includes(e.code)) {
        if (e.code === "prompt_changed") onMsg(e.message);
        await load();
      } else throw e;
    }
  }

  const previewMin = preview ? ((completeSet ?? preview.completeSet) ? preview.minCompleteSet : preview.minAnswers) : 0;
  const plan = preview?.plans && (keep ? preview.plans.keep : preview.plans.exact);
  const blocked = !preview || preview.problems.length > 0 || !!preview.blockers?.length || !!plan?.problems.length;

  return (
    <div className="flex flex-col gap-5">
      <DiveCard
        label="Import a prompt"
        big="Import"
        line="Add a prompt, or overwrite one"
        sand={
          <div className="dv-actions">
            <button className={primary} disabled={busy || !text.trim()} onClick={() => run(() => load())}>
              Preview
            </button>
            <button className="chunk bg-gold px-4 py-2 font-medium text-navy disabled:opacity-40" disabled={busy || blocked} onClick={() => run(save)}>
              {preview?.existing ? "Overwrite prompt" : "Save as draft"}
            </button>
          </div>
        }
      >
        <details className="st-pcard dv-format">
          <summary>How to write the file</summary>
          <ol>
            <li>The prompt.</li>
            <li>Its category.</li>
            <li>A one-line source note, if you have one. Write “complete set” in it if every valid answer is listed.</li>
            <li>Links separated by |, if you have them.</li>
            <li>Then one answer per line: name,aliases,tier.</li>
          </ol>
          <p>Separate aliases with |. Tier is common, uncommon, rare, epic or legendary, and may be left blank. Put quotes around a name that has a comma.</p>
        </details>
        <label className={`${btn} cursor-pointer self-start`}>
          Upload .txt or .csv
          <input
            type="file"
            accept=".txt,.csv,text/plain,text/csv"
            className="sr-only"
            disabled={busy}
            onChange={async (e) => {
              const input = e.target;
              const file = input.files?.[0];
              if (!file) return;
              try {
                edit(await file.text());
              } catch {
                onMsg("Couldn't read that file.");
              }
              input.value = ""; // so the same file can be picked again after fixing it
            }}
          />
        </label>
        <textarea aria-label="Prompt to import" className="field px-3 py-2 font-mono text-sm" rows={12} placeholder={IMPORT_EXAMPLE} value={text} readOnly={busy} onChange={(e) => edit(e.target.value)} />
      </DiveCard>
      {preview && (
        <DiveCard
          label="Preview"
          big={num(preview.rows.length)}
          line={`${preview.rows.length === 1 ? "answer" : "answers"} in this file`}
          sand={!preview.existing && preview.rows.length < previewMin && <p>Needs {previewMin} or more before it can be approved.</p>}
        >
          {preview.problems.length > 0 && (
            <ul className="text-sm font-semibold text-error">
              {preview.problems.map((p, i) => (
                <li key={i}>
                  Line {p.line}: {p.message}
                </li>
              ))}
            </ul>
          )}
          {preview.existing && preview.plans && plan && (
            <OverwritePanel
              target={preview.existing}
              plan={plan}
              blockers={preview.blockers ?? []}
              keep={keep}
              onKeep={setKeep}
              onUnpick={
                preview.existing.found === "picked"
                  ? () => {
                      setPicked(null);
                      void run(() => load({ picked: null }));
                    }
                  : undefined
              }
            />
          )}
          {!preview.existing && preview.choices && (
            <PromptPicker
              choices={preview.choices}
              disabled={busy}
              onPick={(id) => {
                setPicked(id);
                void run(() => load({ picked: id }));
              }}
            />
          )}
          <div className="st-pcard">
            <p className="st-ptext">{preview.text || "No prompt"}</p>
            <p className="st-caption">{preview.category || "No category"}</p>
            <div>
              <CompleteSetBox
                checked={completeSet ?? preview.completeSet}
                min={preview.minAnswers}
                onChange={(checked) => {
                  setCompleteSet(checked);
                  // an overwrite's minimum depends on it, so its checks are run again
                  if (preview.existing) void run(() => load({ completeSet: checked }));
                }}
              />
            </div>
            {preview.note && <p className="text-xs">{preview.note}</p>}
            {preview.links.length > 0 && <p className="break-all text-xs text-muted">Sources: {preview.links.join(" | ")}</p>}
          </div>
          <div className="st-pcard">
            <div className="table-wrap">
              <table className="w-full text-left text-xs">
                <thead className="text-muted">
                  <tr>
                    <th className="py-1 pr-2">Answer</th>
                    <th className="py-1 pr-2">Aliases</th>
                    <th className="py-1">Tier</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.line} className="border-t border-tint/15">
                      <td className="py-1 pr-2">{r.canonical}</td>
                      <td className="py-1 pr-2">{r.aliases.join(" · ")}</td>
                      <td className="py-1">
                        <TierChip name={TIERS.find((t) => t.name.toLowerCase() === r.tier?.toLowerCase())?.name ?? (r.tier || "needs a tier")} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </DiveCard>
      )}
    </div>
  );
}
