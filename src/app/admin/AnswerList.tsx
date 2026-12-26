"use client";

import { useState } from "react";
import { AnswerRow } from "./AnswerRow";
import { More } from "./More";
import { SearchBar } from "./SearchBar";
import { answerMatches } from "@/lib/adminSearch";
import type { Answer } from "@/lib/types";

/** Rows drawn at first, and added each time the end is reached: hundreds at once is slow on a phone. */
const STEP = 30;

/** A prompt's answers and their search. A row once drawn is only hidden, so a half-done edit stays. */
export function AnswerList({ promptId, answers, onChanged }: { promptId: string; answers: Answer[]; onChanged: () => Promise<unknown> }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(STEP);
  const [drawn] = useState(() => new Set<string>());

  const matching = answers.filter((a) => answerMatches(a, query));
  const visible = new Set(matching.slice(0, limit).map((a) => a.id));
  for (const id of visible) drawn.add(id);
  const left = matching.length - visible.size;

  function search(next: string) {
    setQuery(next);
    setLimit(STEP);
  }
  return (
    <div className="flex flex-col gap-2">
      <SearchBar value={query} onChange={search} label="Search answers and aliases" shown={matching.length} total={answers.length} noun="answers" />
      {matching.length === 0 && answers.length > 0 && <p className="text-xs text-muted">No answers match.</p>}
      <ul className="flex max-h-96 flex-col gap-4 overflow-y-auto p-1 pr-2">
        {answers
          .filter((a) => drawn.has(a.id))
          .map((a) => (
            <AnswerRow key={a.id} promptId={promptId} answer={a} onChanged={onChanged} hidden={!visible.has(a.id)} />
          ))}
        <More boxed drawn={visible.size} left={left} onMore={() => setLimit((n) => n + STEP)} />
      </ul>
    </div>
  );
}
