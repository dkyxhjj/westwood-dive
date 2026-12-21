"use client";

import { useState } from "react";
import { runKey } from "@/store/game";

interface FormPrompt {
  promptId: string;
  text: string;
  typed: string;
  reported: boolean;
}

const ERRORS: Record<string, string> = {
  rate_limited: "Too many reports. Wait a minute and try again.",
  already_reported: "You already reported that prompt.",
  typed_too_short: "What you typed is too short.",
  answer_too_short: "That answer is too short.",
  run_not_found: "That run expired, so it can't be reported.",
};

const field = "field w-full px-3 py-1.5 text-sm";

const TYPES = [
  { value: "alias", label: "My answer should have matched an existing one", hint: "Spelling, nickname, another name for it" },
  { value: "new_answer", label: "This should count as a new answer" },
];

// `answer` is the new answer being suggested; until edited it follows `typed`
const blank = { type: "", promptId: "", typed: "", suggested: "", answer: null as string | null, note: "" };

/** "Report a missed answer" on the results of a finished dive. Shows nothing from the answer lists. */
export function ReportMissed({
  runId,
  date,
  token,
  link,
  ghost,
  promptId,
  promptText,
}: {
  runId: string;
  date: string;
  token?: string;
  /** A small text link on one prompt's card, with the form opening there on that prompt. */
  link?: boolean;
  /** A full-width secondary button (navy, cream outline) instead of the cream one. */
  ghost?: boolean;
  promptId?: string;
  promptText?: string;
}) {
  const [prompts, setPrompts] = useState<FormPrompt[] | null>(null);
  const [form, setForm] = useState(blank);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function api<T>(init?: RequestInit): Promise<T> {
    // results saved before this feature have no token; the run record may still hold it
    let t = token;
    if (!t) {
      const run = JSON.parse(localStorage.getItem(runKey(date)) ?? "null") as { runId: string; token: string } | null;
      if (run?.runId === runId) t = run.token;
    }
    const res = await fetch(`/api/run/${runId}/report`, { ...init, headers: { "content-type": "application/json", "x-run-token": t ?? "" } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data as { error?: string }).error ?? `http_${res.status}`);
    return data as T;
  }

  const pick = (p: FormPrompt | undefined, type = "") => setForm({ ...blank, type, promptId: p?.promptId ?? "", typed: p?.typed ?? "" });
  const answer = form.answer ?? form.typed;

  async function attempt(f: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(ERRORS[(e as Error).message] ?? "Couldn't send that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const open = () =>
    attempt(async () => {
      const data = await api<{ prompts: FormPrompt[] }>();
      setSent(false);
      if (!link) {
        setPrompts(data.prompts);
        return pick(data.prompts.find((p) => !p.reported));
      }
      // a card's link is about its own prompt only
      const own = data.prompts.find((p) => p.promptId === promptId || p.text === promptText);
      if (!own || own.reported) return setError(own ? ERRORS.already_reported : ERRORS.run_not_found);
      setPrompts(data.prompts);
      pick(own);
    });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      const { answer: _, ...body } = form;
      await api({ method: "POST", body: JSON.stringify(form.type === "new_answer" ? { ...body, suggested: answer } : body) });
      setPrompts((list) => list!.map((p) => (p.promptId === form.promptId ? { ...p, reported: true } : p)));
      setSent(true);
    });
  };

  const left = prompts?.some((p) => !p.reported);

  return (
    <section className={`flex flex-col items-center gap-2 text-sm ${ghost ? "w-full" : ""}`}>
      {!prompts && (
        <button onClick={open} disabled={busy} className={link ? "self-start text-sm font-semibold text-link underline underline-offset-4" : ghost ? "ghost-btn w-full" : "chunk bg-cream px-4 py-1.5 font-semibold"}>
          Report a missed answer
        </button>
      )}
      {prompts && sent && <p className="font-semibold">Thanks, we&apos;ll review it.</p>}
      {prompts && sent && left && !link && (
        <button
          onClick={() => {
            setSent(false);
            pick(prompts.find((p) => !p.reported));
          }}
          className="chunk bg-cream px-4 py-1.5 font-semibold"
        >
          Report another
        </button>
      )}
      {prompts && !sent && !left && <p className="text-muted">You&apos;ve reported every prompt in this dive.</p>}
      {prompts && !sent && left && (
        <form onSubmit={submit} className={`flex w-full flex-col gap-2 paper ${link ? "p-3" : "p-5"}`}>
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-xs text-muted">What kind of miss was this?</legend>
            {TYPES.map((t) => (
              <label key={t.value} className="flex items-start gap-2 text-left">
                <input type="radio" name="type" required className="mt-1 h-4 w-4 shrink-0 accent-navy" checked={form.type === t.value} onChange={() => setForm({ ...form, type: t.value })} />
                <span>
                  {t.label}
                  {t.hint && <span className="block text-xs text-muted">{t.hint}</span>}
                </span>
              </label>
            ))}
          </fieldset>
          {/* a card's form is already on its prompt, and a dropdown would cut the wording off */}
          {!link && (
            <label className="flex flex-col gap-1 text-xs text-muted">
              Which prompt
              <select className={field} value={form.promptId} onChange={(e) => pick(prompts.find((p) => p.promptId === e.target.value), form.type)}>
                {prompts.map((p) => (
                  <option key={p.promptId} value={p.promptId} disabled={p.reported}>
                    {p.text}
                    {p.reported ? " (reported)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {form.type === "alias" && (
            <>
            <label className="flex flex-col gap-1 text-xs text-muted">
              What you typed
              <input className={field} required maxLength={80} value={form.typed} onChange={(e) => setForm({ ...form, typed: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              What it should have counted as
              <input className={field} required maxLength={80} value={form.suggested} onChange={(e) => setForm({ ...form, suggested: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Note (optional)
              <textarea className={field} rows={2} maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </label>
            </>
          )}
          {form.type === "new_answer" && (
            <>
              <label className="flex flex-col gap-1 text-xs text-muted">
                The answer you&apos;re suggesting
                <input className={field} required maxLength={80} value={answer} onChange={(e) => setForm({ ...form, answer: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted">
                Why it fits the prompt (optional)
                <textarea className={field} rows={2} maxLength={200} placeholder="e.g. it opened in 2025, or it's on the official list" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              </label>
            </>
          )}
          <div className="flex gap-4">
            <button disabled={busy} className="chunk bg-gold px-4 py-2 font-medium text-navy disabled:opacity-50">
              Send report
            </button>
            <button type="button" onClick={() => setPrompts(null)} className="chunk bg-cream px-4 py-2 font-semibold">
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && <p className="text-error">{error}</p>}
    </section>
  );
}
