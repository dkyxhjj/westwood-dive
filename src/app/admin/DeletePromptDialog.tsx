"use client";

import { useEffect, useRef, useState } from "react";
import type { PromptUsage } from "@/lib/store/types";
import type { Prompt } from "@/lib/types";
import { btn, call, danger } from "./shared";

type Usage = PromptUsage & { answers: number };

const when = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" });

/**
 * Confirms deleting a prompt, saying first what will happen: deleted for good if it was never
 * played, archived if it was, refused while the live dive or a queued one uses it. The server
 * checks all of it again when Delete is pressed.
 */
export function DeletePromptDialog({
  prompt,
  onDone,
  onClose,
  onSwap,
}: {
  prompt: Pick<Prompt, "id" | "text">;
  onDone: (result: "deleted" | "archived") => void;
  onClose: () => void;
  /** Opens the Schedule tab, where the dive's prompts are changed. */
  onSwap: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    cancel.current?.focus();
    call<Usage>(`/api/admin/prompts/${prompt.id}/usage`)
      .then(setUsage)
      .catch((e: Error) => setError(e.message));
  }, [prompt.id]);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const { result } = await call<{ result: "deleted" | "archived" }>(`/api/admin/prompts/${prompt.id}`, { method: "DELETE" });
      onDone(result);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const blocked = usage?.blockedBy;
  const archive = !!usage && usage.used;
  const title = archive && !blocked ? "Archive prompt?" : "Delete prompt?";
  return (
    <dialog ref={dialog} onClose={onClose} aria-label={title} className="paper m-auto w-[min(26rem,calc(100vw-2rem))] p-4 text-navy backdrop:bg-black/50">
      <div className="flex flex-col gap-3 text-sm">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="break-words font-semibold">&ldquo;{prompt.text}&rdquo;</p>
        {usage && (
          <p className="text-xs text-muted">
            {usage.answers} {usage.answers === 1 ? "answer" : "answers"} · {usage.dives === 0 ? "never in a dive" : `used in ${usage.dives} ${usage.dives === 1 ? "dive" : "dives"}`}
          </p>
        )}
        {!usage && !error && <p className="text-xs text-muted">Checking where it&apos;s used…</p>}
        {blocked && (
          <p className="text-error">
            It&apos;s in the {blocked.scheduled ? "queued" : "live"} Dive #{blocked.puzzleNumber} ({blocked.scheduled ? "goes live" : "live since"} {when(blocked.at)}). Swap it out first.
          </p>
        )}
        {usage && !blocked && archive && (
          <p>Players have seen it, so it will be archived, not deleted: past results, reveals, streaks and stats stay the same. It moves to the Archive list and leaves the dive builder, and you can restore it from there.</p>
        )}
        {usage && !blocked && !archive && <p>This permanently deletes the prompt and its answer list. This can&apos;t be undone.</p>}
        {error && <p className="text-error">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button ref={cancel} type="button" className={btn} onClick={onClose} autoFocus>
            Cancel
          </button>
          {blocked ? (
            <button type="button" className={btn} onClick={onSwap}>
              Swap it out first
            </button>
          ) : (
            <button type="button" className={danger} disabled={!usage || busy} onClick={remove}>
              {archive ? "Archive" : "Delete"}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
