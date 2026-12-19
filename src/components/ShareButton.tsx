"use client";

import { useState } from "react";

export function ShareButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(text);
        setState("copied");
      } catch {
        setState("failed");
      }
    }
  }
  return (
    <div className="flex flex-col items-center gap-2">
      <button onClick={share} aria-live="polite" className="chunk w-full bg-gold px-6 py-3.5 text-lg font-medium text-navy">
        {state === "copied" ? "Copied" : "Share result"}
      </button>
      {state === "failed" && (
        <>
          <p className="text-sm text-muted">Couldn&apos;t copy. Select the text below instead.</p>
          <p className="paper w-full select-all whitespace-pre-wrap px-4 py-3 text-sm">{text}</p>
        </>
      )}
    </div>
  );
}
