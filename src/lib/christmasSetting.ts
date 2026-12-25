import { cache } from "react";
import { getStore } from "./store";

/** The admin's "Christmas look" switch: snow, lights and Santa hats over the current theme. */
export const CHRISTMAS_SETTING = "christmas";

/** Whether the admin has it on. Off unless set to "on", and off if the store can't be read. Read once per page load. */
export const christmasOn = cache(async (): Promise<boolean> => {
  try {
    return (await getStore().getSetting(CHRISTMAS_SETTING)) === "on";
  } catch (e) {
    console.error("[christmas] could not read the setting", e);
    return false;
  }
});
