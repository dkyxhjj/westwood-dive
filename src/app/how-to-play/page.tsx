import { Demo, Nicknames, Rise, StartButton, StepCard, Story, TierTable } from "@/components/howToPlay/HowToPlay";
import { GAME_NAME } from "@/lib/share";
import { ANSWER_MS } from "@/lib/time";

export const metadata = { title: `How to play · ${GAME_NAME}` };

export default function HowToPlay() {
  return (
    <article className="flex flex-col gap-4">
      {/* without scripts nothing slides in, so nothing waits hidden */}
      <noscript>
        <style>{".htp-rise{opacity:1!important;translate:none!important}"}</style>
      </noscript>
      <h1 className="text-3xl font-medium text-heading">How to play</h1>
      <StepCard n={1} title="7 prompts, same for everyone">
        Everyone plays the same dive until the next one drops.
      </StepCard>
      <StepCard n={2} title={`${ANSWER_MS / 1000} seconds each`}>
        The clock starts with the prompt. Type, press Enter, and keep guessing until one sticks or time runs out (0 points). The result screen isn&apos;t timed.
      </StepCard>
      <Rise>
        <Demo />
      </Rise>
      <StepCard n={3} title="Rarer = more points">
        Each answer&apos;s tier is set by hand, so deep cuts beat the obvious ones. No repeats in one dive.
      </StepCard>
      <StepCard n={4} title="Finish to keep your streak">
        Answer all 7 for a Full dive badge (no extra points).
      </StepCard>
      <Nicknames />
      <TierTable />
      <p className="text-sm text-muted">
        Points never depend on how many players gave an answer. One run per dive counts; replays are practice. A dive&apos;s answers are revealed when the next one is out.
      </p>
      <Story />
      <StartButton />
    </article>
  );
}
