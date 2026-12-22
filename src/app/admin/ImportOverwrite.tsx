"use client";

import { useState } from "react";
import type { OverwritePlan, OverwriteTarget } from "@/lib/importPrompt";
import type { PromptStatus } from "@/lib/types";

/** Where the prompt is used, as one line. */
function diveLine(t: OverwriteTarget): string {
  if (t.live !== null) return `In live Dive #${t.live}`;
  if (t.scheduled !== null) return `In scheduled Dive #${t.scheduled}`;
  if (t.lastDive !== null) return `Used in Dive #${t.lastDive}`;
  return "Not in a dive yet";
}

/** A count with its names behind a toggle; just the line when there are none. */
function ChangeList({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return <p className="text-xs text-muted">{label}: 0</p>;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer font-semibold">
        {label}: {items.length}
      </summary>
      <ul className="ml-4 mt-1 list-disc">
        {items.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ul>
    </details>
  );
}

/**
 * The preview of an import that overwrites a prompt: which one, what changes (for the box as it's
 * ticked) and why it can't be saved, if it can't.
 */
export function OverwritePanel({
  target,
  plan,
  blockers,
  keep,
  onKeep,
  onUnpick,
}: {
  target: OverwriteTarget;
  plan: OverwritePlan;
  blockers: string[];
  keep: boolean;
  onKeep: (keep: boolean) => void;
  /** Only for a prompt picked by hand: go back to saving a new prompt. */
  onUnpick?: () => void;
}) {
  const c = plan.changes;
  const kept = c.answersNotInFile.filter((a) => a.kept).length;
  const problems = [...blockers, ...plan.problems];
  return (
    <div className="paper mb-3 flex flex-col gap-2 px-4 py-3 text-sm">
      <div>
        <p className="font-semibold">{target.found === "text" ? "This prompt already exists" : "Overwriting an existing prompt"}</p>
        {target.found === "picked" && <p className="text-xs">&ldquo;{target.text}&rdquo; takes this file&rsquo;s wording.</p>}
        <p className="text-xs text-muted">
          {statusLabel(target.status)} · {target.answers} {target.answers === 1 ? "answer" : "answers"} · {diveLine(target)}
        </p>
        <div className="flex flex-wrap gap-x-4">
          {/* a plain link: the browser saves the file, and the admin cookie goes along */}
          <a className="text-xs font-semibold underline" href={`/api/admin/prompts/${encodeURIComponent(target.id)}/import-text`} download>
            Download current list
          </a>
          {onUnpick && (
            <button type="button" className="text-xs font-semibold underline" onClick={onUnpick}>
              Save as a new prompt instead
            </button>
          )}
        </div>
      </div>
      {problems.length > 0 && (
        <ul className="text-sm font-semibold text-error">
          {problems.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-navy" checked={keep} onChange={(e) => onKeep(e.target.checked)} />
        Keep answers and aliases that aren&rsquo;t in this file
      </label>
      <p className="-mt-1 pl-6 text-xs text-muted">{keep ? "They may be ones you added in admin." : "The file replaces the list exactly."}</p>
      <div className="flex flex-col gap-1">
        <p className="text-xs font-semibold">What changes ({plan.answers} answers after)</p>
        <ChangeList label="Answers added" items={c.added.map((a) => (a.restored ? `${a.name} (brought back)` : a.name))} />
        <ChangeList
          label={`Answers not in your file${c.answersNotInFile.length ? ` (${kept} kept, ${c.answersNotInFile.length - kept} removed)` : ""}`}
          items={c.answersNotInFile.map((a) => `${a.name}: ${a.kept ? "kept" : "removed"}`)}
        />
        <ChangeList label="Aliases not in your file" items={c.aliasesNotInFile.map((a) => `${a.alias} (${a.answer}): ${a.kept ? "kept" : "removed"}`)} />
        <ChangeList label="Aliases moving to another answer" items={c.aliasesMoved.map((a) => `${a.alias}: ${a.from} → ${a.to}`)} />
        <ChangeList label="Tier changes" items={c.tiers.map((t) => `${t.answer}: ${t.from} → ${t.to}`)} />
      </div>
    </div>
  );
}

const statusLabel = (s: PromptStatus) => s[0].toUpperCase() + s.slice(1);

/** "Overwrite an existing prompt instead": a search over the prompts that aren't archived. */
export function PromptPicker({ choices, onPick, disabled }: { choices: { id: string; text: string; status: PromptStatus }[]; onPick: (id: string) => void; disabled: boolean }) {
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = choices.filter((c) => words.every((w) => c.text.toLowerCase().includes(w))).slice(0, 30);
  return (
    <details className="paper mb-3 px-4 py-3 text-sm">
      <summary className="cursor-pointer font-semibold">Overwrite an existing prompt instead</summary>
      <p className="mt-1 text-xs text-muted">For when your file words it a little differently. The prompt takes the file&rsquo;s wording.</p>
      <input
        type="search"
        aria-label="Search prompts"
        placeholder="Search prompts"
        className="field mt-2 w-full px-3 py-1.5 text-sm"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <ul className="mt-2 max-h-64 overflow-y-auto">
        {shown.map((c) => (
          <li key={c.id}>
            <button type="button" disabled={disabled} className="w-full rounded px-2 py-1 text-left hover:bg-tint/10 disabled:opacity-50" onClick={() => onPick(c.id)}>
              {c.text} <span className="text-xs text-muted">· {c.status}</span>
            </button>
          </li>
        ))}
        {!shown.length && <li className="px-2 py-1 text-xs text-muted">No prompt matches.</li>}
      </ul>
    </details>
  );
}
