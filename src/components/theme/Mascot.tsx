"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import "./reportCard.css";
import type { MascotMood } from "@/lib/reportCard";

/** The one picture there is for now; a mood's own file is used once it's added. */
export const MASCOT_FALLBACK = "/mascot/mascot.png";
export const mascotSrc = (mood?: MascotMood) => (mood ? `/mascot/${mood}.png` : MASCOT_FALLBACK);

/**
 * The mascot in a round frame: /mascot/<mood>.png, else /mascot/mascot.png, else an empty dashed
 * spot. Give it a `key` of the mood so a new mood starts again from its own file.
 */
export function Mascot({ mood, size }: { mood?: MascotMood; size: number }) {
  const [src, setSrc] = useState<string | null>(mascotSrc(mood));
  const [loaded, setLoaded] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const failed = useCallback(() => {
    setLoaded(false);
    setSrc((now) => (now && now !== MASCOT_FALLBACK ? MASCOT_FALLBACK : null));
  }, []);
  useEffect(() => {
    // it may have loaded, or failed, before React was listening
    const el = img.current;
    if (!el?.complete) return;
    if (el.naturalWidth > 0) setLoaded(true);
    else failed();
  }, [src, failed]);
  return (
    <span className="rc-mascot" data-loaded={loaded ? "" : undefined} data-src={src ?? undefined} style={{ width: size, height: size }}>
      {src && (
        <Image
          ref={img}
          src={src}
          alt=""
          width={size}
          height={size}
          sizes={`${size}px`}
          loading="eager"
          onLoad={() => setLoaded(true)}
          onError={failed}
          // kept in the layout (not display:none) so it still loads; shown once it has
          style={{ opacity: loaded ? 1 : 0 }}
        />
      )}
    </span>
  );
}
