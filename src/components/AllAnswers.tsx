"use client";

import { useEffect, useState } from "react";
import { TierChip } from "./TierChip";
import { useTierTheme } from "./theme/TierThemeProvider";
import { isReportCard } from "@/lib/tierThemes";

export interface List {
  version: number;
  completeSet: boolean;
  found: number;
  answers: { answer: string; tier: Parameters<typeof TierChip>[0]["tier"]; points: number; percent: number; found: boolean }[];
}

/** Rows shown before "Show all". */
const SHORT = 15;

/** The rows of a long list before "Show all": the first 15, and any of the player's own below them. */
export const shortList = <T extends { found: boolean }>(answers: T[]) => answers.filter((a, i) => i < SHORT || a.found);

export function AnswerRows({ list }: { list: List }) {
  const [all, setAll] = useState(false);
  const rows = all ? list.answers : shortList(list.answers);
  return (
    <>
      {list.completeSet && (
        <p className="mb-2 text-sm font-semibold">
          You found {list.found} of {list.answers.length}
        </p>
      )}
      <ul className="flex flex-col gap-1">
        {rows.map((a) => (
          <li key={a.answer} className={`flex items-center gap-2 rounded-xl border-2 px-2 py-1 text-sm ${a.found ? "border-navy bg-gold/50" : "border-transparent bg-white/60"}`}>
            <span className="w-4 shrink-0">
              {a.found && (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M4 12l5 5L20 6" />
                  </svg>
                  <span className="sr-only">You got this: </span>
                </>
              )}
            </span>
            <span className="min-w-0 flex-1 break-words">
              <span className="block font-semibold">{a.answer}</span>
              <span className="flex flex-wrap items-center gap-x-2 text-xs">
                <TierChip tier={a.tier} />
                <span className="text-muted">{a.percent}% of players</span>
              </span>
            </span>
            <span className="shrink-0 font-bold tabular-nums">{a.points} pts</span>
          </li>
        ))}
      </ul>
      {!all && rows.length < list.answers.length && (
        <button type="button" onClick={() => setAll(true)} className="chunk mt-2 w-full bg-cream px-4 py-1.5 text-sm text-navy">
          Show all {list.answers.length}
        </button>
      )}
    </>
  );
}

/**
 * One prompt's whole list, asked for each time it's shown so the percentages are current. The
 * server decides whether this player may have it. `version` hides a list from a newer version of
 * the dive than the result beside it. `Rows` draws it: one long list unless told otherwise.
 */
export function AnswerList({ dive, index, version, Rows = AnswerRows }: { dive: number; index: number; version?: number; Rows?: (p: { list: List }) => React.ReactNode }) {
  const [list, setList] = useState<List | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void (async () => {
      const res = await fetch(`/api/answers?dive=${dive}&prompt=${index}`).catch(() => null);
      const data = await res?.json().catch(() => null);
      if (!live) return;
      if (!res?.ok || !data) setError(data?.error === "list_locked" ? "Finish a run on this dive to see its answers." : "Couldn't load the answers. Try again.");
      else if (version !== undefined && data.version !== version) setError("This dive was replaced, so its old list is gone.");
      else setList(data);
    })();
    return () => {
      live = false;
    };
  }, [dive, index, version]);
  return error ? <p className="text-sm">{error}</p> : list ? <Rows list={list} /> : <p className="text-sm text-muted">Loading…</p>;
}

/** The "See all answers" toggle under one prompt. */
export function AllAnswers({ dive, index, version }: { dive: number; index: number; version?: number }) {
  const [open, setOpen] = useState(false);
  const rc = isReportCard(useTierTheme());
  const toggle = () => setOpen(!open);

  return (
    <div className={rc ? "px-4 pb-4" : "px-3 pb-3"}>
      {rc ? (
        <button type="button" onClick={toggle} aria-expanded={open} className="inline-flex items-center gap-1 text-sm font-bold text-navy">
          {open ? "Hide all answers" : "See all answers"}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className={open ? "rotate-90" : ""} aria-hidden>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      ) : (
        <button type="button" onClick={toggle} aria-expanded={open} className="text-sm font-semibold text-link underline underline-offset-4">
          {open ? "Hide all answers" : "See all answers"}
        </button>
      )}
      {open && (
        <div className="mt-2">
          <AnswerList dive={dive} index={index} version={version} />
        </div>
      )}
    </div>
  );
}
