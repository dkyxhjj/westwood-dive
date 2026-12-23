"use client";

import { useEffect, useState } from "react";

export interface Reveal {
  date: string;
  puzzleNumber: number;
  prompts: { text: string; category: string; players: number; validAnswers: number; top: { answer: string; percent: number }[]; rarest: { answer: string; percent: number }[] }[];
  /** Prompts left out because the live dive uses them again; they show once it's played. */
  held?: number;
}

/** A closed dive's top and rarest answers per prompt. `dive` is its number. */
export function RevealPanel({ dive, title = "Last dive's reveal" }: { dive: number; title?: string }) {
  const [data, setData] = useState<Reveal | null>(null);
  useEffect(() => {
    fetch(`/api/daily/${dive}/reveal`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, [dive]);
  return data && <RevealList data={data} title={title} />;
}

/** The reveal as fetched. */
export function RevealList({ data, title }: { data: Reveal; title: string }) {
  const [open, setOpen] = useState<number | null>(null);
  // every prompt is in the live dive too: nothing to show until it has been played
  const waiting = data.prompts.length === 0 && !!data.held;
  const played = data.prompts.some((p) => p.players > 0);
  return (
    <section className="paper p-5">
      <h2 className="label mb-1 text-muted">
        {title} · #{data.puzzleNumber}
      </h2>
      {waiting && <p className="text-sm text-muted">Back after this dive</p>}
      {!waiting && !played && <p className="text-sm text-muted">Nobody played that dive.</p>}
      {played && (
        <ul className="divide-y divide-tint/20">
          {data.prompts.map((p, i) => (
            <li key={i}>
              <button className="flex w-full items-center justify-between py-2.5 text-left" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
                <span className="pr-3 text-sm font-semibold">{p.text}</span>
                <span className="text-muted">{open === i ? "−" : "+"}</span>
              </button>
              {open === i && (
                <div className="grid grid-cols-2 gap-4 pb-3 text-sm">
                  <div>
                    <p className="mb-1 text-xs uppercase tracking-wider text-muted">Most said</p>
                    {p.top.slice(0, 3).map((a) => (
                      <p key={a.answer}>
                        {a.answer} <span className="text-muted">{a.percent}%</span>
                      </p>
                    ))}
                  </div>
                  <div>
                    <p className="mb-1 text-xs uppercase tracking-wider text-muted">Rarest found</p>
                    {p.rarest.slice(0, 3).map((a) => (
                      <p key={a.answer}>
                        {a.answer} <span className="text-muted">{a.percent}%</span>
                      </p>
                    ))}
                  </div>
                  <p className="col-span-2 text-xs text-muted">
                    {p.players} answers counted · {p.validAnswers} valid answers on the list
                  </p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
