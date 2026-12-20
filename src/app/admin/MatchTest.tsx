"use client";

import { useState } from "react";
import { MatchReport, runCheck } from "./MatchReport";
import { call, primary } from "./shared";
import { formatGuesses, type CheckReport } from "@/lib/promptCheck";
import type { Prompt } from "@/lib/types";

/** The Prompts tab's "Test matching": the report, and the extra guesses saved with the prompt. */
export function MatchTest({ prompt, onChanged }: { prompt: Prompt; onChanged: () => Promise<unknown> }) {
  const [report, setReport] = useState<CheckReport | null>(null);
  const [guesses, setGuesses] = useState(() => formatGuesses(prompt));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function test() {
    setBusy(true);
    setError(null);
    try {
      // saved first, so the report includes them and they're rerun next time
      await call(`/api/admin/prompts/${prompt.id}/guesses`, { method: "PUT", body: JSON.stringify({ text: guesses }) });
      setReport((await runCheck([prompt.id]))[0]);
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-xs text-muted">
        Extra guesses, one per line: input =&gt; expected answer, or input =&gt; none
        <textarea value={guesses} onChange={(e) => setGuesses(e.target.value)} rows={3} className="field p-2 text-sm" />
      </label>
      <button className={`${primary} self-start`} disabled={busy} onClick={test}>
        {busy ? "Testing…" : "Test matching"}
      </button>
      {error && <p className="text-xs text-error">{error}</p>}
      {report && (
        <MatchReport
          report={report}
          onAdded={async () => {
            setReport((await runCheck([prompt.id]))[0]);
            await onChanged();
          }}
        />
      )}
    </div>
  );
}
