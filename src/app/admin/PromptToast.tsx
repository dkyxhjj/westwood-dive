"use client";

import { useEffect, useState } from "react";
import { useTierTheme } from "@/components/theme/TierThemeProvider";
import { answerLine, tierLine, TOAST_TITLES, truncate, type PromptSave } from "@/lib/promptToast";

const SHOW_MS = 5000;

export interface Toast {
  kind: PromptSave;
  /** Only to open the prompt with; never shown. */
  promptId: string;
  text: string;
  category: string;
  /** One per answer: its tier, if it has one. */
  tiers: (string | undefined)[];
  /** Matching warnings from an import. Their text names answers by id, so only the number is shown. */
  warnings?: number;
}

/** Give each toast its own `key`, so a new one starts its own five seconds. */
export function PromptToast({ toast, onView, onClose }: { toast: Toast; onView: (promptId: string) => void; onClose: () => void }) {
  // held while pointed at or focused, so it can't vanish on the way to "View"
  const [held, setHeld] = useState(false);
  const theme = useTierTheme();
  useEffect(() => {
    if (held) return;
    const timer = setTimeout(onClose, SHOW_MS);
    return () => clearTimeout(timer);
  }, [held, onClose]);
  const tiers = tierLine(toast.tiers, theme);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <div
        role="status"
        className="paper pointer-events-auto flex w-full max-w-sm items-start gap-3 px-4 py-3"
        onMouseEnter={() => setHeld(true)}
        onMouseLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0">
          <circle cx="10" cy="10" r="9" fill="var(--wd-green)" stroke="var(--wd-ink)" strokeWidth="1.5" />
          <path d="M6 10.5l2.7 2.7L14.2 7.5" fill="none" stroke="var(--wd-ink)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{TOAST_TITLES[toast.kind]}</p>
          <p className="break-words text-sm">&ldquo;{truncate(toast.text)}&rdquo;</p>
          <p className="text-xs text-muted">{answerLine(toast.tiers.length, toast.category)}</p>
          {tiers && <p className="text-xs text-muted">{tiers}</p>}
          {!!toast.warnings && (
            <p className="text-xs font-semibold">
              {toast.warnings} matching {toast.warnings === 1 ? "warning" : "warnings"}: see the prompt
            </p>
          )}
          {/* a deleted prompt has nothing left to open */}
          {toast.kind !== "deleted" && (
            <button type="button" className="mt-1 text-sm font-semibold underline" onClick={() => onView(toast.promptId)}>
              View
            </button>
          )}
        </div>
        <button type="button" aria-label="Close" className="-mr-1 shrink-0 px-1 text-sm font-semibold" onClick={onClose}>
          ✕
        </button>
      </div>
    </div>
  );
}
