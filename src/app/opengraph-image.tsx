import { ImageResponse } from "next/og";
import { BETA } from "@/lib/beta";
import { activeTheme } from "@/lib/activeTheme";
import { TIERS } from "@/lib/scoring";
import { tiltOf } from "@/lib/reportCard";
import { CREAM as PAPER, GOLD, NAVY, styleOf, type TierStyle, type TierTheme } from "@/lib/tierThemes";
import { SPARKLE, wobblePath } from "@/components/theme/GradeBadge";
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
  if (theme.badge === "grade") return reportCardImage(theme);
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
        <div style={{ display: "flex", fontSize: 50, marginTop: 20, color: CREAM }}>{SUBTITLE}</div>
        <div style={{ display: "flex", gap: 20, marginTop: 64 }}>
          {[...TIERS].reverse().map((t) => {
            const { label, color } = theme.tiers[t.name];
            return (
              <div key={t.name} style={{ display: "flex", background: color, color: INK, border: `5px solid ${INK}`, borderRadius: 999, padding: "10px 28px", fontSize: 32, WebkitTextStroke: `1px ${INK}` }}>
                {label}
              </div>
            );
          })}
        </div>
      </div>
    ),
    size,
  );
}

const SUBTITLE = "How rare is your UCLA knowledge?";

/**
 * Bricolage Grotesque, the Report Card's display face, for just the letters drawn. Null if Google
 * Fonts can't be reached; the image then uses the built-in font.
 */
async function bricolage(text: string, weight: 400 | 800): Promise<ArrayBuffer | null> {
  try {
    const css = await fetch(`https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@${weight}&text=${encodeURIComponent(text)}`).then((r) => r.text());
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    return url ? await fetch(url).then((r) => r.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** The results screen's badge: the same wobbly outline, flat fill and small navy shadow. */
function Badge({ style, seed, tilt }: { style: TierStyle; seed: number; tilt: number }) {
  const d = wobblePath(seed);
  return (
    <div style={{ display: "flex", position: "relative", width: 120, height: 120, alignItems: "center", justifyContent: "center", transform: `rotate(${tilt}deg)` }}>
      <svg width="120" height="120" viewBox="0 0 50 50" style={{ position: "absolute", top: 0, left: 0 }}>
        <path d={d} transform="translate(2.5 2.5)" fill={NAVY} />
        <path d={d} fill={style.color} stroke={NAVY} strokeWidth="3.5" strokeLinejoin="round" />
        {style.sparkle && <path d={SPARKLE} fill="#ffd100" stroke={NAVY} strokeWidth="1.8" strokeLinejoin="round" />}
      </svg>
      <div style={{ display: "flex", marginTop: -8, marginLeft: -6, fontSize: style.label.length > 1 ? 50 : 62, fontWeight: 800, color: style.letter ?? NAVY }}>{style.label}</div>
    </div>
  );
}

/** Cream paper, navy type set left, and the grades from F to A+, as on the results screen. */
async function reportCardImage(theme: TierTheme) {
  const grades = [null, ...[...TIERS].reverse().map((t) => t.name)].map((t) => styleOf(theme, t));
  // a font given here is used for all the text, so the subtitle needs its letters too
  const [bold, regular] = await Promise.all([bricolage(`${GAME_NAME}BETA${grades.map((g) => g.label).join("")}`, 800), bricolage(SUBTITLE, 400)]);
  const font = bold && regular;
  // satori fails on a style set to undefined, so the face is only spread in when it loaded
  const face = font ? { fontFamily: "Bricolage" } : {};
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 96px", background: PAPER, color: NAVY, border: `16px solid ${NAVY}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
          <div style={{ display: "flex", fontSize: 136, fontWeight: 800, letterSpacing: -4, lineHeight: 1, ...face }}>{GAME_NAME}</div>
          {BETA && <div style={{ display: "flex", background: GOLD, border: `5px solid ${NAVY}`, borderRadius: 999, padding: "2px 24px", fontSize: 32, fontWeight: 800, letterSpacing: 2, ...face }}>BETA</div>}
        </div>
        <div style={{ display: "flex", fontSize: 48, fontWeight: 400, marginTop: 24, ...face }}>{SUBTITLE}</div>
        <div style={{ display: "flex", gap: 24, marginTop: 64, ...face }}>
          {grades.map((g, i) => (
            <Badge key={g.label} style={g} seed={i} tilt={tiltOf(i)} />
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      ...(bold && regular
        ? {
            fonts: [
              { name: "Bricolage", data: bold, weight: 800 as const, style: "normal" as const },
              { name: "Bricolage", data: regular, weight: 400 as const, style: "normal" as const },
            ],
          }
        : {}),
    },
  );
}
