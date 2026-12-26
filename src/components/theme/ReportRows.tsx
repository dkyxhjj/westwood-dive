"use client";

import { useState } from "react";
import { tiltOf } from "@/lib/reportCard";
import { styleOf } from "@/lib/tierThemes";
import type { FinishSummary } from "@/store/game";
import { AnswerList } from "../AllAnswers";
import { GradeTabs } from "./GradeTabs";
import { useDetails } from "../ResultsSummary";
import { ReportMissed } from "../ReportMissed";
import type { SlotDetail } from "../ResultCard";
import { GradeBadge } from "./GradeBadge";
import { useTierTheme } from "./TierThemeProvider";

/** One prompt on the finished page's report card: the prompt, the player's answer and its grade. A tap opens the whole answer list. */
function ReportRow({ played, index, detail }: { played: FinishSummary; index: number; detail?: SlotDetail }) {
  const theme = useTierTheme();
  const [open, setOpen] = useState(false);
  const slot = played.slots[index];
  const grade = styleOf(theme, slot.tier);
  const typed = detail?.typed ?? slot.typed ?? null;
  const line = slot.tier
    ? detail?.percent != null
      ? `${detail.percent}% of players picked this`
      : `${theme.noun}: ${grade.label} (${slot.points} points)`
    : typed
      ? `You typed “${typed}”, which isn't on the list.`
      : null;
  // under the list, except on a miss, where it comes first
  const report = <ReportMissed runId={played.runId} date={played.date} token={played.token} link promptId={detail?.promptId} promptText={slot.prompt} />;
  return (
    <li className="rc-row">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-12 w-full items-center gap-2 py-2 text-left">
        <span className="rc-num self-start font-grade">
          <span className="sr-only">Prompt </span>
          {index + 1}
        </span>
        <span className="min-w-0 flex-1 break-words">
          <span className="block text-xs leading-4 text-muted">{slot.prompt}</span>
          <span className={`block font-grade text-lg font-extrabold leading-6 tracking-tight ${slot.tier ? "" : "text-muted"}`}>{slot.tier ? slot.answer : "No answer"}</span>
        </span>
        <span className="rc-stamp" style={{ "--i": index } as React.CSSProperties}>
          <GradeBadge style={grade} size={32} tilt={tiltOf(index)} seed={index} />
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${open ? "rotate-180" : ""}`} aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="flex flex-col gap-2 pb-3 pt-1">
          {line && <p className="text-sm font-semibold">{line}</p>}
          {!slot.tier && report}
          <AnswerList dive={played.puzzleNumber} index={index} version={played.version ?? 1} Rows={GradeTabs} />
          {slot.tier && report}
        </div>
      )}
    </li>
  );
}

/** The finished page's rows, in place of the report card's plain ones. */
export function ReportRows({ played }: { played: FinishSummary }) {
  const details = useDetails(played.runId, played.token);
  return (
    <ol className="mt-4" aria-label="Your answers">
      {played.slots.map((_, i) => (
        <ReportRow key={i} played={played} index={i} detail={details[i]} />
      ))}
    </ol>
  );
}
