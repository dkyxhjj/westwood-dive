import { byPosition } from "@/lib/schedule";
import { getStore } from "@/lib/store";

/** Seven approved prompts, the first in the Prompts tab's order. */
export const firstSeven = async () =>
  (await getStore().listPrompts())
    .filter((p) => p.status === "approved")
    .sort(byPosition)
    .slice(0, 7)
    .map((p) => p.id);
