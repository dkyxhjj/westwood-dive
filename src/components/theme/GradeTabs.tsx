"use client";

import { useState } from "react";
import { styleOf } from "@/lib/tierThemes";
import { TIERS } from "@/lib/scoring";
import { shortList, type List } from "../AllAnswers";
import { GradeBadge } from "./GradeBadge";
import { useTierTheme } from "./TierThemeProvider";

/** Best first: A+, A, B, C, D. */
const GRADES = [...TIERS].sort((a, b) => b.points - a.points);

/** The grade shown first: A+, or the best one this list has. */
export const firstGrade = (answers: List["answers"]) => GRADES.find((g) => answers.some((a) => a.tier === g.name))?.name ?? GRADES[0].name;

/** An opened report card row's answers: five grades side by side, and the picked grade's answers under them. */
export function GradeTabs({ list }: { list: List }) {
  const theme = useTierTheme();
  const [picked, setPicked] = useState(() => firstGrade(list.answers));
  const [all, setAll] = useState(false);
  const inGrade = list.answers.filter((a) => a.tier === picked);
  const rows = all ? inGrade : shortList(inGrade);
  const { points } = GRADES.find((g) => g.name === picked)!;
  return (
    <div>
      {list.completeSet && (
        <p className="mb-2 text-sm font-semibold">
          You found {list.found} of {list.answers.length}
        </p>
      )}
      <div role="group" aria-label="Answers by grade" className="grid grid-cols-5 gap-1.5">
        {GRADES.map((g, i) => {
          const those = list.answers.filter((a) => a.tier === g.name);
          const mine = those.some((a) => a.found);
          const style = styleOf(theme, g.name);
          return (
            <button
              key={g.name}
              type="button"
              className="grade-tab"
              aria-pressed={picked === g.name}
              aria-label={`${style.label}: ${those.length} ${those.length === 1 ? "answer" : "answers"}${mine ? ", yours is here" : ""}`}
              disabled={those.length === 0}
              onClick={() => {
                setPicked(g.name);
                setAll(false);
              }}
            >
              <GradeBadge style={style} size={32} seed={i} />
              <span>{mine ? "Yours" : those.length}</span>
            </button>
          );
        })}
      </div>
      <p className="mb-1 mt-3 text-sm text-muted">
        {inGrade.length} {inGrade.length === 1 ? "answer" : "answers"}, {points} points each
      </p>
      <ul className="flex flex-col gap-1">
        {rows.map((a) => (
          <li key={a.answer} className={`flex items-center gap-3 rounded-xl border-2 px-3 py-1.5 text-sm ${a.found ? "border-navy bg-gold/50" : "border-transparent bg-white/60"}`}>
            <span className="min-w-0 flex-1 break-words font-semibold">
              {a.found && <span className="sr-only">You got this: </span>}
              {a.answer}
            </span>
            <span className="shrink-0 text-xs tabular-nums text-muted">{a.percent}% of players</span>
          </li>
        ))}
      </ul>
      {rows.length < inGrade.length && (
        <button type="button" onClick={() => setAll(true)} className="chunk mt-2 w-full bg-cream px-4 py-1.5 text-sm text-navy">
          Show all {inGrade.length}
        </button>
      )}
    </div>
  );
}
