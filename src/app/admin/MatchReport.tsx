"use client";

import { useState } from "react";
import { call, primary } from "./shared";
import { describeFix, describeIssue, type CheckReport, type Issue } from "@/lib/promptCheck";

export const runCheck = (promptIds: string[]) => call<{ reports: CheckReport[] }>("/api/admin/check", { method: "POST", body: JSON.stringify({ promptIds }) }).then((d) => d.reports);

/** One prompt's check, with a button for each alias it suggests adding. */
export function MatchReport({ report, onAdded }: { report: CheckReport; onAdded: () => Promise<unknown> }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add(issue: Issue) {
    if (issue.fix?.type !== "add_alias") return;
    setBusy(true);
    setError(null);
    try {
      await call(`/api/admin/prompts/${report.promptId}/aliases`, { method: "POST", body: JSON.stringify({ answerId: issue.fix.answerId, alias: issue.fix.text }) });
      await onAdded();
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
          {i.fix?.type === "add_alias" && (
            <button className={`${primary} shrink-0`} disabled={busy} onClick={() => add(i)}>
              Add alias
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
    </div>
  );
}
