"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { removeAlias } from "./MatchReport";
import { ApiError, btn, call } from "./shared";
import { GradeBadge } from "@/components/theme/GradeBadge";
import { addGuesses, guessKey, splitGuesses, verdict, VERDICT_ORDER, type Verdict } from "@/lib/diveTest";
import { compileMatcher, type CompiledMatcher } from "@/lib/matcher";
import { quickCheck, type Finding } from "@/lib/quickCheck";
import { scoreAnswer } from "@/lib/scoring";
import { CREAM, NAVY, REPORT_CARD } from "@/lib/tierThemes";
import { activeAnswers, type Prompt, type TierName } from "@/lib/types";

/*
 * "Test this dive" on the Schedule tab: type guesses like a player, one prompt at a time, see what
 * each would do in a run, and fix what's wrong on the spot. Everything runs in the browser on the
 * full prompts, loaded once; nothing here is a play, so stats and the review queue never see it.
 */

/** Guesses typed so far, by prompt id: kept while the page is open, whatever happens to the dive. */
const kept = new Map<string, { list: string[]; newest: string | null }>();

/** Findings the admin called fine, kept in this browser: `promptId|kind|input`. */
const FINE_KEY = "wd_dive_test_fine";
const fineId = (promptId: string, f: Finding) => `${promptId}|${f.kind}|${f.input}`;
function loadFine(): Set<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(FINE_KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/** Fix: as a new answer, from D up. */
const NEW_TIERS: TierName[] = ["Common", "Uncommon", "Rare", "Epic", "Legendary"];
const ASKS = { label: "?", color: CREAM, letter: NAVY, emoji: "" };
const MAX_MISSES = 20;

interface Misses {
  misses: { example: string; count: number }[];
}

export function DiveTest({ number, ids, lastDive, onClose }: { number: number; ids: string[]; lastDive: Record<string, number | null>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const [prompts, setPrompts] = useState<Map<string, Prompt> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [, redraw] = useState(0);
  const [fine, setFine] = useState<Set<string>>(() => new Set());
  const [misses, setMisses] = useState<Record<string, Misses | "error">>({});

  async function load() {
    setLoadError(null);
    try {
      const { prompts: all } = await call<{ prompts: Prompt[] }>("/api/admin/prompts");
      setPrompts(new Map(all.filter((p) => ids.includes(p.id)).map((p) => [p.id, p])));
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    setFine(loadFine());
    void load();
    // loaded once on opening; a fix reloads its own prompt
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // one matcher a prompt, compiled again only when that prompt changed
  const compiled = useRef(new Map<string, { p: Prompt; m: CompiledMatcher }>());
  const idKey = ids.join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const dive = useMemo(() => (prompts ? ids.map((id) => prompts.get(id)).filter((p): p is Prompt => !!p) : []), [prompts, idKey]);
  const matchers = useMemo(() => {
    const out = new Map<string, CompiledMatcher>();
    for (const p of dive) {
      const hit = compiled.current.get(p.id);
      const m = hit && hit.p === p ? hit.m : compileMatcher(p);
      compiled.current.set(p.id, { p, m });
      out.set(p.id, m);
    }
    return out;
  }, [dive]);
  const findings = useMemo(() => new Map(dive.map((p) => [p.id, quickCheck(p, dive, matchers)])), [dive, matchers]);

  const prompt = dive[Math.min(at, dive.length - 1)];
  const promptLastDive = prompt ? lastDive[prompt.id] : null;
  useEffect(() => {
    if (!prompt || promptLastDive == null || misses[prompt.id]) return;
    const id = prompt.id;
    call<Misses>(`/api/admin/prompts/${id}/misses`).then(
      (r) => setMisses((all) => ({ ...all, [id]: r })),
      () => setMisses((all) => ({ ...all, [id]: "error" })),
    );
  }, [prompt, promptLastDive, misses]);

  const guessesOf = (id: string) => kept.get(id) ?? { list: [], newest: null };
  const open = (p: Prompt) => (findings.get(p.id) ?? []).filter((f) => !fine.has(fineId(p.id, f)));
  const nothing = (p: Prompt) => guessesOf(p.id).list.filter((g) => verdict(p, matchers.get(p.id)!, g).kind === "miss").length;
  const flags = (p: Prompt) => open(p).length + nothing(p);

  function go(i: number) {
    setAt(((i % dive.length) + dive.length) % dive.length);
    box.current?.focus();
  }
  function tryGuesses(text: string) {
    const list = splitGuesses(text);
    if (!list.length || !prompt) return;
    const g = guessesOf(prompt.id);
    kept.set(prompt.id, { list: addGuesses(g.list, list), newest: list.length === 1 ? list[0] : null });
    redraw((n) => n + 1);
  }
  function callFine(p: Prompt, f: Finding) {
    const next = new Set(fine).add(fineId(p.id, f));
    setFine(next);
    try {
      localStorage.setItem(FINE_KEY, JSON.stringify([...next]));
    } catch {}
  }
  /** After a change is saved: that prompt again from the server, its matcher, every guess and the list check. */
  async function reload(id: string) {
    const { prompts: all } = await call<{ prompts: Prompt[] }>("/api/admin/prompts");
    const fresh = all.find((p) => p.id === id);
    setPrompts((was) => {
      const next = new Map(was);
      if (fresh) next.set(id, fresh);
      return next;
    });
  }

  if (!prompts || !prompt) {
    return (
      <dialog ref={dialog} onClose={onClose} aria-label={`Test Dive #${number}`} className="dv-test">
        <div className="dv-test-page">
          <TestHead number={number} onClose={() => dialog.current?.close()} />
          {loadError ? (
            <div className="paper st-card" role="alert">
              <p className="text-sm text-error">{loadError}</p>
              <button className={`${btn} self-start`} onClick={load}>
                Try again
              </button>
            </div>
          ) : prompts ? (
            <p className="st-quiet">None of these prompts could be found.</p>
          ) : (
            <p className="st-quiet">Loading the prompts…</p>
          )}
        </div>
      </dialog>
    );
  }

  const m = matchers.get(prompt.id)!;
  const { list, newest } = guessesOf(prompt.id);
  const rows = list.filter((g) => g !== newest).map((g) => ({ g, v: verdict(prompt, m, g) }));
  rows.sort((a, b) => VERDICT_ORDER[a.v.kind] - VERDICT_ORDER[b.v.kind]);
  const easy = activeAnswers(prompt).filter((a) => scoreAnswer(prompt, a.id).tier === "Common");
  const left = open(prompt);
  const before = misses[prompt.id];
  const typedBefore = before && before !== "error" ? before.misses.filter((x) => verdict(prompt, m, x.example).kind === "miss").slice(0, MAX_MISSES) : [];
  const tried = dive.filter((p) => guessesOf(p.id).list.length > 0).length;
  const flagged = dive.filter((p) => flags(p) > 0).length;
  // after a save the row that had focus may be gone: back to the box, ready for the next guess
  const fix = { prompt, reload: () => reload(prompt.id).then(() => box.current?.focus()) };

  return (
    <dialog ref={dialog} onClose={onClose} aria-label={`Test Dive #${number}`} className="dv-test">
      <div className="dv-test-page">
        <TestHead number={number} onClose={() => dialog.current?.close()} />

        <nav aria-label="Prompts" className="dv-test-tabs" style={{ gridTemplateColumns: `repeat(${dive.length}, minmax(0, 1fr))` }}>
          {dive.map((p, i) => {
            const n = flags(p);
            const done = guessesOf(p.id).list.length > 0;
            return (
              <button
                key={p.id}
                type="button"
                aria-current={i === at}
                aria-label={`Prompt ${i + 1}${done ? ", tried" : ""}${n ? `, ${n} to look at` : ""}`}
                className={`chunk ${i === at ? "bg-gold" : done ? "dv-test-done" : "bg-cream"}`}
                onClick={() => go(i)}
              >
                {i + 1}
                {n > 0 && (
                  <span aria-hidden className="dv-test-count">
                    {n}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <section className="paper st-card" aria-label={`Prompt ${at + 1}`}>
          <p className="dv-test-q">{prompt.text}</p>
          <form
            className="dv-test-form"
            onSubmit={(e) => {
              e.preventDefault();
              const input = box.current!;
              if (input.value.trim()) tryGuesses(input.value);
              else go(at + 1);
              input.value = "";
            }}
          >
            <input
              ref={box}
              autoFocus
              aria-label="Guess"
              placeholder="Type what a player would"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={2000}
              className="field"
              onPaste={(e) => {
                const text = e.clipboardData.getData("text");
                if (!/[\r\n,]/.test(text)) return;
                e.preventDefault();
                tryGuesses(text);
              }}
            />
            <button className="chunk bg-gold text-navy">Try</button>
          </form>
          <p className="st-caption">Enter tries it. Paste a list to try many. Enter on an empty box goes to the next prompt.</p>

          {newest && (
            <ul aria-live="polite" className="dv-test-last">
              <GuessRow key={`${prompt.id}:${guessKey(newest)}`} guess={newest} v={verdict(prompt, m, newest)} {...fix} />
            </ul>
          )}
          {rows.length > 0 && (
            <ul className="dv-test-rows" aria-label="Guesses">
              {rows.map(({ g, v }) => (
                <GuessRow key={`${prompt.id}:${guessKey(g)}`} guess={g} v={v} {...fix} />
              ))}
            </ul>
          )}

          <div className="dv-test-easy">
            <GradeBadge style={REPORT_CARD.tiers.Common} size={26} name="Grade D" />
            <p>Most obvious: {easy.length ? easy.map((a) => a.canonical).join(", ") : "none yet"}</p>
          </div>
        </section>

        <section className="paper st-card" aria-label="Check these">
          {left.length ? (
            <>
              <h3 className="st-h">Check {left.length === 1 ? "this" : `these ${left.length}`}</h3>
              <ul className="dv-test-rows">
                {left.map((f) => (
                  <FindingRow key={fineId(prompt.id, f)} f={f} prompt={prompt} onFine={() => callFine(prompt, f)} reload={fix.reload} />
                ))}
              </ul>
            </>
          ) : (
            <p className="font-semibold text-success">✓ The list itself looks fine</p>
          )}
        </section>

        {(typedBefore.length > 0 || before === "error") && (
          <section className="paper st-card" aria-label="What players typed before">
            <h3 className="st-h">What players typed before</h3>
            {before === "error" ? (
              <p className="text-sm text-error">Couldn&apos;t load what players typed.</p>
            ) : (
              <ul className="dv-test-rows">
                {typedBefore.map((x) => (
                  <GuessRow key={`${prompt.id}:typed:${guessKey(x.example)}`} guess={x.example} v={verdict(prompt, m, x.example)} players={x.count} {...fix} />
                ))}
              </ul>
            )}
          </section>
        )}

        <button type="button" className="chunk bg-gold px-5 py-2.5 font-semibold text-navy" onClick={() => go(at + 1)}>
          {at < dive.length - 1 ? "Next prompt" : "Back to prompt 1"}
        </button>
        <p className="st-quiet text-cream">
          {tried} of {dive.length} tried, {flagged ? `${flagged} with something to look at` : "nothing to look at"}.
        </p>
      </div>
    </dialog>
  );
}

function TestHead({ number, onClose }: { number: number; onClose: () => void }) {
  return (
    <div className="dv-test-head">
      <h2 className="st-h text-cream">Test Dive #{number}</h2>
      <button type="button" className={btn} onClick={onClose}>
        Close
      </button>
    </div>
  );
}

function Badge({ v }: { v: Verdict }) {
  if (v.kind === "counts") return <GradeBadge style={REPORT_CARD.tiers[v.tier]} size={30} />;
  if (v.kind === "asks") return <GradeBadge style={ASKS} size={30} name="Asks" />;
  return <GradeBadge style={REPORT_CARD.missed} size={30} />;
}

function said(v: Verdict): React.ReactNode {
  if (v.kind === "counts")
    return v.own ? (
      <> counts, {v.points} ft</>
    ) : (
      <>
        {" "}
        counts as <strong>{v.answer}</strong>, {v.points} ft
      </>
    );
  if (v.kind === "asks") return <> asks &ldquo;Did you mean {v.options.map((o) => o.answer).join(", ")}?&rdquo;</>;
  return v.tooShort ? <> is too short to count</> : <> doesn&apos;t count</>;
}

/** One guess and what it does; anything that doesn't count at once has Fix. */
function GuessRow({ guess, v, players, prompt, reload }: { guess: string; v: Verdict; players?: number; prompt: Prompt; reload: () => Promise<void> }) {
  const [fixing, setFixing] = useState(false);
  return (
    <li className="dv-test-row">
      <Badge v={v} />
      <p className="dv-test-said">
        <strong>{guess}</strong>
        {said(v)}
        {players !== undefined && <span className="st-caption"> · {players === 1 ? "1 player" : `${players} players`}</span>}
      </p>
      {v.kind !== "counts" && !fixing && !(v.kind === "miss" && v.tooShort) && (
        <button type="button" className={btn} aria-label={`Fix ${guess}`} onClick={() => setFixing(true)}>
          Fix
        </button>
      )}
      {fixing && v.kind !== "counts" && <Fix guess={guess} prompt={prompt} reload={reload} onCancel={() => setFixing(false)} />}
    </li>
  );
}

/** The guess as an alias of an answer, or as a new answer with a grade: the usual routes and their errors. */
function Fix({ guess, prompt, reload, onCancel }: { guess: string; prompt: Prompt; reload: () => Promise<void>; onCancel: () => void }) {
  const [as, setAs] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A save the server wants confirmed first, with its question. */
  const [ask, setAsk] = useState<{ question: string; again: () => Promise<void> } | null>(null);
  const pick = useRef<HTMLSelectElement>(null);
  useEffect(() => pick.current?.focus(), []);
  const answers = [...activeAnswers(prompt)].sort((a, b) => a.canonical.localeCompare(b.canonical));

  async function save(send: (confirmed: boolean) => Promise<unknown>, confirmed = false) {
    setBusy(true);
    setError(null);
    setAsk(null);
    try {
      await send(confirmed);
      await reload();
      setBusy(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === "wording_seen") setAsk({ question: e.message, again: () => save(send, true) });
      else setError((e as Error).message);
      setBusy(false);
    }
  }
  const asAlias = () => save(() => call(`/api/admin/prompts/${prompt.id}/aliases`, { method: "POST", body: JSON.stringify({ answerId: as, alias: guess }) }));
  const asNew = (tier: TierName) => save((confirmed) => call(`/api/admin/prompts/${prompt.id}/answers`, { method: "POST", body: JSON.stringify({ name: guess, tier, ...(confirmed ? { confirmed } : {}) }) }));

  return (
    <div className="dv-test-fix" role="group" aria-label={`Fix ${guess}`}>
      <div className="dv-pick">
        <select ref={pick} value={as} onChange={(e) => setAs(e.target.value)} aria-label={`${guess} is the same as`} className="field px-2 py-1.5 text-sm">
          <option value="">Same as…</option>
          {answers.map((a) => (
            <option key={a.id} value={a.id}>
              {a.canonical}
            </option>
          ))}
        </select>
        <button type="button" className={btn} disabled={busy || !as} onClick={asAlias}>
          Save
        </button>
      </div>
      <div className="dv-test-tiers">
        <span className="st-caption">or new answer worth</span>
        {NEW_TIERS.map((t) => {
          const style = REPORT_CARD.tiers[t];
          return (
            <button key={t} type="button" className="dv-test-tier" disabled={busy} aria-label={`New answer worth ${style.label}`} onClick={() => asNew(t)}>
              <GradeBadge style={style} size={30} name="" />
            </button>
          );
        })}
        <button type="button" className={btn} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      {ask && (
        <div role="alertdialog" aria-label={ask.question} className="flex flex-col items-start gap-2">
          <p className="text-sm font-semibold">{ask.question}</p>
          <button type="button" className="chunk bg-gold px-3 py-1 text-xs font-medium text-navy" disabled={busy} onClick={ask.again}>
            Yes, save it
          </button>
        </div>
      )}
    </div>
  );
}

/** One thing the list check found, in plain words, with "That's fine". */
function FindingRow({ f, prompt, onFine, reload }: { f: Finding; prompt: Prompt; onFine: () => void; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the shared name can be taken off the answer that never gets it, when it's an alias there
  const aliasOfOther = f.kind === "shared" && activeAnswers(prompt).some((a) => a.id === f.otherId && a.aliases.some((x) => x.text === f.input));
  async function removeIt() {
    if (f.kind !== "shared") return;
    setBusy(true);
    setError(null);
    try {
      await removeAlias(prompt.id, f.otherId, f.input);
      await reload();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <li className="dv-test-row">
      <p className="dv-test-said">{findingText(f)}</p>
      <div className="dv-actions">
        {aliasOfOther && f.kind === "shared" && (
          <button type="button" className={btn} disabled={busy} onClick={removeIt}>
            Remove it from {f.other}
          </button>
        )}
        <button type="button" className={btn} onClick={onFine}>
          That&apos;s fine
        </button>
      </div>
      {error && (
        <p role="alert" className="w-full text-sm text-error">
          {error}
        </p>
      )}
    </li>
  );
}

export function findingText(f: Finding): React.ReactNode {
  switch (f.kind) {
    case "wrong":
      return (
        <>
          &ldquo;{f.input}&rdquo; scores here as <strong>{f.answer}</strong>. It&apos;s one letter off.
        </>
      );
    case "shared":
      return (
        <>
          &ldquo;{f.input}&rdquo; is under two answers. <strong>{f.answer}</strong> gets it, {f.other} never does.
        </>
      );
    case "guess":
      return (
        <>
          Saved guess &ldquo;{f.input}&rdquo; {f.answer ? `counts as ${f.answer}` : "doesn't count"}, but should {f.expected ? `be ${f.expected}` : "not count"}.
        </>
      );
    case "reuse":
      return (
        <>
          <strong>{f.input}</strong> is also on &ldquo;{f.from}&rdquo;. A player can use it only once.
        </>
      );
  }
}
