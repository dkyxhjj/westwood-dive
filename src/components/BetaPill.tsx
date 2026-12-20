"use client";

import { usePathname } from "next/navigation";
import { BETA } from "@/lib/beta";

/** Next to the title on every player page; the admin goes without. */
export function BetaPill() {
  if (!BETA || usePathname().startsWith("/admin")) return null;
  return <span className="rounded-full border-2 border-[#0f1f3a] bg-[#f7d046] px-2 font-sans text-[0.6875rem] font-extrabold leading-5 tracking-wide text-[#0f1f3a]">BETA</span>;
}
