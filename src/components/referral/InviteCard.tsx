"use client";

import { useState } from "react";
import { useTierTheme } from "../theme/TierThemeProvider";
import { isReportCard } from "@/lib/tierThemes";
import { GAME_NAME } from "@/lib/share";
import type { MyReferral } from "@/lib/referrals";

const friendsLine = (n: number) => (n === 0 ? "No friends joined yet" : `${n} ${n === 1 ? "friend" : "friends"} joined`);

/** "Invite a Bruin": the player's link to copy or share, and how many friends it brought. */
export function InviteCard({ me }: { me: MyReferral }) {
  const rc = isReportCard(useTierTheme());
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  if (!me.link) return null;
  const link = me.link;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  }
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: GAME_NAME, text: `Play ${GAME_NAME} with me: how rare is your UCLA knowledge?`, url: link });
        return;
      }
    } catch (e) {
      // closing the share sheet is a cancel, not a failure
      if ((e as Error).name === "AbortError") return;
    }
    await copy();
  }

  const button = "chunk flex min-h-12 flex-1 items-center justify-center px-4 font-semibold text-navy";
  return (
    <section aria-labelledby="invite-title" className={`paper flex w-full flex-col gap-3 p-4 text-left ${rc ? "rc-panel" : ""}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="invite-title" className={rc ? "font-grade text-xl font-extrabold tracking-tight text-navy" : "text-xl font-medium text-heading"}>
          Invite a Bruin
        </h2>
        <p className="text-sm font-semibold text-muted tabular-nums">{friendsLine(me.friends)}</p>
      </div>
      <div className="flex gap-3">
        <button type="button" onClick={copy} className={`${button} bg-[#fff8e7]`} aria-live="polite">
          {copied === "copied" ? "Copied" : "Copy link"}
        </button>
        <button type="button" onClick={share} className={`${button} bg-gold`}>
          Share
        </button>
      </div>
      {copied === "failed" && <p className="select-all break-all text-sm">{link}</p>}
    </section>
  );
}
