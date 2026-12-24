"use client";

import { useState } from "react";
import { ApiError, btn, call, primary, danger } from "./shared";
import { TierSelect } from "./Tier";
import type { Answer } from "@/lib/types";

/** One answer in the Prompts tab: its tier, aliases, inline editing and deletion. */
export function AnswerRow({ promptId, answer: a, onChanged, hidden }: { promptId: string; answer: Answer; onChanged: () => Promise<unknown>; hidden?: boolean }) {
  const [alias, setAlias] = useState("");
  const [edit, setEdit] = useState<{ name: string; aliases: string; tier: string; keepOld: boolean } | null>(null);
  const [deleting, setDeleting] = useState<{ warning?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `/api/admin/prompts/${promptId}/answers/${a.id}`;

  async function run(f: () => Promise<unknown>, done?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await f();
      done?.();
      await onChanged();
    } catch (e) {
      // the current dive: the server wants a second yes
      if (e instanceof ApiError && e.code === "delete_warning") setDeleting({ warning: e.message });
      else {
        setError((e as Error).message);
        setDeleting(null);
      }
    }
    setBusy(false);
  }
  const patch = (body: object) => call(url, { method: "PATCH", body: JSON.stringify(body) });

  const tierSelect = (value: string, onChange: (tier: string) => void) => (
    <TierSelect aria-label={`Rarity tier for ${a.canonical}`} value={value} shown={value || a.rankTier} onChange={onChange} className="text-xs">
      <option value="">{a.rankTier ? `default (${a.rankTier})` : "needs a tier"}</option>
    </TierSelect>
  );

  if (edit) {
    return (
      <li className="paper shrink-0 px-3 py-2" hidden={hidden}>
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              () => patch({ ...edit, aliases: edit.aliases.split("|") }),
              () => setEdit(null),
            );
          }}
        >
          <input aria-label="Answer name" value={edit.name} maxLength={80} autoFocus onChange={(e) => setEdit({ ...edit, name: e.target.value })} className="field px-2 py-1 text-sm font-semibold" />
          <input aria-label="Aliases (separate with |)" placeholder="Aliases, separated by |" value={edit.aliases} onChange={(e) => setEdit({ ...edit, aliases: e.target.value })} className="field px-2 py-1 text-xs" />
          <div>{tierSelect(edit.tier, (tier) => setEdit({ ...edit, tier }))}</div>
          <label className="flex items-start gap-2 text-xs">
            <input type="checkbox" className="h-4 w-4 shrink-0 accent-navy" checked={edit.keepOld} onChange={(e) => setEdit({ ...edit, keepOld: e.target.checked })} />
            Keep the old name as an alias
          </label>
          {error && <p className="text-xs text-error">{error}</p>}
          <div className="flex gap-2">
            <button className={primary} disabled={busy}>
              Save
            </button>
            <button type="button" className={btn} onClick={() => (setEdit(null), setError(null))}>
              Cancel
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="paper shrink-0 px-3 py-2" hidden={hidden}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p className="min-w-0 flex-1 basis-40">
          <span className="font-semibold">{a.canonical}</span>
        </p>
        {tierSelect(a.tier ?? "", (tier) => run(() => patch({ tier: tier || null })))}
      </div>
      <p className="text-xs text-muted">{a.aliases.map((x) => x.text).join(" · ") || "no aliases"}</p>
      <form
        className="mt-1 flex gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (!alias || busy) return;
          void run(
            () => call(`/api/admin/prompts/${promptId}/aliases`, { method: "POST", body: JSON.stringify({ answerId: a.id, alias }) }),
            () => setAlias(""),
          );
        }}
      >
        <input value={alias} onChange={(e) => setAlias(e.target.value)} aria-label={`New alias for ${a.canonical}`} placeholder="add alias" className="field min-w-0 flex-1 px-2 py-0.5 text-xs" />
        <button className={primary} disabled={!alias || busy}>
          Add
        </button>
      </form>
      {error && <p className="mt-1 text-xs text-error">{error}</p>}
      {deleting ? (
        <div role="alertdialog" aria-label={`Delete “${a.canonical}”?`} className="mt-2 flex flex-col gap-1.5">
          <p className="text-xs font-semibold">Delete “{a.canonical}”?</p>
          {deleting.warning && <p className="text-xs">{deleting.warning}</p>}
          <div className="flex gap-2">
            <button
              className={danger}
              disabled={busy}
              onClick={() =>
                run(
                  () => call(`${url}${deleting.warning ? "?confirmed=1" : ""}`, { method: "DELETE" }),
                  () => setDeleting(null),
                )
              }
            >
              Yes, delete
            </button>
            <button className={btn} onClick={() => setDeleting(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex gap-2">
          <button className={btn} onClick={() => (setError(null), setEdit({ name: a.canonical, aliases: a.aliases.map((x) => x.text).join(" | "), tier: a.tier ?? "", keepOld: true }))}>
            Edit
          </button>
          <button className={danger} onClick={() => (setError(null), setDeleting({}))}>
            Delete
          </button>
        </div>
      )}
    </li>
  );
}
