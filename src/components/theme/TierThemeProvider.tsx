"use client";

import { createContext, useContext } from "react";
import { DEFAULT_THEME, themeById, type TierTheme } from "@/lib/tierThemes";

const Theme = createContext<TierTheme>(DEFAULT_THEME);

/** Takes the id, not the preset: a server page can't hand functions to the browser. */
export function TierThemeProvider({ id, children }: { id: string; children: React.ReactNode }) {
  return <Theme.Provider value={themeById(id)}>{children}</Theme.Provider>;
}

export const useTierTheme = () => useContext(Theme);
