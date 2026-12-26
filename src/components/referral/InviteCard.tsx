"use client";

import { useState } from "react";
import { useTierTheme } from "../theme/TierThemeProvider";
import { isReportCard } from "@/lib/tierThemes";
import { GAME_NAME } from "@/lib/share";
import { isUnlocked, REPORT_COLORS, tallyGroups } from "@/lib/reportColors";
import type { MyReferral } from "@/lib/referrals";
import "./referral.css";

const friendsLine = (n: number) => (n === 0 ? "No friends joined yet" : `${n} ${n === 1 ? "friend" : "friends"} joined`);

/** Tally marks for up to 10; past that the number says it alone. */
export function Tally({ n }: { n: number }) {
  const groups = tallyGroups(n);
  if (!groups || groups.length === 0) return null;
  return (
    <span aria-hidden className="tally">
      {groups.map((g, i) => (
        <span key={i} className="tally-group" data-five={g === 5 ? "" : undefined}>
          {Array.from({ length: Math.min(g, 4) }, (_, k) => (
            <span key={k} className="tally-line" />
          ))}
        </span>
      ))}
    </span>
  );
}

/** "Invite a Bruin": the player's link to copy or share, friends so far, and (Report Card) the card colours they unlock. */
export function InviteCard({ me, onColor }: { me: MyReferral; onColor: (id: string) => void }) {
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
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id="invite-title" className={rc ? "font-grade text-xl font-extrabold tracking-tight text-navy" : "text-xl font-medium text-heading"}>
          Invite a Bruin
        </h2>
        <p className="flex items-center gap-2 text-sm font-semibold tabular-nums text-muted">
          <Tally n={me.friends} />
          {friendsLine(me.friends)}
        </p>
      </div>
      {rc && me.newColor && (
        <p role="status" className="text-sm font-semibold">
          New color unlocked: {me.newColor}
        </p>
      )}
      {rc && (
        <div role="group" aria-label="Report card color" className="flex justify-between">
          {REPORT_COLORS.map((c) => {
            const open = isUnlocked(c, me.friends);
            return (
              <button
                key={c.id}
                type="button"
                className="swatch"
                disabled={!open}
                aria-pressed={me.color === c.id}
                aria-label={open ? `${c.name} report card` : `${c.name}: unlocks at ${c.friends} ${c.friends === 1 ? "friend" : "friends"}`}
                onClick={() => me.color !== c.id && onColor(c.id)}
              >
                <span className="swatch-dot" style={{ background: c.color }} />
                <span className="swatch-count">{open ? "" : c.friends}</span>
              </button>
            );
          })}
        </div>
      )}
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

/** The Report Card finished page's invite: one line and one button. "Card colors" opens the colours friends unlock. */
export function InviteRow({ me, onColor }: { me: MyReferral; onColor: (id: string) => void }) {
  const [colors, setColors] = useState(!!me.newColor);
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

  return (
    <section aria-labelledby="invite-title" className="paper rc-panel flex w-full flex-col gap-2 p-4 text-left">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="invite-title" className="font-grade text-xl font-extrabold leading-tight tracking-tight text-navy">
            Invite a Bruin
          </h2>
          <p className="text-sm text-muted">
            {me.friends > 0 && <>{me.friends} joined · </>}
            <button type="button" onClick={() => setColors(!colors)} aria-expanded={colors} className="py-1 underline underline-offset-2">
              Card colors
            </button>
          </p>
        </div>
        <button type="button" onClick={share} aria-live="polite" className="chunk flex min-h-11 shrink-0 items-center justify-center bg-[#fff8e7] px-5 font-semibold text-navy">
          {copied === "copied" ? "Copied" : "Invite"}
        </button>
      </div>
      {me.newColor && (
        <p role="status" className="text-sm font-semibold">
          New color unlocked: {me.newColor}
        </p>
      )}
      {colors && (
        <div role="group" aria-label="Report card color" className="flex justify-between">
          {REPORT_COLORS.map((c) => {
            const open = isUnlocked(c, me.friends);
            return (
              <button
                key={c.id}
                type="button"
                className="swatch"
                disabled={!open}
                aria-pressed={me.color === c.id}
                aria-label={open ? `${c.name} report card` : `${c.name}: unlocks at ${c.friends} ${c.friends === 1 ? "friend" : "friends"}`}
                onClick={() => me.color !== c.id && onColor(c.id)}
              >
                <span className="swatch-dot" style={{ background: c.color }} />
                <span className="swatch-count">{open ? "" : c.friends}</span>
              </button>
            );
          })}
        </div>
      )}
      {copied === "failed" && <p className="select-all break-all text-sm">{link}</p>}
    </section>
  );
}

/** The report card's background for the player's colour; nothing (cream as before) when off or loading. */
export function cardColor(me: MyReferral | null, rc: boolean): React.CSSProperties | undefined {
  const c = rc && me ? REPORT_COLORS.find((x) => x.id === me.color) : undefined;
  return c && c.friends > 0 ? { backgroundColor: c.color } : undefined;
}

/** "Friends invited: 3" on the report card, once a friend has joined. */
export function FriendsInvited({ me }: { me: MyReferral | null }) {
  if (!me || me.friends === 0) return null;
  return <p className="w-full text-left text-sm">Friends invited: {me.friends}</p>;
}
