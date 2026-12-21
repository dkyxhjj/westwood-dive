"use client";

import { useEffect, useState } from "react";
import { nextDiveIn } from "@/lib/time";

/** "Next dive in 3h 12m", kept current to the minute. */
export function Countdown({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // often enough that the minute shown is never more than a few seconds stale
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);
  return <>{nextDiveIn(at, now)}</>;
}
