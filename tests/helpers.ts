import { byPosition } from "@/lib/schedule";
import { getStore } from "@/lib/store";
import type { Store } from "@/lib/store/types";
import type { ScheduledDive } from "@/lib/types";

/** Seven approved prompts, the first in the Prompts tab's order. */
export const firstSeven = async () =>
  (await getStore().listPrompts())
    .filter((p) => p.status === "approved")
    .sort(byPosition)
    .slice(0, 7)
    .map((p) => p.id);

let copies = 0;
/**
 * Seven approved prompts no dive has used: copies of `firstSeven` under new ids, since the test
 * content has few. A dive of these closes the one before without reusing its prompts, which would
 * keep them out of its reveal.
 */
export const freshSeven = async () => {
  const store = getStore();
  const n = ++copies;
  return Promise.all(
    (await firstSeven()).map(async (id) => {
      const copy = `${id}-fresh${n}`;
      await store.savePrompt({ ...(await store.getPrompt(id))!, id: copy, text: `${id} (copy ${n})` });
      return copy;
    }),
  );
};

/** Writes the queue as given, straight to the store, the way saveQueue takes it. */
export async function setQueue(dives: ScheduledDive[], store: Store = getStore()) {
  const { version } = await store.getQueue();
  const live = (await store.listDailies()).at(-1)?.puzzleNumber ?? 0;
  if (!(await store.saveQueue(version, live, dives))) throw new Error("queue not saved");
}
