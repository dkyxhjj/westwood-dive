"use client";

import { ChristmasToggle } from "./ChristmasToggle";
import { ReferralsToggle } from "./ReferralsToggle";
import { RemindersToggle } from "./RemindersToggle";
import { RoastsToggle } from "./RoastsToggle";
import { TierThemeToggle } from "./TierThemeToggle";
import { DiveCard } from "./Water";

/** The site-wide switches. Each saves on its own and goes back to where it was if saving fails. */
export function SettingsTab({ onMsg }: { onMsg: (m: string) => void }) {
  return (
    <DiveCard label="Settings" big="Settings" line="Each switch changes the game for every player at once" sand={<p>If a change can&apos;t be saved, its switch goes back.</p>}>
      <TierThemeToggle onMsg={onMsg} />
      <ChristmasToggle onMsg={onMsg} />
      <ReferralsToggle onMsg={onMsg} />
      <RemindersToggle onMsg={onMsg} />
      <RoastsToggle onMsg={onMsg} />
    </DiveCard>
  );
}
