"use client";

import { useState } from "react";
import { call, danger, primary } from "./shared";
import { describeFix, describeIssue, type CheckReport, type Issue, type PassedTest } from "@/lib/promptCheck";
import type { Prompt } from "@/lib/types";

export const runCheck = (promptIds: string[]) => call<{ reports: CheckReport[] }>("/api/admin/check", { method: "POST", body: JSON.stringify({ promptIds }) }).then((d) => d.reports);

/** Saves the answer's aliases without this one, read afresh so no newer alias is lost. */
async function removeAlias(promptId: string, answerId: string, text: string) {
  const { prompts } = await call<{ prompts: Prompt[] }>("/api/admin/prompts");
  const answer = prompts.find((p) => p.id === promptId)?.answers.find((a) => a.id === answerId);
  if (!answer) throw new Error("That answer is no longer there.");
  const aliases = answer.aliases.map((x) => x.text).filter((t) => t !== text);
  await call(`/api/admin/prompts/${promptId}/answers/${answerId}`, { method: "PATCH", body: JSON.stringify({ aliases }) });
}

/** One prompt's check, with a button for each alias it suggests adding or removing. */
export function MatchReport({ report, onChanged }: { report: CheckReport; onChanged: () => Promise<unknown> }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function apply({ fix }: Issue) {
    if (!fix || fix.type === "add_filler") return;
    setBusy(true);
    setError(null);
    try {
      if (fix.type === "add_alias") await call(`/api/admin/prompts/${report.promptId}/aliases`, { method: "POST", body: JSON.stringify({ answerId: fix.answerId, alias: fix.text }) });
      else await removeAlias(report.promptId, fix.answerId, fix.text);
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  const list = (issues: Issue[]) => (
    <ul className="flex max-h-72 flex-col gap-1.5 overflow-y-auto break-words">
      {issues.map((i, n) => (
        <li key={n} className="flex items-start justify-between gap-2 border-t border-tint/15 pt-1.5">
          <span>
            {describeIssue(i)}
            {i.fix && <span className="block text-muted">Suggested: {describeFix(i.fix)}</span>}
          </span>
          {i.fix && i.fix.type !== "add_filler" && (
            <button className={`${i.fix.type === "add_alias" ? primary : danger} shrink-0`} disabled={busy} onClick={() => apply(i)}>
              {i.fix.type === "add_alias" ? "Add alias" : "Remove alias"}
            </button>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-2 text-xs" role="region" aria-label={`Matching report: ${report.text}`}>
      <p className={`font-semibold ${report.failed ? "text-error" : "text-success"}`}>
        {report.passed} passed, {report.failed} failed
      </p>
      {error && <p className="text-error">{error}</p>}
      {report.problems.length > 0 && list(report.problems)}
      {report.warnings.length > 0 && (
        <details>
          <summary>{report.warnings.length} warnings (nothing fails)</summary>
          {list(report.warnings)}
        </details>
      )}
      <Passed tests={report.passedTests} />
    </div>
  );
}

/** Collapsed, and only drawn once opened: a long list has thousands. */
function Passed({ tests }: { tests: PassedTest[] }) {
  const [open, setOpen] = useState(false);
  if (!tests.length) return null;
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Show {tests.length} passed tests</summary>
      {open && (
        <ul className="flex max-h-72 flex-col gap-0.5 overflow-y-auto break-words pt-1 text-muted">
          {tests.map((t, n) => (
            <li key={n}>
              “{t.input}” → {t.expected ?? "nothing"}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
