"use client";

import { useCallback, useEffect, useState } from "react";
import type { MyReferral } from "@/lib/referrals";

let cached: Promise<MyReferral | null> | null = null;
/** True while a request is out: asking again then waits for it rather than sending a second one. */
let pending = false;

function load(): Promise<MyReferral | null> {
  return fetch("/api/referral/me")
    .then((r) => (r.ok ? (r.json() as Promise<MyReferral>) : null))
    .catch(() => null);
}

/**
 * The player's referral: link, friends, report card colour. Asked for once the page has shown (an
 * effect runs after paint), shared by everything on the page. `me` is null while loading, or when
 * off or failing: then nothing referral shows, the card stays cream and sharing uses the plain address.
 */
export function useReferral(): { me: MyReferral | null; setColor: (id: string) => void } {
  const [me, setMe] = useState<MyReferral | null>(null);
  useEffect(() => {
    let live = true;
    if (!cached) {
      pending = true;
      cached = load().then((r) => {
        pending = false;
        // a failure is asked again next time rather than kept
        if (!r) cached = null;
        return r;
      });
    }
    void cached.then((r) => live && setMe(r?.enabled ? r : null));
    return () => {
      live = false;
    };
  }, []);
  /** Shows the colour straight away; the server checks it's unlocked, and a refusal puts the old one back. */
  const setColor = useCallback((id: string) => {
    setMe((now) => {
      if (!now) return now;
      const before = now.color;
      fetch("/api/referral/color", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ color: id }) })
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          cached = Promise.resolve({ ...now, color: id, newColor: null });
        })
        .catch(() => setMe((m) => m && { ...m, color: before }));
      return { ...now, color: id };
    });
  }, []);
  return { me, setColor };
}

/** Ask again (after a run finishes, say). */
export function refreshReferral() {
  // one already on its way is fresh enough; two at once could each read the colour before the other saved it
  if (!pending) cached = null;
}
