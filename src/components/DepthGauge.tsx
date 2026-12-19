import { tierByName, TIMEOUT_EMOJI } from "@/lib/scoring";
import type { Feedback } from "@/store/game";

/** Progress through the 7 prompts, one marker per prompt, coloured by tier once answered. */
export function DepthGauge({ count, results, current }: { count: number; results: Feedback[]; current: number }) {
  return (
    <div className="flex items-center gap-1.5" aria-label={`Prompt ${current + 1} of ${count}`}>
      {Array.from({ length: count }, (_, i) => {
        const r = results[i];
        const bg = r ? (r.tier ? tierByName(r.tier).color : "rgb(255 248 231 / 0.6)") : i === current ? "var(--color-cream)" : "rgb(255 248 231 / 0.35)";
        return <span key={i} title={r?.tier ?? (r ? TIMEOUT_EMOJI : "")} className={`h-2 rounded-full ${i === current && !r ? "w-6" : "w-3"}`} style={{ background: bg }} />;
      })}
    </div>
  );
}
