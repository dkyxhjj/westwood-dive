"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { BETA } from "@/lib/beta";
import { GAME_NAME } from "@/lib/share";

const KEY = "wd_beta_dismissed";
const noChanges = () => () => {};
const dismissedBefore = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

/** The thin note at the top of the home screen, until it's dismissed. */
export function BetaBanner() {
  // the server can't know, so it sends nothing and the banner appears once the browser has looked
  const before = useSyncExternalStore(noChanges, dismissedBefore, () => true);
  const [now, setNow] = useState(false);
  if (!BETA || before || now) return null;

  function dismiss() {
    setNow(true);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      // storage blocked: it stays away until the page is reloaded
    }
  }

  return (
    <aside className="sheet flex items-center gap-2 py-1 pl-3 pr-1 text-left text-xs">
      <p className="flex-1">
        {GAME_NAME} is in beta. Scores and answers may change. Found a bug?{" "}
        <Link href="/contact" className="font-bold underline underline-offset-2">
          Tell us
        </Link>
        .
      </p>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="h-8 w-8 shrink-0 text-lg leading-none">
        ×
      </button>
    </aside>
  );
}
