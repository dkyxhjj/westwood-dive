"use client";

import { useCallback, useEffect, useState } from "react";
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
import { StatsTab } from "./StatsTab";
import { TierChip } from "./Tier";
import { SettingsTab } from "./SettingsTab";
import { FIRST_TAB, TAB_ROWS, type Tab } from "./tabs";
import { ApiError, btn, call, card, post, primary, danger, dangerOutline } from "./shared";
import { TIERS } from "@/lib/scoring";
import type { PreviewRow, Problem } from "@/lib/importAnswers";
import type { OverwritePlan, OverwriteTarget } from "@/lib/importPrompt";
import { OverwritePanel, PromptPicker } from "./ImportOverwrite";
import type { Prompt } from "@/lib/types";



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

  useEffect(() => {
    call("/api/admin/prompts")
      .then(() => setAuthed(true))
      .catch(() => setAuthed(false));
  }, []);

  useEffect(() => {
    if (!authed) return;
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
            setAuthed(false);
          }}
        >
          Sign out
        </button>
      </div>
      {/* the Stats tab says all this itself */}
      {stats && tab !== "stats" && (
        <dl className="paper flex justify-around px-4 py-2.5 text-center">
          {[["Runs all time", stats.total], ["Runs on this dive", stats.dive]].map(([label, n]) => (
            <div key={label}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="text-lg font-semibold">{Number(n).toLocaleString("en-US")}</dd>
            </div>
          ))}
        </dl>
      )}
      {/* two rows, the same on every screen; tabs in a row share its width */}
      <nav aria-label="Admin sections" className="admin-tabs paper flex flex-col gap-2 p-1.5 text-sm">
        {TAB_ROWS.map((row) => (
          <div key={row[0]} className={`grid gap-x-1.5 ${row.length === 4 ? "grid-cols-4" : "grid-cols-3"}`}>
            {row.map((t) => (
              <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? "page" : undefined} className={`relative min-h-11 min-w-0 whitespace-nowrap px-0 capitalize text-navy ${tab === t ? "chunk bg-gold" : "tab"}`}>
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
      {tab === "stats" && <StatsTab onMsg={setMsg} />}
      {tab === "prompts" && <Prompts onMsg={setMsg} onSaved={showToast} view={viewing} onViewed={viewed} onSchedule={() => setTab("schedule")} />}
      {tab === "schedule" && <ScheduleTab onMsg={setMsg} />}
      {tab === "import" && <Import onMsg={setMsg} onSaved={showToast} />}
      {tab === "settings" && <SettingsTab onMsg={setMsg} />}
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
  if (groups.length === 0) return <p className="text-muted">No open reports.</p>;
  const shown = groups.map((g) => ({ ...g, reports: g.reports.filter((r) => !filter || r.type === filter) })).filter((g) => g.reports.length > 0);
  const wantsNew = adding?.report.type === "new_answer";
  return (
    <div className="flex flex-col gap-5">
      <select aria-label="Request type" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="field self-start px-2 py-1 text-xs">
        <option value="">All requests</option>
        {Object.entries(REPORT_TAGS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {shown.length === 0 && <p className="text-muted">No open reports of this type.</p>}
      {shown.map((g) => (
        <section key={g.promptId} className="flex flex-col gap-2">
          <h2 className="font-semibold">{g.promptText}</h2>
          {g.reports.map((r) => {
            const p = pick[r.id] ?? {};
            const set = (next: object) => setPick({ ...pick, [r.id]: { ...p, ...next } });
            return (
              <div key={r.id} className={`${card} flex flex-col gap-2 text-sm`}>
                <span className="self-start border border-current px-1.5 text-xs font-semibold">{REPORT_TAGS[r.type]}</span>
                <div className="flex items-baseline justify-between gap-2">
                  {r.type === "new_answer" ? (
                    <p>
                      Add <span className="font-semibold">&ldquo;{r.suggested}&rdquo;</span>
                      {r.typed && r.typed !== r.suggested && <> (typed &ldquo;{r.typed}&rdquo;)</>}
                    </p>
                  ) : (
                    <p>
                      Typed <span className="font-semibold">&ldquo;{r.typed}&rdquo;</span>, should count as <span className="font-semibold">&ldquo;{r.suggested}&rdquo;</span>
                    </p>
                  )}
                  <span className="shrink-0 text-xs text-muted">
                    {r.players} {r.players === 1 ? "player" : "players"} · {r.dives.map((d) => `Dive #${d}`).join(", ")}
                  </span>
                </div>
                {r.notes.map((note, i) => (
                  <p key={i} className="text-xs text-muted">
                    {r.type === "new_answer" ? "Why" : "Note"}: {note}
                  </p>
                ))}
                {r.type === "new_answer" && (
                  <button className="chunk self-start bg-gold px-3 py-1 text-xs font-medium text-navy disabled:opacity-40" disabled={busy} onClick={() => setAdding({ group: g, report: r })}>
                    Add as new answer
                  </button>
                )}
                <div className="flex flex-wrap gap-2">
                  <select aria-label="Existing answer" value={p.answerId ?? ""} onChange={(e) => set({ answerId: e.target.value })} className="field max-w-48 px-2 py-1 text-xs">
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
                <div className="flex flex-wrap gap-2">
                  {r.type === "alias" && (
                    <button className={btn} disabled={busy} onClick={() => setAdding({ group: g, report: r })}>
                      Add as new answer
                    </button>
                  )}
                  <button className={danger} disabled={busy} onClick={() => act(r.id, "dismiss")}>
                    Dismiss
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      ))}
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

type AdminPrompt = Prompt & { warnings: string[]; minAnswers: number; timesUsed: number };

function Prompts({
  onMsg,
  onSaved,
  view,
  onViewed,
  onSchedule,
}: {
  onMsg: (m: string) => void;
  onSaved: (t: Toast) => void;
  view: string | null;
  onViewed: () => void;
  onSchedule: () => void;
}) {
  const [prompts, setPrompts] = useState<AdminPrompt[] | null>(null);
  const [deleting, setDeleting] = useState<AdminPrompt | null>(null);
  /** Lists only archived prompts (deleted after being played), each with Restore. */
  const [showArchived, setShowArchived] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<AdminPrompt | null>(null);
  const [normalMin, setNormalMin] = useState<number>();
  const [query, setQuery] = useState("");
  const load = useCallback(
    () =>
      call<{ normalMin: number; prompts: AdminPrompt[] }>("/api/admin/prompts").then((d) => {
        setNormalMin(d.normalMin);
        setPrompts(d.prompts);
      }),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const loaded = !!prompts;
  useEffect(() => {
    if (!view || !loaded) return;
    setQuery("");
    setShowArchived(!!prompts?.find((p) => p.id === view)?.archivedAt);
    setOpen(view);
    onViewed();
    requestAnimationFrame(() => document.getElementById(`prompt-${view}`)?.scrollIntoView({ block: "start" }));
  }, [view, loaded, onViewed]);
  async function run(f: () => Promise<unknown>) {
    try {
      await f();
      await load();
    } catch (e) {
      onMsg((e as Error).message);
    }
  }
  /** Changes a prompt's own fields, then says so. */
  function save(p: AdminPrompt, change: { status?: string; text?: string; sourceNote?: string; completeSet?: boolean }) {
    void run(async () => {
      await call(`/api/admin/prompts/${p.id}`, { method: "PATCH", body: JSON.stringify(change) });
      onSaved({
        kind: change.status ? statusSave(change.status) : "updated",
        promptId: p.id,
        text: change.text?.trim() || p.text,
        category: p.category,
        tiers: p.answers.map((a) => a.tier ?? a.rankTier),
      });
    });
  }
  const toast = (p: AdminPrompt, kind: Toast["kind"]) =>
    onSaved({ kind, promptId: p.id, text: p.text, category: p.category, tiers: p.answers.map((a) => a.tier ?? a.rankTier) });
  function restore(p: AdminPrompt) {
    void run(async () => {
      await call(`/api/admin/prompts/${p.id}/restore`, { method: "POST" });
      toast(p, "restored");
    });
  }
  if (!prompts) return null;
  const archivedCount = prompts.filter((p) => p.archivedAt).length;
  const listed = prompts.filter((p) => !!p.archivedAt === showArchived);
  const shown = new Set(listed.filter((p) => promptMatches(p, query)).map((p) => p.id));
  return (
    <ul className="flex flex-col gap-2">
      <li>
        <SearchBar value={query} onChange={setQuery} label="Search prompts by text or category" shown={shown.size} total={listed.length} noun="prompts" />
      </li>
      <li>
        <label className="flex items-center gap-2 text-xs font-semibold">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Show archived ({archivedCount})
        </label>
      </li>
      {shown.size === 0 && listed.length > 0 && <li className="text-xs text-muted">No prompts match.</li>}
      {showArchived && listed.length === 0 && <li className="text-xs text-muted">No archived prompts.</li>}
      <li className="text-xs text-muted">
        {showArchived ? "Archived prompts were deleted after being in a dive. Past results still use them." : "Sorted by how many dives each prompt has been in, fewest first, then A to Z."}
      </li>
      {listed.map((p) => (
        <li key={p.id} id={`prompt-${p.id}`} className={card} hidden={!shown.has(p.id)}>
          <div className="flex items-start justify-between gap-2">
            <button className="flex-1 text-left" onClick={() => setOpen(open === p.id ? null : p.id)}>
              <p className="font-semibold">{p.text}</p>
              {p.completeSet && <span className="inline-block rounded-full bg-tint/10 px-2 text-xs">Complete set</span>}
              <p className="text-xs text-muted">
                {p.category} · {p.answers.length} answers · as of {p.asOf}
                {p.timesUsed === 0 ? " · never used" : ` · used ${p.timesUsed === 1 ? "once" : `${p.timesUsed} times`}`}
                {p.lastUsedOn ? ` · last used ${p.lastUsedOn}` : ""}
                {p.answers.some((a) => !a.tier && !a.rankTier) ? ` · ${p.answers.filter((a) => !a.tier && !a.rankTier).length} need a tier` : ""}
              </p>
            </button>
            <div className="flex flex-col items-end gap-1">
              <select
                value={p.status}
                onChange={(e) => save(p, { status: e.target.value })}
                className={`field px-2 py-1 text-xs font-medium ${p.status === "retired" ? "text-muted" : ""}`}
              >
                <option value="draft">draft</option>
                <option value="approved">approved</option>
                <option value="retired">retired</option>
              </select>
              {p.status === "draft" && (
                <span className={`text-xs ${p.answers.length < p.minAnswers ? "text-error" : "text-muted"}`}>
                  {p.answers.length} {p.answers.length === 1 ? "answer" : "answers"}
                </span>
              )}
              {p.archivedAt ? (
                <>
                  <span className="text-xs text-muted">Archived {new Date(p.archivedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" })}</span>
                  <button className={btn} onClick={() => restore(p)}>
                    Restore
                  </button>
                </>
              ) : (
                <button className={dangerOutline} aria-label={`Delete “${p.text}”`} onClick={() => setDeleting(p)}>
                  Delete
                </button>
              )}
            </div>
          </div>
          {p.warnings.length > 0 && <p className="mt-1 text-xs text-error">{p.warnings.join(" · ")}</p>}
          {open === p.id && (
            <div className="mt-3 flex flex-col gap-4 text-sm">
              <label className="flex flex-col gap-1 text-xs text-muted">
                Prompt name
                <textarea
                  key={p.text}
                  defaultValue={p.text}
                  rows={2}
                  maxLength={200}
                  onBlur={(e) => e.target.value.trim() !== p.text && save(p, { text: e.target.value })}
                  className="field p-2 text-sm"
                />
              </label>
              <CompleteSetBox
                checked={!!p.completeSet}
                min={normalMin}
                onChange={(completeSet) => save(p, { completeSet })}
              />
              <label className="flex flex-col gap-1 text-xs text-muted">
                Source note
                <textarea
                  defaultValue={p.sourceNote}
                  rows={3}
                  onBlur={(e) => e.target.value !== p.sourceNote && save(p, { sourceNote: e.target.value })}
                  className="field p-2 text-sm"
                />
              </label>
              <p className="text-xs text-muted">Filler words: {p.fillers.join(", ") || "none"}</p>
              <MatchTest prompt={p} onChanged={load} />
              <button className={`${primary} self-start`} onClick={() => setAdding(p)}>
                Add answer
              </button>
              <AnswerList promptId={p.id} answers={p.answers} onChanged={load} />
            </div>
          )}
        </li>
      ))}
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
            await load();
          }}
        />
      )}
    </ul>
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
    const body = existing
      ? { text, save: true, completeSet: completeSet ?? undefined, overwrite: existing.id, keep, stamp: existing.stamp }
      : { text, save: true, completeSet: completeSet ?? undefined };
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
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted">
        Line 1 is the prompt, line 2 the category. Then, if you have them, a one-line source note and a line of links separated by |. Write “complete set” in the note if every valid answer is listed. After that, one answer per line: name,aliases,tier. Separate aliases with |. Tier is common, uncommon, rare, epic or legendary, and may be left blank. Put quotes around a name that has a comma.
      </p>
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
      <textarea
        aria-label="Prompt to import"
        className="field px-3 py-2 font-mono text-sm"
        rows={12}
        placeholder={IMPORT_EXAMPLE}
        value={text}
        readOnly={busy}
        onChange={(e) => edit(e.target.value)}
      />
      <div className="flex gap-2">
        <button className={primary} disabled={busy || !text.trim()} onClick={() => run(() => load())}>
          Preview
        </button>
        <button className="chunk bg-gold px-4 py-2 font-medium text-navy disabled:opacity-40" disabled={busy || blocked} onClick={() => run(save)}>
          {preview?.existing ? "Overwrite prompt" : "Save as draft"}
        </button>
      </div>
      {preview && (
        <div className={card}>
          {preview.problems.length > 0 && (
            <ul className="paper mb-3 px-4 py-2.5 text-sm text-error">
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
          <p className="font-semibold">{preview.text || "No prompt"}</p>
          <p className="mb-2 text-xs text-muted">
            {preview.category || "No category"} · {preview.rows.length} answers
            {preview.rows.length < previewMin ? ` (needs ${previewMin} or more before it can be approved)` : ""}
          </p>
          <div className="mb-3">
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
          {preview.note && <p className="mb-2 text-xs">{preview.note}</p>}
          {preview.links.length > 0 && <p className="mb-2 break-all text-xs text-muted">Sources: {preview.links.join(" | ")}</p>}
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
      )}
    </div>
  );
}
