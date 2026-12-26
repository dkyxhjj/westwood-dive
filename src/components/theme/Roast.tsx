"use client";

import { useEffect, useRef, useState } from "react";
import { mascotMood, overallTier } from "@/lib/reportCard";
import { rememberRoast, roastParts, roastX, type RoastPick } from "@/lib/roast";
import { roastPictureSpec } from "@/lib/roastPicture";
import type { FinishSummary } from "@/store/game";
import { drawRoastPicture } from "./drawRoast";
import { Mascot } from "./Mascot";
import { useTierTheme } from "./TierThemeProvider";

/** The roast saved for this run (or picked now), read after the page shows. Running twice picks once. */
function useRoastPick(played: FinishSummary, on: boolean): RoastPick | null {
  const [pick, setPick] = useState<{ runId: string; pick: RoastPick | null } | null>(null);
  useEffect(() => {
    if (!on) return;
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      // blocked: the pick comes from a hash of the run id instead
    }
    setPick({ runId: played.runId, pick: rememberRoast(played.runId, played.slots, storage) });
  }, [on, played.runId, played.slots]);
  return on && pick?.runId === played.runId ? pick.pick : null;
}

/**
 * The picture, made once the page has shown (idle time), so the tap can call the share sheet at
 * once: iPhones refuse it after a wait. Null while making it; "failed" hides the button.
 */
function usePicture(played: FinishSummary, pick: RoastPick | null): File | "failed" | null {
  const theme = useTierTheme();
  const [file, setFile] = useState<{ key: string; file: File | "failed" } | null>(null);
  const key = pick ? `${played.runId}:${pick.id}` : "";
  useEffect(() => {
    if (!pick) return;
    let gone = false;
    const make = () => {
      const spec = roastPictureSpec({ dive: played.puzzleNumber, total: played.totalScore, max: played.maxScore, tiers: played.slots.map((s) => s.tier), pick });
      drawRoastPicture({ spec, theme, mood: mascotMood(spec.overall) })
        .then((blob) => !gone && setFile({ key, file: new File([blob], `bruin-dive-${played.puzzleNumber}-roast.png`, { type: "image/png" }) }))
        .catch(() => !gone && setFile({ key, file: "failed" }));
    };
    const idle = typeof window.requestIdleCallback === "function";
    const id = idle ? window.requestIdleCallback(make, { timeout: 2000 }) : window.setTimeout(make, 300);
    return () => {
      gone = true;
      if (idle) window.cancelIdleCallback(id);
      else window.clearTimeout(id);
    };
  }, [key, pick, played, theme]);
  return file?.key === key ? file.file : null;
}

/** The picture to press and hold (touch) or download (computer), where files can't be shared. */
function SaveDialog({ file, onClose }: { file: File; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    setTouch(window.matchMedia("(hover: none) and (pointer: coarse)").matches);
    dialog.current?.showModal();
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <dialog ref={dialog} onClose={onClose} className="rc-roast-dialog paper" aria-label="The roast picture">
      {url && (
        // eslint-disable-next-line @next/next/no-img-element -- a picture made on this page, not a file to optimise
        <img src={url} alt="The roast picture: the report card, the bear's line with the answer hidden, and every grade" width={1080} height={1350} />
      )}
      <div className="flex items-center justify-between gap-3">
        {touch ? (
          <p className="text-sm font-semibold">Press and hold to save</p>
        ) : (
          url && (
            <a href={url} download={file.name} className="chunk bg-gold px-4 py-1.5 font-semibold text-navy">
              Download
            </a>
          )
        )}
        <button type="button" onClick={() => dialog.current?.close()} className="chunk bg-cream px-4 py-1.5 font-semibold text-navy">
          Close
        </button>
      </div>
    </dialog>
  );
}

/** The finished page's roast: the line for this run and its picture. `on` is off for practice, Classic and the switch off. */
export function useRoast(played: FinishSummary, on: boolean) {
  const picked = useRoastPick(played, on);
  return { pick: picked, picture: usePicture(played, picked) };
}

/** The bear's roast at the foot of a counted run's report card: ordinary text, `{x}` included (never HTML). */
export function Roast({ played, pick }: { played: FinishSummary; pick: RoastPick | null }) {
  if (!pick) return null;
  const x = roastX(pick, played.slots);
  const mood = mascotMood(overallTier(played.totalScore, played.maxScore));
  return (
    <div className="rc-roast-wrap w-full">
      <div className="rc-roast">
        <Mascot key={mood} mood={mood} size={64} />
        <p className="rc-roast-bubble">
          {roastParts(pick.id).map((part, i) => (part === null ? <span key={i}>{x}</span> : part))}
        </p>
      </div>
    </div>
  );
}

/**
 * The page's one Share button. With a roast it opens into two, "Share roast" (the picture, answer
 * hidden behind a bar) and "Share score" (the text); without one it shares the score at once.
 */
export function ShareRun({ pick, picture, text, copy, onScore, onRoast }: { pick: RoastPick | null; picture: File | "failed" | null; text: string; copy: "idle" | "copied" | "failed"; onScore: () => void; onRoast: () => void }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<File | null>(null);
  const first = useRef<HTMLDivElement>(null);
  const choice = !!pick && picture !== "failed";
  useEffect(() => {
    // the button just pressed is gone: keep the keyboard's place
    if (open) first.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }, [open]);

  async function shareRoast() {
    if (!(picture instanceof File)) return;
    onRoast();
    // no await before this call: iPhones refuse the share sheet after a wait
    if (navigator.canShare?.({ files: [picture] })) {
      try {
        await navigator.share({ files: [picture], text });
        return;
      } catch (e) {
        // closing the share sheet is a cancel, not a failure
        if ((e as Error).name === "AbortError") return;
      }
    }
    setSaving(picture);
  }

  const button = "chunk min-h-14 bg-gold px-3 text-lg font-medium text-navy disabled:opacity-60";
  return (
    <>
      {choice && open ? (
        <div ref={first} className="grid w-full grid-cols-2 gap-3">
          <button type="button" onClick={shareRoast} disabled={!(picture instanceof File)} className={button}>
            Share roast
          </button>
          <button type="button" onClick={onScore} aria-live="polite" className={button}>
            {copy === "copied" ? "Copied" : "Share score"}
          </button>
        </div>
      ) : (
        <button type="button" onClick={choice ? () => setOpen(true) : onScore} aria-live="polite" className={`${button} w-full`}>
          {copy === "copied" ? "Copied" : "Share"}
        </button>
      )}
      {copy === "failed" && <p className="text-sm">Couldn&apos;t copy. Open Full results and copy the text there.</p>}
      {saving && <SaveDialog file={saving} onClose={() => setSaving(null)} />}
    </>
  );
}
