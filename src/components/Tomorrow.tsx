"use client";

import { useEffect, useState } from "react";
import { googleReminderLink, REMINDER } from "@/lib/reminder";
import type { Streak } from "@/store/game";
import { Countdown } from "./Countdown";

/** "a 7-dive streak", "an 8-dive streak": 8, 11, 18 and the eighties start with a vowel sound. */
export const aStreak = (n: number) => `${/^(8|11$|18$)/.test(String(n)) ? "an" : "a"} ${n}-dive streak`;

export const reminderTimes = () => `${REMINDER.hour % 12 || 12}:${String(REMINDER.minute).padStart(2, "0")} ${REMINDER.hour < 12 ? "AM" : "PM"} Pacific, every night for ${REMINDER.nights} nights`;

const pill = "chunk flex min-h-11 items-center justify-center px-4 font-semibold text-navy";

/** The finished page's one "come back" box: the countdown, what the next dive does for the streak, and Remind me. */
export function Tomorrow({ dive, streak, nextAt, reminders }: { dive: number; streak: Streak | null; nextAt?: number | null; reminders: boolean }) {
  const [open, setOpen] = useState(false);
  const [android, setAndroid] = useState(false);
  const [google, setGoogle] = useState<string | null>(null);
  useEffect(() => {
    setAndroid(/Android/i.test(navigator.userAgent));
    setGoogle(googleReminderLink(Date.now(), window.location.origin));
  }, []);
  const current = streak?.current ?? 0;
  const best = streak?.best ?? 0;
  return (
    <section aria-label="Next dive" className="paper rc-panel flex w-full flex-col gap-3 p-4 text-left">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-grade text-xl font-extrabold leading-tight tracking-tight" aria-live="off">
            {nextAt ? <Countdown at={nextAt} /> : "Next dive coming soon"}
          </p>
          {current > 0 && (
            <p className="mt-1 text-sm">
              Play Dive #{dive + 1} to make it <span className="whitespace-nowrap">{aStreak(current + 1)}</span>
            </p>
          )}
          {best > current && <p className="text-sm text-muted">Your best is {best}</p>}
        </div>
        {reminders &&
          (android && google ? (
            <a href={google} target="_blank" rel="noopener" className={`${pill} shrink-0 bg-[#fff8e7]`}>
              Remind me
            </a>
          ) : (
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={`${pill} shrink-0 bg-[#fff8e7]`}>
              Remind me
            </button>
          ))}
      </div>
      {reminders && open && (
        <div className="flex flex-col gap-2 border-t-2 border-navy/15 pt-3">
          <p className="text-sm">Adds a reminder to your calendar: {reminderTimes()}.</p>
          <div className="flex gap-3">
            <a href="/api/reminder" className={`${pill} flex-1 bg-[#fff8e7]`}>
              Apple/Outlook
            </a>
            {google && (
              <a href={google} target="_blank" rel="noopener" className={`${pill} flex-1 bg-[#fff8e7]`}>
                Google
              </a>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
