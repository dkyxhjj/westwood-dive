"use client";

import { useEffect, useState } from "react";
import type { MyReferral } from "@/lib/referrals";

let cached: Promise<MyReferral | null> | null = null;

function load(): Promise<MyReferral | null> {
  return fetch("/api/referral/me")
    .then((r) => (r.ok ? (r.json() as Promise<MyReferral>) : null))
    .catch(() => null);
}

/**
 * The player's referral: link, friends, invited. Asked for once the page has shown (an effect runs
 * after paint), shared by everything on the page. Null while loading, or when off or failing:
 * then nothing referral shows and sharing uses the plain address.
 */
export function useReferral(): MyReferral | null {
  const [me, setMe] = useState<MyReferral | null>(null);
  useEffect(() => {
    let live = true;
    cached ??= load().then((r) => {
      // a failure is asked again next time rather than kept
      if (!r) cached = null;
      return r;
    });
    void cached.then((r) => live && setMe(r?.enabled ? r : null));
    return () => {
      live = false;
    };
  }, []);
  return me;
}

/** Ask again (after a run finishes, say). */
export function refreshReferral() {
  cached = null;
}
