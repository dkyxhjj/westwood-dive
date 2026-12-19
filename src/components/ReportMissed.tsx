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
  run_not_found: "That run expired, so it can't be reported.",
};

const field = "field w-full px-3 py-1.5 text-sm";

/** "Report a missed answer" on the results of a finished dive. Shows nothing from the answer lists. */
export function ReportMissed({ runId, date, token }: { runId: string; date: string; token?: string }) {
  const [prompts, setPrompts] = useState<FormPrompt[] | null>(null);
  const [form, setForm] = useState({ promptId: "", typed: "", suggested: "", note: "" });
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

  const pick = (p: FormPrompt | undefined) => setForm({ promptId: p?.promptId ?? "", typed: p?.typed ?? "", suggested: "", note: "" });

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
      setPrompts(data.prompts);
      setSent(false);
      pick(data.prompts.find((p) => !p.reported));
    });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      await api({ method: "POST", body: JSON.stringify(form) });
      setPrompts((list) => list!.map((p) => (p.promptId === form.promptId ? { ...p, reported: true } : p)));
      setSent(true);
    });
  };

  const left = prompts?.some((p) => !p.reported);

  return (
    <section className="flex flex-col items-center gap-2 text-sm">
      {!prompts && (
        <button onClick={open} disabled={busy} className="chunk bg-cream px-4 py-1.5 font-semibold">
          Report a missed answer
        </button>
      )}
      {prompts && sent && <p className="font-semibold">Thanks, we&apos;ll review it.</p>}
      {prompts && sent && left && (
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
        <form onSubmit={submit} className="flex w-full flex-col gap-2 paper p-5">
          <label className="flex flex-col gap-1 text-xs text-muted">
            Which prompt
            <select className={field} value={form.promptId} onChange={(e) => pick(prompts.find((p) => p.promptId === e.target.value))}>
              {prompts.map((p) => (
                <option key={p.promptId} value={p.promptId} disabled={p.reported}>
                  {p.text}
                  {p.reported ? " (reported)" : ""}
                </option>
              ))}
            </select>
          </label>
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
