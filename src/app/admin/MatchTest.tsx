"use client";

import { useEffect, useMemo, useState } from "react";
import { MatchReport, runCheck, type SentReport } from "./MatchReport";
import { btn, call, primary } from "./shared";
import { compileMatcher, type CompiledMatcher } from "@/lib/matcher";
import { formatGuesses, previewGuess, type Preview } from "@/lib/promptCheck";
import { activeAnswers, type Prompt } from "@/lib/types";

/**
 * The Prompts tab's "Test matching": trying one guess, the extra guesses saved with the prompt,
 * the full report, and what players really typed.
 */
export function MatchTest({ prompt, onChanged }: { prompt: Prompt; onChanged: () => Promise<unknown> }) {
  const [guesses, setGuesses] = useState(() => formatGuesses(prompt));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const matcher = useMemo(() => compileMatcher(prompt), [prompt]);

  /** How often a report was asked for; 0 is never. */
  const [asked, setAsked] = useState(0);
  const [result, setResult] = useState<{ report: SentReport; key: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // everything a report depends on in this prompt: it's rerun when any of it changes
  const key = `${asked}:${JSON.stringify([prompt.fillers, prompt.guesses, activeAnswers(prompt).map((a) => [a.id, a.canonical, a.aliases])])}`;
  useEffect(() => {
    if (!asked) return;
    let latest = true;
    setFailed(null);
    runCheck([prompt.id]).then(
      ([report]) => latest && setResult({ report, key }),
      (e: Error) => latest && (setFailed(key), setError(e.message)),
    );
    return () => {
      latest = false;
    };
  }, [asked, key, prompt.id]);
  const testing = !!asked && result?.key !== key && failed !== key;
  const stale = !!result && result.key !== key;

  /** Saves the test lines, so reports include them and they're rerun next time. */
  async function saveGuesses(text: string) {
    await call(`/api/admin/prompts/${prompt.id}/guesses`, { method: "PUT", body: JSON.stringify({ text }) });
    setGuesses(text);
    await onChanged();
  }

  /** Runs one change, showing why if it's refused. */
  async function act(change: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await change();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  const lines = guesses.split("\n").filter((l) => l.trim());
  const line = (input: string, expected: string) => `${input.trim()} => ${expected}`;
  const tests: Tests = {
    has: (input, expected) => lines.includes(line(input, expected)),
    add: (input, expected) => act(() => saveGuesses([...lines, line(input, expected)].join("\n"))),
  };

  return (
    <div className="flex flex-col gap-2">
      <TryGuess prompt={prompt} matcher={matcher} tests={tests} busy={busy} />
      <label className="flex flex-col gap-1 text-xs text-muted">
        Extra guesses, one per line: input =&gt; expected answer, or input =&gt; none
        <textarea value={guesses} onChange={(e) => setGuesses(e.target.value)} rows={3} className="field p-2 text-sm" />
      </label>
      <button
        className={`${primary} self-start`}
        disabled={busy || testing}
        onClick={() =>
          act(async () => {
            await saveGuesses(guesses);
            setAsked((n) => n + 1);
          })
        }
      >
        {busy || testing ? "Testing…" : "Test matching"}
      </button>
      {error && <p className="text-xs text-error">{error}</p>}
      {stale && (
        <p className="flex items-center gap-2 text-xs font-semibold">
          Out of date{testing ? ", rerunning…" : ""}
          {!testing && (
            <button className={btn} onClick={() => (setError(null), setAsked((n) => n + 1))}>
              Rerun
            </button>
          )}
        </p>
      )}
      {result && <MatchReport report={result.report} onChanged={onChanged} />}
      <RealMisses prompt={prompt} matcher={matcher} tests={tests} busy={busy} act={act} onChanged={onChanged} />
    </div>
  );
}

interface Tests {
  has: (input: string, expected: string) => boolean;
  add: (input: string, expected: string) => Promise<void>;
}

function describe(p: Preview): string {
  if (p.result === "too_short") return "Too short to be matched";
  if (p.result === "no_match") return p.weak ? `No match; might mean ${p.weak}` : "No match";
  if (p.result === "ambiguous") return "Ambiguous: equally close to two or more answers";
  const how = p.result === "typo" ? `typo, ${p.distance} ${p.distance === 1 ? "edit" : "edits"}` : "exact";
  return `${p.answer} (${how}${p.alias ? `, alias “${p.alias}”` : ""})`;
}

/** What the player gets for it: counted at once, a "Did you mean", or nothing. */
function verdict(p: Preview): string {
  if (p.scores) return p.result === "exact" && !p.alias ? "Scores as typed." : `Counts at once as ${p.answer}.`;
  if (p.narrower) return `Asks first: narrower than ${p.answer}, so the player gets “Did you mean ${p.answer}?”.`;
  if (p.answer || p.close.length || p.weak) return "Doesn't count yet: the player is asked “did you mean”.";
  return "Doesn't score.";
}

/** A test line can't hold its own separator. */
const canSave = (input: string) => !!input.trim() && !input.includes("=>") && input.trim().length <= 80;

/** Matched as it's typed, in the browser, by the same matcher the game uses. */
function TryGuess({ prompt, matcher, tests, busy }: { prompt: Prompt; matcher: CompiledMatcher; tests: Tests; busy: boolean }) {
  const [input, setInput] = useState("");
  /** What the test line should expect; null follows the match. */
  const [picked, setPicked] = useState<string | null>(null);
  const p = input.trim() ? previewGuess(prompt, matcher, input) : null;
  const expected = picked ?? p?.answer ?? "none";
  const names = activeAnswers(prompt).map((a) => a.canonical).sort((a, b) => a.localeCompare(b));
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1 text-xs text-muted">
        Try a guess
        <input value={input} maxLength={80} onChange={(e) => (setInput(e.target.value), setPicked(null))} className="field px-3 py-1.5 text-sm" />
      </label>
      {p && (
        <div className="flex flex-col gap-1 text-xs" aria-live="polite">
          <p className="font-semibold">{describe(p)}</p>
          {p.close.length > 0 && <p>Also close: {p.close.join(", ")}</p>}
          <p className="text-muted">{verdict(p)}</p>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Expected answer for the test line" value={expected} onChange={(e) => setPicked(e.target.value)} className="field max-w-48 px-2 py-1 text-xs">
              <option value="none">none</option>
              {names.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <button className={btn} disabled={busy || !canSave(input) || tests.has(input, expected)} onClick={() => tests.add(input, expected)}>
              {tests.has(input, expected) ? "Saved as test" : `Save test line => ${expected === "none" ? "none" : "answer"}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface Misses {
  misses: { example: string; count: number }[];
  total: number;
}

/** What counted runs had turned down on this prompt, each matched against the list as it is now. */
function RealMisses({ prompt, matcher, tests, busy, act, onChanged }: { prompt: Prompt; matcher: CompiledMatcher; tests: Tests; busy: boolean; act: (change: () => Promise<unknown>) => Promise<void>; onChanged: () => Promise<unknown> }) {
  const [data, setData] = useState<Misses | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const answers = activeAnswers(prompt).slice().sort((a, b) => a.canonical.localeCompare(b.canonical));
  return (
    <div className="flex flex-col gap-2">
      <button className={`${btn} self-start`} disabled={busy} onClick={() => act(async () => setData(await call<Misses>(`/api/admin/prompts/${prompt.id}/misses`)))}>
        Pull real misses
      </button>
      {data && (
        <div className="flex flex-col gap-1.5 text-xs">
          <p className="text-muted">
            {data.total === 0 ? "Nothing turned down in any counted run." : `${data.total} turned down in counted runs${data.total > data.misses.length ? `, ${data.misses.length} shown` : ""}.`}
          </p>
          <ul className="flex max-h-96 flex-col gap-2 overflow-y-auto break-words">
            {data.misses.map((m) => (
              <li key={m.example} className="flex flex-col gap-1 border-t border-tint/15 pt-1.5">
                <p>
                  <span className="font-semibold">“{m.example}”</span> · {m.count} {m.count === 1 ? "player" : "players"}
                </p>
                <p className="text-muted">Now: {describe(previewGuess(prompt, matcher, m.example))}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label={`Add “${m.example}” as an alias to`} value={pick[m.example] ?? ""} onChange={(e) => setPick({ ...pick, [m.example]: e.target.value })} className="field max-w-48 px-2 py-1 text-xs">
                    <option value="">Add as alias to…</option>
                    {answers.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.canonical}
                      </option>
                    ))}
                  </select>
                  <button
                    className={primary}
                    disabled={busy || !pick[m.example]}
                    onClick={() =>
                      act(async () => {
                        await call(`/api/admin/prompts/${prompt.id}/aliases`, { method: "POST", body: JSON.stringify({ answerId: pick[m.example], alias: m.example }) });
                        await onChanged();
                      })
                    }
                  >
                    Add
                  </button>
                  <button className={btn} disabled={busy || !canSave(m.example) || tests.has(m.example, "none")} onClick={() => tests.add(m.example, "none")}>
                    {tests.has(m.example, "none") ? "Saved as test" : "Save as => none test"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
