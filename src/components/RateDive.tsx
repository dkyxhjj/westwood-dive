"use client";

import { useEffect, useRef, useState } from "react";
import { useTierTheme } from "./theme/TierThemeProvider";
import "./rateDive.css";
import { isReportCard } from "@/lib/tierThemes";

/** The whole scale: 1 (meh) to 5 (loved it), as the server takes it. */
export const KEYS = [1, 2, 3, 4, 5];
/** If the player still hasn't rated this long after the first wiggle, it wiggles once more. */
export const WIGGLE_AGAIN_MS = 4000;

/**
 * "How was tonight's dive?": a pale gold card. A tap saves the rating at once and opens an optional
 * comment; Send, with or without one, or a rating from an earlier visit, folds it to one line.
 * It wiggles when it first scrolls into view, and once more 4 seconds later if nothing is tapped yet.
 * Nothing else on the page waits for it.
 */
export function RateDive({ runId, token }: { runId: string; token: string }) {
  const rc = isReportCard(useTierTheme());
  const [rating, setRating] = useState<number | null>(null);
  const [closed, setClosed] = useState(false);
  const [done, setDone] = useState(false);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  /** How many wiggles have started: each one swaps the animation, which restarts it. */
  const [wiggles, setWiggles] = useState(0);
  const tapped = useRef(false);
  const box = useRef<HTMLElement>(null);
  const url = `/api/run/${runId}/rating`;

  useEffect(() => {
    fetch(url, { headers: { "x-run-token": token } })
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => {
        if (!r) return;
        setClosed(!r.open);
        // rated on an earlier visit: just the thank-you line. A tap made meanwhile wins.
        if (r.rating != null && !tapped.current) {
          setRating(r.rating);
          setDone(true);
        }
      })
      .catch(() => {});
  }, [url, token]);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    let again: ReturnType<typeof setTimeout> | undefined;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        seen.disconnect();
        setWiggles(1);
        again = setTimeout(() => !tapped.current && setWiggles(2), WIGGLE_AGAIN_MS);
      },
      { threshold: 0.6 },
    );
    seen.observe(el);
    return () => {
      seen.disconnect();
      clearTimeout(again);
    };
  }, [closed, done]);

  async function save(body: { rating: number; comment?: string }) {
    setError("");
    try {
      const r = await fetch(url, { method: "POST", headers: { "x-run-token": token, "content-type": "application/json" }, body: JSON.stringify(body) });
      if (r.ok) return true;
      const code = (await r.json().catch(() => null))?.error;
      if (code === "rating_closed") setClosed(true);
      else setError(code === "rate_limited" ? "Too many tries. Wait a minute." : "That didn't save. Try again.");
    } catch {
      setError("That didn't save. Try again.");
    }
    return false;
  }

  if (closed) return null;
  if (done)
    return (
      <p className="w-full text-center font-semibold" role="status">
        Thanks! Your rating&apos;s in.
      </p>
    );
  return (
    <section ref={box} className={`rate-card flex w-full flex-col gap-3 p-4 text-center text-navy ${wiggles ? `rate-wiggle-${wiggles}` : ""}`}>
      <div>
        <h2 className={`text-2xl font-extrabold leading-tight ${rc ? "font-grade" : "font-display"}`}>How was tonight&apos;s dive?</h2>
        <p className="mt-1 text-sm font-semibold">Takes 2 seconds. It decides tomorrow&apos;s prompts.</p>
      </div>
      <div>
        <div className="mx-auto grid max-w-80 grid-cols-5 gap-2" role="group" aria-label="Rating, 1 (meh) to 5 (loved it)">
          {KEYS.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={rating === n}
              onClick={async () => {
                tapped.current = true;
                const before = rating;
                setRating(n);
                if (!(await save({ rating: n }))) setRating(before);
              }}
              className={`rate-key tabular-nums ${rc ? "font-grade" : "font-display"}`}
            >
              {n}
            </button>
          ))}
          <span className="text-xs font-semibold" aria-hidden>
            meh
          </span>
          <span className="col-start-5 whitespace-nowrap text-xs font-semibold" aria-hidden>
            loved it
          </span>
        </div>
      </div>
      {rating !== null && (
        <div className="rate-open">
          <form
            className="flex min-h-0 gap-2 overflow-hidden p-1"
            onSubmit={async (e) => {
              e.preventDefault();
              // the rating already counts: a blank box just closes the card
              if (!comment.trim() || (await save({ rating, comment }))) setDone(true);
            }}
          >
            <input
              aria-label="Anything we should change? (optional)"
              placeholder="Anything we should change? (optional)"
              maxLength={200}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="rate-field min-w-0 flex-1 px-3 py-2 text-sm"
            />
            <button className={`rate-send px-4 py-2 text-sm ${rc ? "font-grade" : "font-display"}`}>
              Send
            </button>
          </form>
        </div>
      )}
      {error && <p className="text-sm font-semibold text-error">{error}</p>}
    </section>
  );
}
