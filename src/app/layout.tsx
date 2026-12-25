import { SoundButton } from "@/components/SoundButton";
import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Fredoka, Nunito } from "next/font/google";
import Link from "next/link";
import { connection } from "next/server";
import "./globals.css";
import "./christmas.css";
import { BetaPill } from "@/components/BetaPill";
import { Mascot } from "@/components/theme/Mascot";
import { TierThemeProvider } from "@/components/theme/TierThemeProvider";
import { activeTheme } from "@/lib/activeTheme";
import { christmasOn } from "@/lib/christmasSetting";
import { GAME_NAME } from "@/lib/share";
import { isReportCard } from "@/lib/tierThemes";

const fredoka = Fredoka({ subsets: ["latin"], variable: "--font-fredoka" });
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito" });
/** The Report Card's title, grades and score. */
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage" });

const title = `${GAME_NAME} · campus trivia`;
const description = "A free trivia game for Bruins: campus prompts, and the rarer your right answer, the more it scores.";

// the share image is opengraph-image.tsx, which Next adds to both of these
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://westwood-dive.vercel.app"),
  title,
  description,
  openGraph: { title, description, siteName: GAME_NAME, type: "website", url: "/" },
  twitter: { card: "summary_large_image", title, description },
};

// on Android the keyboard shrinks the page, as it already does the visual viewport on iPhone
export async function generateViewport(): Promise<Viewport> {
  await connection();
  return { width: "device-width", initialScale: 1, themeColor: (await christmasOn()) ? "#14503f" : "#2774ae", interactiveWidget: "resizes-content" };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // every page is rendered per request, so a new preset shows without a redeploy
  const theme = await activeTheme();
  const christmas = await christmasOn();
  return (
    <html lang="en" data-christmas={christmas ? "" : undefined} className={`${fredoka.variable} ${nunito.variable} ${bricolage.variable}`}>
      <body className="min-h-dvh">
        <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col px-4">
          <header className="flex items-center justify-between py-2.5 sm:py-5">
            <Link href="/" className="flex items-center gap-2.5 font-display text-xl font-medium text-heading sm:gap-3">
              {isReportCard(theme) ? (
                // the Report Card's mascot stands in for the monogram
                <span className="brand-mark -rotate-3">
                  <Mascot size={40} />
                </span>
              ) : (
                // original monogram: initials in a simple, slightly tilted circle
                <span className="brand-mark">
                <svg width="40" height="40" viewBox="0 0 40 40" className="-rotate-3" aria-hidden>
                  <circle cx="20" cy="20" r="19" fill="var(--color-cream)" stroke="var(--color-navy)" strokeWidth="2" />
                  <text x="20" y="26" textAnchor="middle" fontSize="16" fontWeight="500" fill="var(--color-navy)" style={{ fontFamily: "var(--font-fredoka)" }}>
                    BD
                  </text>
                </svg>
                </span>
              )}
              {GAME_NAME}
              <BetaPill />
            </Link>
            <span className="flex items-center gap-2">
              <SoundButton />
              <Link href="/how-to-play" className="chunk flex h-11 w-11 items-center justify-center bg-cream text-base" aria-label="How to play">
                ?
              </Link>
            </span>
          </header>
          <main className="flex-1 pb-10 pt-2 sm:pt-5">
            <TierThemeProvider id={theme.id}>{children}</TierThemeProvider>
          </main>
          <footer className="site-foot flex flex-col items-center gap-3 pb-10 pt-6 text-center">
            <p className="foot-note">A fan-made game. Not affiliated with, sponsored or endorsed by UCLA or the Regents of the University of California.</p>
            <p className="flex items-center gap-2">
              {isReportCard(theme) && <Mascot size={28} />}
              <Link href="/contact" className="foot-link foot-contact">
                Contact
              </Link>
            </p>
            {!isReportCard(theme) && <p className="foot-note">Made by Bruins</p>}
            {process.env.CAMPUS_CREDIT && <p className="foot-note">Photo: {process.env.CAMPUS_CREDIT}</p>}
          </footer>
        </div>
      </body>
    </html>
  );
}
