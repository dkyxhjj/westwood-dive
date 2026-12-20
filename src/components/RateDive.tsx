"use client";

import { useEffect, useState } from "react";
import { useTierTheme } from "./theme/TierThemeProvider";
import "./theme/reportCard.css";
import { isReportCard } from "@/lib/tierThemes";

/**
 * "Rate today's dive": one tap saves. Nothing else on the page waits for it. Report Card draws it
 * in cream and folds it to one line once a comment is sent.
 */
export function RateDive({ runId, token }: { runId: string; token: string }) {
  const rc = isReportCard(useTierTheme());
  const [rating, setRating] = useState<number | null>(null);
  const [closed, setClosed] = useState(false);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const url = `/api/run/${runId}/rating`;

  useEffect(() => {
    fetch(url, { headers: { "x-run-token": token } })
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => {
        if (!r) return;
        setClosed(!r.open);
        setRating((now) => now ?? r.rating); // a tap made meanwhile wins
      })
      .catch(() => {});
  }, [url, token]);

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
  if (rc && sent)
    return (
      <p className="text-center font-semibold" role="status">
        Thanks for the feedback!
      </p>
    );
  return (
    <section className={`paper flex flex-col gap-3 p-4 text-center ${rc ? "rc-panel w-full" : "result-card"}`}>
      <h2 className={rc ? "font-grade text-lg font-extrabold" : "font-semibold"}>Rate today&apos;s dive</h2>
      <div className="grid grid-cols-5 gap-1 sm:grid-cols-10" role="group" aria-label="Rating, 1 to 10">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            aria-pressed={rating === n}
            onClick={async () => {
              const before = rating;
              setRating(n);
              if (!(await save({ rating: n }))) setRating(before);
            }}
            className={rc ? "rc-key text-sm tabular-nums" : `h-10 rounded-md border-2 border-navy text-sm font-semibold tabular-nums ${rating === n ? "bg-gold" : "bg-white/70"}`}
          >
            {n}
          </button>
        ))}
      </div>
      {rating !== null && (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setSent(await save({ rating, comment }));
          }}
        >
          <p className="font-semibold" role="status">
            Thanks!
          </p>
          <div className="flex gap-2">
            <input
              aria-label="Anything we should change?"
              placeholder="Anything we should change?"
              maxLength={200}
              value={comment}
              onChange={(e) => {
                setComment(e.target.value);
                setSent(false);
              }}
              className={`min-w-0 flex-1 px-3 py-1.5 text-sm ${rc ? "rc-field" : "field"}`}
            />
            <button className={rc ? "rc-button px-4 py-1.5 text-sm" : "chunk bg-cream px-4 py-1.5 text-sm font-semibold text-fg"} disabled={!comment.trim() || sent}>
              {sent ? "Sent" : "Send"}
            </button>
          </div>
        </form>
      )}
      {error && <p className="text-sm text-error">{error}</p>}
    </section>
  );
}
