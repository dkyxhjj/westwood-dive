"use client";

import { useRef } from "react";
import { btn } from "./shared";

/** A search box with a clear button and how many of the list it leaves. */
export function SearchBar({ value, onChange, label, shown, total, noun }: { value: string; onChange: (value: string) => void; label: string; shown: number; total: number; noun: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        {/* the browser's own clear cross is hidden: there is a button for it */}
        <input
          ref={input}
          type="search"
          aria-label={label}
          placeholder={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="field min-w-0 flex-1 px-3 py-1.5 text-sm [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <button type="button" aria-label="Clear search" className={btn} onClick={() => (onChange(""), input.current?.focus())}>
            ✕
          </button>
        )}
      </div>
      <p className="text-xs text-muted" aria-live="polite">
        {shown} of {total} {noun}
      </p>
    </div>
  );
}
