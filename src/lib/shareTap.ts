/**
 * The browser's side of counting Share taps (see shares.ts): each kind is sent at most once a
 * dive, `first` only when neither kind was sent before on it. Sent without waiting, and every
 * failure is swallowed, so it can never delay or break sharing.
 */
import type { ShareKind } from "./shares";

export const sharedKey = (dive: number) => `wd_shared_${dive}`;

/** What to send for a tap, given what this browser already sent on the dive; null sends nothing. */
export function shareToSend(kind: ShareKind, sent: Partial<Record<ShareKind, true>>): { first: boolean; next: Partial<Record<ShareKind, true>> } | null {
  if (sent[kind]) return null;
  return { first: !sent.result && !sent.roast, next: { ...sent, [kind]: true } };
}

/** Counts a Share tap on dive `dive`. Without localStorage nothing is sent, as once a dive can't be kept to. */
export function countShareTap(kind: ShareKind, dive: number) {
  try {
    const key = sharedKey(dive);
    const sent = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<Record<ShareKind, true>>;
    const send = shareToSend(kind, sent && typeof sent === "object" ? sent : {});
    if (!send) return;
    localStorage.setItem(key, JSON.stringify(send.next));
    void fetch("/api/stats/share", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, first: send.first }) }).catch(() => {});
  } catch {
    // counting must never get in the way of sharing
  }
}
