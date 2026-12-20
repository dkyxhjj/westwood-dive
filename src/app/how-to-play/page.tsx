import Link from "next/link";
import { TIERS } from "@/lib/scoring";
import { TierChip } from "@/components/TierChip";
import { ANSWER_MS } from "@/lib/time";
import { GAME_NAME } from "@/lib/share";

export const metadata = { title: `How to play · ${GAME_NAME}` };

export default function HowToPlay() {
  return (
    <article className="flex flex-col gap-6">
      <h1 className="text-3xl font-medium text-heading">How to play</h1>
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-fg">
        <li>Everyone gets the same 7 prompts on each dive.</li>
        <li>You have {ANSWER_MS / 1000} seconds on each prompt to type an answer and press Enter. The timer starts as the prompt appears.</li>
        <li>After each prompt, press Next when you&apos;re ready. Time on the result screen doesn&apos;t count.</li>
        <li>Wrong or unknown answers shake, and you can keep trying until time runs out. Your first accepted answer locks in.</li>
        <li>You can&apos;t use the same answer twice in one dive. Running out of time scores 0.</li>
        <li>Finish the dive to keep your streak. Answer all 7 and you get a Full dive badge (no extra points).</li>
        <li>Each answer has a rarity tier, set by hand. The rarer the tier, the more points it&apos;s worth.</li>
      </ol>
      <p className="text-fg">Nicknames count: BPlate, YRL, Pauley, CS and friends. For a nickname, or a small typo on a longer name, you&apos;ll be asked what you meant. Pick a suggestion to fill it in, then press Enter. Made-up words aren&apos;t accepted.</p>
      <table className="paper w-full border-separate border-spacing-0 overflow-hidden text-sm [&_td]:border-t [&_td]:border-tint/15">
        <thead className="label text-left text-muted">
          <tr>
            <th className="px-4 py-2.5">Tier</th>
            <th className="px-4 py-2.5 text-right">Points</th>
          </tr>
        </thead>
        <tbody>
          {TIERS.map((t) => (
            <tr key={t.name}>
              <td className="px-4 py-2.5">
                <TierChip tier={t.name} />
              </td>
              <td className="px-4 py-2.5 text-right font-medium">{t.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm text-muted">How many other players gave an answer doesn&apos;t change its points. One run per dive counts; replays are practice. A dive stays up until the next one is published, and its answers are revealed then.</p>
      <Link href="/contact" className="text-center text-sm text-link underline underline-offset-4">
        Contact
      </Link>
      <Link href="/" className="chunk bg-gold px-6 py-3.5 text-center text-lg font-medium text-navy">
        Back to the dive
      </Link>
    </article>
  );
}
