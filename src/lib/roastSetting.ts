import { getStore } from "./store";

/** The admin's "Roasts" switch: the bear's line on a counted run's report card, and its picture. */
export const ROASTS_SETTING = "roasts";

/** Whether the admin has Roasts on. Off unless set to "on". */
export async function roastsOn(): Promise<boolean> {
  return (await getStore().getSetting(ROASTS_SETTING)) === "on";
}
