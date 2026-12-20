import { ImageResponse } from "next/og";
import { BETA } from "@/lib/beta";
import { activeTheme } from "@/lib/activeTheme";
import { TIERS } from "@/lib/scoring";
import { GAME_NAME } from "@/lib/share";

export const alt = `${GAME_NAME}: how rare is your UCLA knowledge?`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#0f1f3a";
const CREAM = "#dceeff";
const YELLOW = "#f7d046";

/** The card shown when a link to the site is shared. Every page uses this one. */
export default async function ShareImage() {
  const theme = await activeTheme();
  const dots = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><pattern id="d" width="36" height="36" patternUnits="userSpaceOnUse"><circle cx="18" cy="18" r="3.500" fill="#ffffff" fill-opacity="0.140"/></pattern><rect width="1200" height="630" fill="url(#d)"/></svg>`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#17406f", color: "#ffffff" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`data:image/svg+xml,${encodeURIComponent(dots)}`} width={1200} height={630} alt="" style={{ position: "absolute", top: 0, left: 0 }} />
        {BETA && (
          <div style={{ display: "flex", background: YELLOW, color: INK, border: `5px solid ${INK}`, borderRadius: 999, padding: "4px 28px", fontSize: 34, letterSpacing: 4, WebkitTextStroke: `1.500px ${INK}` }}>BETA</div>
        )}
        <div style={{ display: "flex", fontSize: 150, marginTop: 24, lineHeight: 1.1, WebkitTextStroke: "5px #ffffff" }}>{GAME_NAME}</div>
        <div style={{ display: "flex", fontSize: 50, marginTop: 20, color: CREAM }}>How rare is your UCLA knowledge?</div>
        <div style={{ display: "flex", gap: 20, marginTop: 64 }}>
          {[...TIERS].reverse().map((t) => {
            const { label, color, ink, sparkle } = theme.tiers[t.name];
            if (theme.badge !== "grade")
              return (
                <div key={t.name} style={{ display: "flex", background: color, color: INK, border: `5px solid ${INK}`, borderRadius: 999, padding: "10px 28px", fontSize: 32, WebkitTextStroke: `1px ${INK}` }}>
                  {label}
                </div>
              );
            return (
              <div key={t.name} style={{ display: "flex", position: "relative", alignItems: "center", justifyContent: "center", width: 112, height: 112, background: "#ffffff", color: ink, border: `8px solid ${ink}`, borderRadius: 30, transform: "rotate(-7deg)", fontSize: 58, WebkitTextStroke: `2px ${ink}` }}>
                <div style={{ display: "flex", position: "absolute", top: 4, left: 4, right: 4, bottom: 4, borderRadius: 18, background: color, opacity: 0.35 }} />
                <div style={{ display: "flex" }}>{label}</div>
                {sparkle && (
                  <svg width="44" height="44" viewBox="0 0 20 20" style={{ position: "absolute", top: -26, right: -26 }}>
                    <path d="M10 0l2.500 7.500L20 10l-7.500 2.500L10 20l-2.500-7.500L0 10l7.500-2.500Z" fill={YELLOW} stroke={INK} />
                  </svg>
                )}
              </div>
            );
          })}
        </div>
      </div>
    ),
    size,
  );
}
