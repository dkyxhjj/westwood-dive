/**
 * Draws the "Share the roast" picture (1080 x 1350 PNG) on a canvas in the browser, from a
 * RoastPictureSpec, which holds no answer. No server, no upload. Throws if anything can't be made;
 * the page then hides the button and keeps the roast.
 */
import { tiltOf } from "@/lib/reportCard";
import { BAR, BAR_EM, BAR_HEIGHT_EM, BUBBLE_LINE_HEIGHT, PICTURE_H, PICTURE_W, wrapBubble, type RoastPictureSpec } from "@/lib/roastPicture";
import { NAVY, styleOf, type TierStyle, type TierTheme } from "@/lib/tierThemes";
import { SPARKLE, wobblePath } from "./GradeBadge";
import { MASCOT_FALLBACK, mascotSrc } from "./Mascot";
import type { MascotMood } from "@/lib/reportCard";

const CREAM = "#fff8e7";
const EDGE = 20; // the navy frame
const LEFT = 85;
const RIGHT = PICTURE_W - 85;
const BUBBLE_TOP = 286;
const BUBBLE_PAD_X = 58;
const BUBBLE_PAD_Y = 50;
const TAIL = { w: 72, h: 52 };
const GRADES_Y = 1108;
const FOOTER_Y = 1270;

/** The page's own Bricolage Grotesque: next/font renames it, so the real name is read from its CSS variable. */
function gradeFamily(): string {
  const real = getComputedStyle(document.documentElement).getPropertyValue("--font-bricolage").trim();
  return real ? `${real}, system-ui, sans-serif` : "system-ui, sans-serif";
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`no ${src}`));
    img.src = src;
  });
}

/** The mood's picture, else the one there is; null if neither loads (the circle is drawn empty). */
async function bear(mood: MascotMood): Promise<HTMLImageElement | null> {
  try {
    return await loadImage(mascotSrc(mood));
  } catch {
    return loadImage(MASCOT_FALLBACK).catch(() => null);
  }
}

/** A grade badge as GradeBadge draws it: the same wobble, fill, navy outline and shadow, and A+'s sparkle. */
function badge(ctx: CanvasRenderingContext2D, style: TierStyle, x: number, y: number, size: number, tilt: number, seed: number, family: string) {
  const outline = new Path2D(wobblePath(seed));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 50, size / 50);
  ctx.save();
  ctx.translate(24, 24);
  ctx.rotate((tilt * Math.PI) / 180);
  ctx.translate(-24, -24);
  ctx.save();
  ctx.translate(2.5, 2.5);
  ctx.fillStyle = NAVY;
  ctx.fill(outline);
  ctx.restore();
  ctx.fillStyle = style.color;
  ctx.fill(outline);
  ctx.lineWidth = 3.5;
  ctx.lineJoin = "round";
  ctx.strokeStyle = NAVY;
  ctx.stroke(outline);
  const long = style.label.length > 1;
  ctx.font = `800 ${long ? 20 : 26}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = style.letter ?? NAVY;
  ctx.fillText(style.label, 24, long ? 31.5 : 33);
  ctx.restore();
  if (style.sparkle) {
    const star = new Path2D(SPARKLE);
    ctx.fillStyle = "#ffd100";
    ctx.fill(star);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = NAVY;
    ctx.stroke(star);
  }
  ctx.restore();
}

/** The bubble's outline: a rounded box with its tail centred under it, pointing down at the bear. */
function bubblePath(x: number, y: number, w: number, h: number, r: number): Path2D {
  const p = new Path2D();
  const mid = x + w / 2;
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y);
  p.arcTo(x + w, y, x + w, y + r, r);
  p.lineTo(x + w, y + h - r);
  p.arcTo(x + w, y + h, x + w - r, y + h, r);
  p.lineTo(mid + TAIL.w / 2, y + h);
  p.lineTo(mid, y + h + TAIL.h);
  p.lineTo(mid - TAIL.w / 2, y + h);
  p.lineTo(x + r, y + h);
  p.arcTo(x, y + h, x, y + h - r, r);
  p.lineTo(x, y + r);
  p.arcTo(x, y, x + r, y, r);
  p.closePath();
  return p;
}

export async function drawRoastPicture({ spec, theme, mood }: { spec: RoastPictureSpec; theme: TierTheme; mood: MascotMood }): Promise<Blob> {
  const family = gradeFamily();
  // the page's fonts first, or the picture comes out in a fallback face
  // (a phone without Arial, as Android, fails the font's fallback face: draw anyway)
  await Promise.allSettled([document.fonts.load(`800 88px ${family}`, "Bruin Dive"), document.fonts.load(`700 50px ${family}`, "Report card")]);
  await document.fonts.ready;
  const image = await bear(mood);

  const canvas = document.createElement("canvas");
  canvas.width = PICTURE_W;
  canvas.height = PICTURE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");

  // navy frame, cream paper
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, PICTURE_W, PICTURE_H);
  ctx.fillStyle = CREAM;
  ctx.fillRect(EDGE, EDGE, PICTURE_W - 2 * EDGE, PICTURE_H - 2 * EDGE);

  // title, score and the overall grade
  ctx.fillStyle = NAVY;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = `800 92px ${family}`;
  ctx.fillText(spec.title, LEFT, 168, 720);
  ctx.font = `700 52px ${family}`;
  ctx.fillText(spec.subtitle, LEFT, 236, 720);
  badge(ctx, styleOf(theme, spec.overall), RIGHT - 160, 70, 165, 4, spec.grades.length + 2, family);

  // the bubble: the line, wrapped and stepped down to fit; the answer is a bar of one width
  const textWidth = RIGHT - LEFT - 2 * BUBBLE_PAD_X;
  const measure = (word: string, size: number) => {
    ctx.font = `800 ${size}px ${family}`;
    return word.split(BAR).reduce((w, part, i) => w + ctx.measureText(part).width + (i > 0 ? BAR_EM * size : 0), 0);
  };
  const { size, lines } = wrapBubble(spec.words, textWidth, measure);
  const lineHeight = size * BUBBLE_LINE_HEIGHT;
  const bubbleH = Math.max(230, lines.length * lineHeight + 2 * BUBBLE_PAD_Y);
  const shape = bubblePath(LEFT, BUBBLE_TOP, RIGHT - LEFT, bubbleH, 44);
  ctx.fillStyle = "#ffffff";
  ctx.fill(shape);
  ctx.lineWidth = 8;
  ctx.lineJoin = "round";
  ctx.strokeStyle = NAVY;
  ctx.stroke(shape);
  ctx.font = `800 ${size}px ${family}`;
  ctx.fillStyle = NAVY;
  const space = ctx.measureText(" ").width;
  const firstBaseline = BUBBLE_TOP + (bubbleH - lines.length * lineHeight) / 2 + size * 0.86;
  lines.forEach((line, row) => {
    let x = LEFT + BUBBLE_PAD_X;
    const baseline = firstBaseline + row * lineHeight;
    for (const word of line) {
      word.split(BAR).forEach((part, i) => {
        if (i > 0) {
          ctx.beginPath();
          ctx.roundRect(x, baseline - size * 0.7, BAR_EM * size, BAR_HEIGHT_EM * size, size * 0.1);
          ctx.fill();
          x += BAR_EM * size;
        }
        ctx.fillText(part, x, baseline);
        x += ctx.measureText(part).width;
      });
      x += space;
    }
  });

  // the grades row: one badge a prompt, as wide as the bubble allows
  const n = Math.max(1, spec.grades.length);
  const gap = 28;
  const badgeSize = Math.min(104, (RIGHT - LEFT - gap * (n - 1)) / n);
  const rowW = n * badgeSize + (n - 1) * gap;
  spec.grades.forEach((tier, i) => badge(ctx, styleOf(theme, tier), PICTURE_W / 2 - rowW / 2 + i * (badgeSize + gap), GRADES_Y - badgeSize / 2, badgeSize, tiltOf(i), i, family));

  // the bear, between the bubble's tail and the grades, clipped to a circle (its file has white corners)
  const top = BUBBLE_TOP + bubbleH + TAIL.h + 22;
  const bottom = GRADES_Y - badgeSize / 2 - 34;
  const r = Math.max(60, Math.min(196, (bottom - top) / 2));
  const cy = (top + bottom) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(PICTURE_W / 2, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = NAVY;
  ctx.fill();
  ctx.clip();
  if (image) {
    const scale = Math.max((2 * r) / image.naturalWidth, (2 * r) / image.naturalHeight);
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    ctx.drawImage(image, PICTURE_W / 2 - w / 2, cy - h / 2, w, h);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(PICTURE_W / 2, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 10;
  ctx.strokeStyle = NAVY;
  ctx.stroke();

  ctx.font = `800 68px ${family}`;
  ctx.textAlign = "center";
  ctx.fillStyle = NAVY;
  ctx.fillText(spec.footer, PICTURE_W / 2, FOOTER_Y);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no picture"))), "image/png"));
}
