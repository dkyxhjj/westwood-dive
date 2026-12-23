import { REMINDERS_SETTING } from "./reminder";
import { getStore } from "./store";

/** Whether the admin has "Remind me" on. Off unless set: it is only true while dives go up nightly. */
export async function remindersOn(): Promise<boolean> {
  return (await getStore().getSetting(REMINDERS_SETTING)) === "on";
}
