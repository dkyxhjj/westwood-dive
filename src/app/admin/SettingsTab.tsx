"use client";

import { ReferralsToggle } from "./ReferralsToggle";
import { RemindersToggle } from "./RemindersToggle";
import { TierThemeToggle } from "./TierThemeToggle";

/** The site-wide switches. Each saves on its own and goes back to where it was if saving fails. */
export function SettingsTab({ onMsg }: { onMsg: (m: string) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <TierThemeToggle onMsg={onMsg} />
      <ReferralsToggle onMsg={onMsg} />
      <RemindersToggle onMsg={onMsg} />
    </div>
  );
}
