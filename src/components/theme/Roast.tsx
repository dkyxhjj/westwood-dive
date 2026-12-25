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
function useRoastPick(played: FinishSummary): RoastPick | null {
  const [pick, setPick] = useState<{ runId: string; pick: RoastPick | null } | null>(null);
  useEffect(() => {
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      // blocked: the pick comes from a hash of the run id instead
    }
    setPick({ runId: played.runId, pick: rememberRoast(played.runId, played.slots, storage) });
  }, [played.runId, played.slots]);
  return pick?.runId === played.runId ? pick.pick : null;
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

/**
 * The bear's roast at the foot of a counted run's report card, and "Share the roast". The line
 * is ordinary text, `{x}` included (never HTML: in the typed group it's what the player typed).
 * The shared picture hides `{x}` behind a bar. `text` is what Share result sends.
 */
export function Roast({ played, text, onShared }: { played: FinishSummary; text: string; onShared: () => void }) {
  const pick = useRoastPick(played);
  const picture = usePicture(played, pick);
  const [saving, setSaving] = useState<File | null>(null);
  if (!pick) return null;
  const x = roastX(pick, played.slots);
  const mood = mascotMood(overallTier(played.totalScore, played.maxScore));

  async function share() {
    if (!(picture instanceof File)) return;
    onShared();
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

  return (
    <div className="rc-roast-wrap w-full">
      <div className="rc-roast">
        <Mascot key={mood} mood={mood} size={64} />
        <p className="rc-roast-bubble">
          {roastParts(pick.id).map((part, i) => (part === null ? <span key={i}>{x}</span> : part))}
        </p>
      </div>
      {picture !== "failed" && (
        <button type="button" onClick={share} disabled={!(picture instanceof File)} className="chunk mt-3 w-full bg-gold px-6 py-2.5 font-semibold text-navy disabled:opacity-60">
          Share the roast
        </button>
      )}
      {saving && <SaveDialog file={saving} onClose={() => setSaving(null)} />}
    </div>
  );
}
