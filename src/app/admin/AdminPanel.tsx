"use client";

import { useCallback, useEffect, useState } from "react";
import { AnswerDialog } from "./AnswerDialog";
import { AnswerRow } from "./AnswerRow";
import { ScheduleTab } from "./ScheduleTab";
import { ApiError, btn, call, card } from "./shared";
import { TIERS } from "@/lib/scoring";
import type { PreviewRow, Problem } from "@/lib/importAnswers";
import type { Prompt } from "@/lib/types";

type Tab = "review" | "reports" | "prompts" | "schedule" | "import";

export function AdminPanel() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>("review");
  const [msg, setMsg] = useState<string | null>(null);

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
      {stats && (
        <dl className="paper flex justify-around px-4 py-2.5 text-center">
          {[["Runs all time", stats.total], ["Runs on this dive", stats.dive]].map(([label, n]) => (
            <div key={label}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="text-lg font-semibold">{Number(n).toLocaleString("en-US")}</dd>
            </div>
          ))}
        </dl>
      )}
      <nav className="paper flex flex-wrap justify-between !rounded-full py-1.5 pl-1.5 pr-2 text-sm">
        {(["review", "reports", "prompts", "schedule", "import"] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`flex-auto whitespace-nowrap px-0.5 py-1.5 capitalize text-navy ${tab === t ? "chunk bg-gold" : "tab"}`}>
            {t}
            {t === "reports" && reportCount > 0 ? ` (${reportCount})` : ""}
          </button>
        ))}
      </nav>
      {msg && (
        <p className="paper px-4 py-2.5 text-sm text-error" onClick={() => setMsg(null)}>
          {msg}
        </p>
      )}
      {tab === "review" && <Review onMsg={setMsg} />}
      {tab === "reports" && <Reports onMsg={setMsg} onCount={setReportCount} />}
      {tab === "prompts" && <Prompts onMsg={setMsg} />}
      {tab === "schedule" && <ScheduleTab onMsg={setMsg} />}
      {tab === "import" && <Import onMsg={setMsg} />}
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

interface ReviewItem {
  id: string;
  date: string;
  puzzleNumber?: number;
  promptId: string;
  promptText: string;
  promptCategory: string;
  normalized: string;
  example: string;
  count: number;
}

function Review({ onMsg }: { onMsg: (m: string) => void }) {
  const [data, setData] = useState<{ items: ReviewItem[]; answers: Record<string, { id: string; canonical: string; aliases: string[]; tier?: string }[]> } | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState<ReviewItem | null>(null);
  const [renaming, setRenaming] = useState<ReviewItem | null>(null);
  const load = useCallback(() => call<typeof data>("/api/admin/review").then(setData), []);
  useEffect(() => {
    void load();
  }, [load]);
  async function act(id: string, action: string, answerId?: string) {
    try {
      await call("/api/admin/review", { method: "POST", body: JSON.stringify({ id, action, answerId }) });
      await load();
    } catch (e) {
      onMsg((e as Error).message);
    }
  }
  if (!data) return null;
  if (data.items.length === 0) return <p className="text-muted">Nothing in the review queue. Rejected answers show up here with a count.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {data.items.map((u) => (
        <li key={u.id} className={card}>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-semibold">&ldquo;{u.example}&rdquo;</p>
            <span className="text-xs text-muted">
              ×{u.count} · {u.puzzleNumber ? `Dive #${u.puzzleNumber}` : u.date}
            </span>
          </div>
          <p className="mb-2 text-xs text-muted">{u.promptText}</p>
          <div className="flex flex-wrap items-center gap-2">
            <select value={pick[u.id] ?? ""} onChange={(e) => setPick({ ...pick, [u.id]: e.target.value })} className="field max-w-48 px-2 py-1 text-xs">
              <option value="">Add as alias of…</option>
              {(data.answers[u.promptId] ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.canonical}
                </option>
              ))}
            </select>
            <button className={btn} disabled={!pick[u.id]} onClick={() => act(u.id, "alias", pick[u.id])}>
              Add alias
            </button>
            <button className={btn} disabled={!pick[u.id]} onClick={() => setRenaming(u)}>
              Rename &amp; add alias
            </button>
            <button className={btn} onClick={() => setAdding(u)}>
              New answer
            </button>
            <button className={btn} onClick={() => act(u.id, "dismiss")}>
              Dismiss
            </button>
          </div>
        </li>
      ))}
      {adding && (
        <AnswerDialog
          prompt={{ text: adding.promptText, category: adding.promptCategory }}
          name={adding.example}
          keep={{ field: "keepTyped", label: `Keep “${adding.example}” as an alias`, original: adding.example }}
          onClose={() => setAdding(null)}
          onSave={async (fields) => {
            await call("/api/admin/review", { method: "POST", body: JSON.stringify({ ...fields, id: adding.id, action: "new-answer" }) });
            await load();
          }}
        />
      )}
      {renaming &&
        (() => {
          const answer = data.answers[renaming.promptId]?.find((a) => a.id === pick[renaming.id]);
          if (!answer) return null;
          return (
            <AnswerDialog
              title="Rename answer"
              nameLabel="Answer name"
              prompt={{ text: renaming.promptText, category: renaming.promptCategory }}
              name={answer.canonical}
              aliases={answer.aliases.join(" | ")}
              tier={answer.tier ?? ""}
              keep={{ field: "keepOld", label: "Keep the old name as an alias", original: answer.canonical }}
              note={`“${renaming.example}” will be accepted as this answer.`}
              onClose={() => setRenaming(null)}
              onSave={async (fields) => {
                await call("/api/admin/review", { method: "POST", body: JSON.stringify({ ...fields, id: renaming.id, action: "alias", answerId: answer.id }) });
                await load();
              }}
            />
          );
        })()}
    </ul>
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
      await call("/api/admin/reports", { method: "POST", body: JSON.stringify({ id, action, ...extra }) });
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
                  <button className={btn} disabled={busy || !p.answerId} onClick={() => act(r.id, "alias", { answerId: p.answerId })}>
                    Add as alias
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.type === "alias" && (
                    <button className={btn} disabled={busy} onClick={() => setAdding({ group: g, report: r })}>
                      Add as new answer
                    </button>
                  )}
                  <button className={btn} disabled={busy} onClick={() => act(r.id, "dismiss")}>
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

type AdminPrompt = Prompt & { warnings: string[]; minAnswers: number };

function Prompts({ onMsg }: { onMsg: (m: string) => void }) {
  const [prompts, setPrompts] = useState<AdminPrompt[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<AdminPrompt | null>(null);
  const [moving, setMoving] = useState(false);
  const [normalMin, setNormalMin] = useState<number>();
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
  async function run(f: () => Promise<unknown>) {
    try {
      await f();
      await load();
    } catch (e) {
      onMsg((e as Error).message);
    }
  }
  async function move(from: number, by: -1 | 1) {
    const ids = prompts!.map((p) => p.id);
    [ids[from], ids[from + by]] = [ids[from + by], ids[from]];
    setMoving(true);
    await run(() => call("/api/admin/prompts/order", { method: "POST", body: JSON.stringify({ ids }) }));
    setMoving(false);
  }
  if (!prompts) return null;
  return (
    <ul className="flex flex-col gap-2">
      <li className="text-xs text-muted">Dives take approved prompts 7 at a time in this order, then start again from the top. Days already published don&apos;t change.</li>
      {prompts.map((p, i) => (
        <li key={p.id} className={card}>
          <div className="flex items-start justify-between gap-2">
            <div className="flex shrink-0 flex-col gap-1">
              <button className={btn} aria-label={`Move up: ${p.text}`} disabled={moving || i === 0} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button className={btn} aria-label={`Move down: ${p.text}`} disabled={moving || i === prompts.length - 1} onClick={() => move(i, 1)}>
                ↓
              </button>
            </div>
            <button className="flex-1 text-left" onClick={() => setOpen(open === p.id ? null : p.id)}>
              <p className="font-semibold">{p.text}</p>
              {p.completeSet && <span className="inline-block rounded-full bg-tint/10 px-2 text-xs">Complete set</span>}
              <p className="text-xs text-muted">
                {p.category} · {p.answers.length} answers · as of {p.asOf}
                {p.lastUsedOn ? ` · last used ${p.lastUsedOn}` : ""}
                {p.answers.some((a) => !a.tier && !a.rankTier) ? ` · ${p.answers.filter((a) => !a.tier && !a.rankTier).length} need a tier` : ""}
              </p>
            </button>
            <div className="flex flex-col items-end gap-1">
              <select
                value={p.status}
                onChange={(e) => run(() => call(`/api/admin/prompts/${p.id}`, { method: "PATCH", body: JSON.stringify({ status: e.target.value }) }))}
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
                  onBlur={(e) => e.target.value.trim() !== p.text && run(() => call(`/api/admin/prompts/${p.id}`, { method: "PATCH", body: JSON.stringify({ text: e.target.value }) }))}
                  className="field p-2 text-sm"
                />
              </label>
              <CompleteSetBox
                checked={!!p.completeSet}
                min={normalMin}
                onChange={(completeSet) => run(() => call(`/api/admin/prompts/${p.id}`, { method: "PATCH", body: JSON.stringify({ completeSet }) }))}
              />
              <label className="flex flex-col gap-1 text-xs text-muted">
                Source note
                <textarea
                  defaultValue={p.sourceNote}
                  rows={3}
                  onBlur={(e) => e.target.value !== p.sourceNote && run(() => call(`/api/admin/prompts/${p.id}`, { method: "PATCH", body: JSON.stringify({ sourceNote: e.target.value }) }))}
                  className="field p-2 text-sm"
                />
              </label>
              <p className="text-xs text-muted">Filler words: {p.fillers.join(", ") || "none"}</p>
              <button className={`${btn} self-start`} onClick={() => setAdding(p)}>
                Add answer
              </button>
              <ul className="flex max-h-96 flex-col gap-4 overflow-y-auto p-1 pr-2">
                {p.answers.map((a) => (
                  <AnswerRow key={a.id} promptId={p.id} answer={a} onChanged={load} />
                ))}
              </ul>
            </div>
          )}
        </li>
      ))}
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
}

function Import({ onMsg }: { onMsg: (m: string) => void }) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  /** The preview checkbox; null until touched, so the note decides. */
  const [completeSet, setCompleteSet] = useState<boolean | null>(null);

  function edit(next: string) {
    setText(next);
    setPreview(null); // an old preview must not enable saving changed text
    setCompleteSet(null);
  }

  async function send(save: boolean) {
    setBusy(true);
    try {
      const init = { method: "POST", body: JSON.stringify({ text, save, completeSet: completeSet ?? undefined }) };
      if (save) {
        const r = await call<{ id: string; answers: number; warnings: string[] }>("/api/admin/import", init);
        onMsg(`Saved "${r.id}" as a draft with ${r.answers} answers.${r.warnings.length ? " Warnings: " + r.warnings.join("; ") : ""}`);
        edit("");
      } else {
        setPreview(await call<Preview>("/api/admin/import", init));
      }
    } catch (e) {
      // the check can fail at save time (e.g. the prompt was added meanwhile): show why
      if (e instanceof ApiError && e.code === "has_problems") await send(false);
      else onMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const previewMin = preview ? ((completeSet ?? preview.completeSet) ? preview.minCompleteSet : preview.minAnswers) : 0;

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
        <button className={btn} disabled={busy || !text.trim()} onClick={() => send(false)}>
          Preview
        </button>
        <button className="chunk bg-gold px-4 py-2 font-medium text-navy disabled:opacity-40" disabled={busy || !preview || preview.problems.length > 0} onClick={() => send(true)}>
          Save as draft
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
          <p className="font-semibold">{preview.text || "No prompt"}</p>
          <p className="mb-2 text-xs text-muted">
            {preview.category || "No category"} · {preview.rows.length} answers
            {preview.rows.length < previewMin ? ` (needs ${previewMin} or more before it can be approved)` : ""}
          </p>
          <div className="mb-3">
            <CompleteSetBox checked={completeSet ?? preview.completeSet} min={preview.minAnswers} onChange={setCompleteSet} />
          </div>
          {preview.note && <p className="mb-2 text-xs">{preview.note}</p>}
          {preview.links.length > 0 && <p className="mb-2 break-all text-xs text-muted">Sources: {preview.links.join(" | ")}</p>}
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
                  <td className="py-1">{r.tier || "needs a tier"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
