"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, btn } from "./shared";
import { TIERS } from "@/lib/scoring";

export interface AnswerFields {
  text: string;
  category: string;
  name: string;
  aliases: string[];
  tier: string;
  confirmed?: boolean;
  /** The checkbox, sent under the name the caller gave it. */
  keepOld?: boolean;
  keepTyped?: boolean;
}

/** Adds or renames one answer, with the prompt's wording editable above it. One request saves both. */
export function AnswerDialog({
  title = "Add answer",
  nameLabel = "New answer",
  prompt,
  name = "",
  aliases = "",
  tier = "",
  keep,
  needsTier = false,
  note,
  onSave,
  onClose,
}: {
  title?: string;
  nameLabel?: string;
  prompt: { text: string; category: string };
  name?: string;
  aliases?: string;
  tier?: string;
  /** "Keep … as an alias", ticked to start; shown once the name differs from `original`. */
  keep?: { field: "keepOld" | "keepTyped"; label: string; original: string };
  needsTier?: boolean;
  note?: string;
  onSave: (fields: AnswerFields) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [f, setF] = useState({ text: prompt.text, category: prompt.category, name, aliases, tier });
  const [kept, setKept] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const set = (next: Partial<typeof f>) => {
    setF({ ...f, ...next });
    setError(null);
    setWarning(null);
  };

  async function save(confirmed = false) {
    setBusy(true);
    setError(null);
    try {
      await onSave({ ...f, aliases: f.aliases.split("|"), confirmed, ...(keep ? { [keep.field]: kept } : {}) });
      onClose();
    } catch (e) {
      // the server asks first when players have already seen the old wording
      if (e instanceof ApiError && e.code === "wording_seen") setWarning(e.message);
      else setError((e as Error).message);
      setBusy(false);
    }
  }

  const label = "flex flex-col gap-1 text-xs text-muted";
  return (
    <dialog ref={dialog} onClose={onClose} aria-label={title} className="paper m-auto w-[min(24rem,calc(100vw-2rem))] p-4 text-navy backdrop:bg-black/50">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className={label}>
          Prompt
          <textarea value={f.text} rows={2} maxLength={200} onChange={(e) => set({ text: e.target.value })} className="field p-2 text-sm" />
        </label>
        <label className={label}>
          Category
          <input value={f.category} maxLength={60} onChange={(e) => set({ category: e.target.value })} className="field px-2 py-1 text-sm" />
        </label>
        <label className={label}>
          {nameLabel}
          <input value={f.name} maxLength={80} autoFocus onChange={(e) => set({ name: e.target.value })} className="field px-2 py-1 text-sm" />
        </label>
        {keep && f.name.trim() !== keep.original && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-navy" checked={kept} onChange={(e) => setKept(e.target.checked)} />
            {keep.label}
          </label>
        )}
        <label className={label}>
          Aliases (separate with |)
          <input value={f.aliases} onChange={(e) => set({ aliases: e.target.value })} className="field px-2 py-1 text-sm" />
        </label>
        <label className={label}>
          Tier
          <select value={f.tier} onChange={(e) => set({ tier: e.target.value })} className="field px-2 py-1 text-sm">
            <option value="">{needsTier ? "Choose a tier…" : "No tier yet"}</option>
            {TIERS.map((t) => (
              <option key={t.name} value={t.name}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        {note && <p className="text-xs text-muted">{note}</p>}
        {error && <p className="text-sm text-error">{error}</p>}
        {warning && <p className="text-sm font-semibold">{warning}</p>}
        <div className="flex gap-2">
          {warning ? (
            <button type="button" className="chunk bg-gold px-3 py-1 text-xs font-medium text-navy disabled:opacity-40" disabled={busy} onClick={() => save(true)}>
              Yes, change it
            </button>
          ) : (
            <button className="chunk bg-gold px-3 py-1 text-xs font-medium text-navy disabled:opacity-40" disabled={busy || !f.name.trim() || (needsTier && !f.tier)}>
              Save
            </button>
          )}
          <button type="button" className={btn} onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}
