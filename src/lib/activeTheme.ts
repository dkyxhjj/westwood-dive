import { connection } from "next/server";
import { getStore } from "./store";
import { DEFAULT_THEME, themeById, type TierTheme } from "./tierThemes";

export const THEME_SETTING = "tierTheme";

/** The saved preset. The pages still load, in the default one, if the store can't be read. */
export async function savedTheme(): Promise<TierTheme> {
  try {
    return themeById(await getStore().getSetting(THEME_SETTING));
  } catch (e) {
    console.error("[theme] could not read the setting", e);
    return DEFAULT_THEME;
  }
}

/** For pages: read on every request, so a change needs no redeploy. */
export async function activeTheme(): Promise<TierTheme> {
  await connection();
  return savedTheme();
}
