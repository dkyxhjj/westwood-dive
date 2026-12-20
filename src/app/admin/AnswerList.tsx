"use client";

import { useState } from "react";
import { AnswerRow } from "./AnswerRow";
import { SearchBar } from "./SearchBar";
import { answerMatches } from "@/lib/adminSearch";
import type { Answer } from "@/lib/types";

/** A prompt's answers and their search. Rows searched away are only hidden, so a half-done edit stays. */
export function AnswerList({ promptId, answers, onChanged }: { promptId: string; answers: Answer[]; onChanged: () => Promise<unknown> }) {
  const [query, setQuery] = useState("");
  const rows = answers.map((answer) => ({ answer, shown: answerMatches(answer, query) }));
  const shown = rows.filter((r) => r.shown).length;
  return (
    <div className="flex flex-col gap-2">
      <SearchBar value={query} onChange={setQuery} label="Search answers and aliases" shown={shown} total={answers.length} noun="answers" />
      {shown === 0 && answers.length > 0 && <p className="text-xs text-muted">No answers match.</p>}
      <ul className="flex max-h-96 flex-col gap-4 overflow-y-auto p-1 pr-2">
        {rows.map((r) => (
          <AnswerRow key={r.answer.id} promptId={promptId} answer={r.answer} onChanged={onChanged} hidden={!r.shown} />
        ))}
      </ul>
    </div>
  );
}
