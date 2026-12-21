"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import "./howToPlay.css";
import { BADGES } from "../theme/parts";
import { GradeBadge } from "../theme/GradeBadge";
import { Mascot } from "../theme/Mascot";
import { useTierTheme } from "../theme/TierThemeProvider";
import { OVERALL_FLOORS } from "@/lib/reportCard";
import { TIERS, tierByName } from "@/lib/scoring";
import { styleOf } from "@/lib/tierThemes";
import { ANSWER_MS } from "@/lib/time";
import { resultKey } from "@/store/game";

const SECONDS = ANSWER_MS / 1000;
const DEMO_TIER = tierByName("Uncommon");

/** Slides up the first time it scrolls into view; under reduced motion it is simply there (see the CSS). */
export function Rise({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`htp-rise ${className}`} data-in={shown ? "" : undefined}>
      {children}
    </div>
  );
}

export function StepCard({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <Rise>
      <section className="paper main-card flex items-start gap-3 px-4 py-3.5 text-left">
        <span aria-hidden className="htp-num">
          {n}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="font-display text-base font-semibold text-heading">{title}</h2>
          <p className="text-sm text-fg">{children}</p>
        </div>
      </section>
    </Rise>
  );
}

/** Tenths of a second in one loop of the demo. */
const LOOP = 60;
const TYPED = "Bplate";
const TYPE_FROM = 4; // starts typing at 0.4s, one letter every 0.2s
const ASK_AT = 18;
const PICK_AT = 30;
const STAMP_AT = 38;

/** A pretend prompt: types a nickname, gets asked what it meant, picks it and scores. Loops; still under reduced motion. */
export function Demo() {
  const theme = useTierTheme();
  const { Chip } = BADGES[theme.badge];
  // the last frame until the effect knows motion is fine (also what the server renders)
  const [t, setT] = useState(LOOP - 1);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setT(0);
    const id = window.setInterval(() => setT((x) => (x + 1) % LOOP), 100);
    return () => window.clearInterval(id);
  }, []);
  const typed = t >= PICK_AT ? "Bruin Plate" : TYPED.slice(0, Math.max(0, Math.floor((t - TYPE_FROM) / 2) + 1));
  const used = Math.min(t, STAMP_AT) / 10;
  const left = SECONDS - used;
  return (
    <div className="paper main-card flex flex-col gap-2.5 px-4 py-3.5 text-left" aria-label="Example: typing Bplate, picking Bruin Plate and scoring a C for 30 points" role="img">
      <div aria-hidden className="flex items-center justify-between gap-3">
        <p className="label text-muted">Example</p>
        <p className="font-display text-sm font-medium tabular-nums text-fg">{Math.ceil(left)}s</p>
      </div>
      <div aria-hidden className="h-2.5 overflow-hidden rounded-full border-2 border-navy bg-navy/10">
        <div className="htp-timer h-full bg-gold" style={{ width: `${(left / SECONDS) * 100}%` }} />
      </div>
      <p aria-hidden className="font-display text-base font-semibold text-heading">
        Name a UCLA dining hall
      </p>
      <div aria-hidden className="relative flex h-10 items-center rounded-xl border-2 border-navy bg-white px-3 text-fg">
        <span>{typed}</span>
        {t < STAMP_AT && <span className="htp-caret" />}
        {t >= STAMP_AT && (
          <span className="htp-stamp absolute -top-3 right-2 flex items-center gap-1.5">
            <Chip tier={DEMO_TIER.name} size="lg" />
            <span className="font-display text-lg font-semibold text-heading">+{DEMO_TIER.points}</span>
          </span>
        )}
      </div>
      <div aria-hidden className="flex h-8 items-center">
        {t >= ASK_AT && t < PICK_AT && (
          <span className="htp-pop flex items-center gap-2 text-sm">
            <span className="font-semibold text-fg">Did you mean Bruin Plate?</span>
            <span className="chunk bg-gold px-3 py-0.5 text-xs text-navy">Yes</span>
          </span>
        )}
      </div>
    </div>
  );
}

const NICKNAMES = ["BPlate", "YRL", "Pauley", "CS"];

export function Nicknames() {
  return (
    <Rise>
      <section className="paper main-card flex flex-col gap-2 px-4 py-3.5 text-left">
        <h2 className="font-display text-base font-semibold text-heading">Nicknames and small typos work</h2>
        <p className="text-sm text-fg">We&apos;ll ask what you meant. Pick it, then press Enter.</p>
        <ul className="flex flex-wrap gap-2" aria-label="Examples">
          {NICKNAMES.map((n) => (
            <li key={n} className="rounded-full border-2 border-navy bg-white px-3 py-0.5 font-display text-sm font-medium text-navy">
              {n}
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted">Made-up words don&apos;t count.</p>
      </section>
    </Rise>
  );
}

const an = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");

/** Every tier with its name and points, the points drawn as bars in the tier's colour. */
export function TierTable() {
  const theme = useTierTheme();
  const { Chip } = BADGES[theme.badge];
  const max = TIERS[0].points;
  const name = (label: string, tier: string) => (label === tier ? tier : `${label} ${tier}`);
  const rows = [
    ...TIERS.map((t) => ({ key: t.name, badge: <Chip tier={t.name} size="sm" />, name: name(styleOf(theme, t.name).label, t.name), points: t.points, color: styleOf(theme, t.name).color })),
    {
      key: "miss",
      badge:
        theme.badge === "grade" ? (
          <GradeBadge style={theme.missed} size={26} />
        ) : (
          <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium text-cream" style={{ background: theme.missed.color }}>
            {theme.missed.label}
          </span>
        ),
      name: name(theme.missed.label, "Miss"),
      points: 0,
      color: theme.missed.color,
    },
  ];
  const top = styleOf(theme, OVERALL_FLOORS[0].tier).label;
  return (
    <Rise>
      <section className="paper main-card flex flex-col gap-3 px-4 py-3.5 text-left">
        <h2 className="font-display text-base font-semibold text-heading">Points by tier</h2>
        <ul className="grid grid-cols-[max-content_1fr_auto] items-center gap-x-3 gap-y-2 text-sm">
          {rows.map((r) => (
            <li key={r.key} className="col-span-3 grid grid-cols-subgrid items-center">
              <span className="flex items-center gap-2 whitespace-nowrap">
                {r.badge}
                <span className="font-medium text-fg">{r.name}</span>
              </span>
              <span className="block h-3.5 rounded-sm bg-navy/10">
                {r.points > 0 && <span className="block h-full rounded-sm border border-navy" style={{ width: `${(r.points / max) * 100}%`, background: r.color }} />}
              </span>
              <span className="font-display text-base font-medium tabular-nums text-heading">{r.points}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-fg">
          Score {OVERALL_FLOORS[0].from}+ out of {TIERS[0].points * 7} for {an(top)} {top} night.
        </p>
      </section>
    </Rise>
  );
}

export function Story() {
  return (
    <Rise>
      <section className="paper main-card relative mt-4 flex flex-col gap-2 px-4 pb-4 pt-6 text-left">
        <span className="absolute -left-2 -top-5 -rotate-6">
          <Mascot size={40} />
        </span>
        <h2 className="font-display text-base font-semibold text-heading">How Bruin Dive started</h2>
        <p className="text-sm text-fg">
          I was taking a break from job applications and went looking for a UCLA version of Krillion. There wasn&apos;t one. So naturally, instead of going back to the applications, I made one.
        </p>
        <p className="text-sm text-fg">Hope it gives you a 3-minute break too. Go Bruins.</p>
        <p className="htp-sign font-display text-lg font-medium text-heading">— Richard</p>
      </section>
    </Rise>
  );
}

/** Start today's dive, or a practice run once it's done; the home page starts it (`/?start=1`). */
export function StartButton() {
  const [state, setState] = useState<"start" | "practice" | "none">("start");
  useEffect(() => {
    let cancelled = false;
    fetch("/api/daily/today")
      .then((r) => (r.ok ? (r.json() as Promise<{ date: string | null; published: boolean; version: number }>) : null))
      .then((t) => {
        if (cancelled || !t) return;
        if (!t.published || !t.date) return setState("none");
        const saved = localStorage.getItem(resultKey(t.date));
        const done = !!saved && ((JSON.parse(saved) as { version?: number }).version ?? 1) === t.version;
        setState(done ? "practice" : "start");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <Link href={state === "none" ? "/" : "/?start=1"} className="chunk bg-gold px-6 py-3.5 text-center text-lg font-medium text-navy">
      {state === "practice" ? "Practice run" : state === "none" ? "Back home" : "Start today's dive"}
    </Link>
  );
}
