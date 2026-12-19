"use client";

import { useEffect, useRef, useState } from "react";
import { btn } from "./shared";
import { clearSlot, moveSlot, pick, searchBank, type BankPrompt, type Slots } from "@/lib/diveDraft";

/** The next dive's slots: choose, swap, clear, and reorder by dragging or with the arrows. */
export function DraftDive({ slots, bank, onChange }: { slots: Slots; bank: BankPrompt[]; onChange: (slots: Slots) => void }) {
  const [choosing, setChoosing] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const text = (id: string) => bank.find((p) => p.id === id)?.text ?? id;

  return (
    <>
      <ol className="flex flex-col gap-2">
        {slots.map((id, i) => (
          <li
            key={i}
            draggable={!!id}
            onDragStart={(e) => {
              e.dataTransfer.setData("text/plain", String(i)); // Firefox needs data to start a drag
              setDragging(i);
            }}
            onDragOver={(e) => dragging !== null && e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (dragging !== null) onChange(moveSlot(slots, dragging, i));
              setDragging(null);
            }}
            onDragEnd={() => setDragging(null)}
            className={`flex items-start gap-1.5 ${id ? "cursor-grab" : ""} ${dragging === i ? "opacity-50" : ""}`}
          >
            <span className="w-4 shrink-0 pt-1 text-right text-xs text-muted">{i + 1}</span>
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
              {id ? (
                <>
                  <p className="text-sm">{text(id)}</p>
                  <div className="flex gap-1.5">
                    <button className={btn} aria-label={`Swap prompt ${i + 1}`} onClick={() => setChoosing(i)}>
                      Swap
                    </button>
                    <button className={btn} aria-label={`Clear prompt ${i + 1}`} onClick={() => onChange(clearSlot(slots, i))}>
                      Clear
                    </button>
                  </div>
                </>
              ) : (
                <button className={btn} aria-label={`Choose prompt ${i + 1}`} onClick={() => setChoosing(i)}>
                  Choose prompt
                </button>
              )}
            </div>
            <button className={btn} aria-label={`Move prompt ${i + 1} up`} disabled={i === 0} onClick={() => onChange(moveSlot(slots, i, i - 1))}>
              ↑
            </button>
            <button className={btn} aria-label={`Move prompt ${i + 1} down`} disabled={i === slots.length - 1} onClick={() => onChange(moveSlot(slots, i, i + 1))}>
              ↓
            </button>
          </li>
        ))}
      </ol>
      {choosing !== null && (
        <Picker
          slot={choosing}
          bank={bank}
          taken={slots}
          onClose={() => setChoosing(null)}
          onPick={(id) => {
            onChange(pick(slots, choosing, id));
            setChoosing(null);
          }}
        />
      )}
    </>
  );
}

function Picker({ slot, bank, taken, onPick, onClose }: { slot: number; bank: BankPrompt[]; taken: Slots; onPick: (id: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const categories = [...new Set(bank.map((p) => p.category))].sort();
  const found = searchBank(bank, query, category);

  return (
    <dialog ref={dialog} onClose={onClose} aria-label={`Choose prompt ${slot + 1}`} className="paper m-auto w-[min(26rem,calc(100vw-2rem))] p-4 text-navy backdrop:bg-black/50">
      <div className="flex max-h-[75dvh] flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold">Prompt {slot + 1}</p>
          <button className={btn} onClick={onClose}>
            Close
          </button>
        </div>
        <input type="search" aria-label="Search prompts" placeholder="Search" value={query} autoFocus onChange={(e) => setQuery(e.target.value)} className="field px-3 py-1.5 text-sm" />
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="field px-2 py-1 text-sm">
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto p-1">
          {found.length === 0 && <li className="text-sm text-muted">No approved prompt matches.</li>}
          {found.map((p) => {
            const used = taken.includes(p.id);
            return (
              <li key={p.id} className="shrink-0">
                <button className={`paper block w-full px-3 py-2 text-left ${used ? "opacity-40" : ""}`} disabled={used} onClick={() => onPick(p.id)}>
                  <span className="block text-sm font-semibold">{p.text}</span>
                  <span className="block text-xs text-muted">
                    {p.category} · {p.answers} {p.answers === 1 ? "answer" : "answers"} · {p.lastDive === null ? "Never used" : `Used in Dive #${p.lastDive}`}
                  </span>
                  <span className="flex flex-wrap gap-1 text-xs">
                    {p.completeSet && <span className="rounded-full bg-tint/10 px-2">Complete set</span>}
                    {p.recent && <span className="rounded-full bg-tint/10 px-2">Recent</span>}
                    {used && <span className="rounded-full bg-tint/10 px-2">In this dive</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </dialog>
  );
}
