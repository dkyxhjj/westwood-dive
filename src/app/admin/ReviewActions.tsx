"use client";

import { useState } from "react";
import { AnswerDialog } from "./AnswerDialog";
import { btn, call, post, primary, danger } from "./shared";
import type { Prompt } from "@/lib/types";

export interface ReviewItem {
  /** The review queue's id for this input. */
  id: string;
  promptId: string;
  example: string;
  promptText: string;
  promptCategory: string;
}

export interface ReviewChoice {
  id: string;
  canonical: string;
}

/** What can be done with a turned-down input: add it as an alias or a new answer, or dismiss it (here or on every prompt). */
export function ReviewActions({ item, choices, dismissable, onDone, onMsg }: { item: ReviewItem; choices: ReviewChoice[]; dismissable?: boolean; onDone: () => Promise<unknown>; onMsg: (m: string) => void }) {
  const [pick, setPick] = useState("");
  const [dialog, setDialog] = useState<"new" | "rename" | null>(null);
  /** The answer being renamed, read when asked for: the list has only names. */
  const [answer, setAnswer] = useState<{ canonical: string; aliases: string[]; tier?: string; id: string } | null>(null);
  const send = async (body: object) => {
    const notice = await post("/api/admin/review", { ...body, id: item.id });
    await onDone();
    if (notice) onMsg(notice);
  };
  async function rename() {
    try {
      const { prompt } = await call<{ prompt: Prompt }>(`/api/admin/prompts/${encodeURIComponent(item.promptId)}`);
      const a = prompt.answers.find((x) => x.id === pick);
      if (!a) return onMsg("That answer is no longer there.");
      setAnswer({ id: a.id, canonical: a.canonical, aliases: a.aliases.map((x) => x.text), tier: a.tier });
      setDialog("rename");
    } catch (e) {
      onMsg((e as Error).message);
    }
  }
  const act = (body: object) => send(body).catch((e: Error) => onMsg(e.message));
  const prompt = { text: item.promptText, category: item.promptCategory };

  return (
    <div className="flex flex-col gap-2">
      <div className="dv-pick">
        <select aria-label="Existing answer" value={pick} onChange={(e) => setPick(e.target.value)} className="field px-2 py-1 text-xs">
          <option value="">Add as alias of…</option>
          {choices.map((a) => (
            <option key={a.id} value={a.id}>
              {a.canonical}
            </option>
          ))}
        </select>
        <button className={primary} disabled={!pick} onClick={() => act({ action: "alias", answerId: pick })}>
          Add alias
        </button>
      </div>
      <div className="dv-actions">
        <button className={btn} disabled={!pick} onClick={rename}>
          Rename &amp; add alias
        </button>
        <button className={btn} onClick={() => setDialog("new")}>
          New answer
        </button>
      </div>
      {dismissable && (
        <div className="dv-actions dv-last">
          <button className={danger} onClick={() => act({ action: "dismiss" })}>
            Dismiss
          </button>
          <button className={danger} onClick={() => act({ action: "dismiss-everywhere" })}>
            Dismiss this input everywhere
          </button>
        </div>
      )}
      {dialog === "new" && (
        <AnswerDialog prompt={prompt} name={item.example} keep={{ field: "keepTyped", label: `Keep “${item.example}” as an alias`, original: item.example }} onClose={() => setDialog(null)} onSave={(fields) => send({ ...fields, action: "new-answer" })} />
      )}
      {dialog === "rename" && answer && (
        <AnswerDialog
          title="Rename answer"
          nameLabel="Answer name"
          prompt={prompt}
          name={answer.canonical}
          aliases={answer.aliases.join(" | ")}
          tier={answer.tier ?? ""}
          keep={{ field: "keepOld", label: "Keep the old name as an alias", original: answer.canonical }}
          note={`“${item.example}” will be accepted as this answer.`}
          onClose={() => setDialog(null)}
          onSave={(fields) => send({ ...fields, action: "alias", answerId: answer.id })}
        />
      )}
    </div>
  );
}
