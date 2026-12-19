"use client";

import { useState } from "react";

export function ShareButton({ text }: { text: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setMsg("Copied, paste it in the group chat");
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(text);
        setMsg("Copied, paste it in the group chat");
      } catch {
        setMsg("Couldn't copy. Select the text above instead.");
      }
    }
  }
  return (
    <div className="flex flex-col items-center gap-2">
      <button onClick={share} className="chunk w-full bg-gold px-6 py-3.5 text-lg font-medium text-navy">
        Share result
      </button>
      {msg && <p className="text-sm text-muted">{msg}</p>}
    </div>
  );
}
