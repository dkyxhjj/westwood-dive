import type { Prompt } from "@/lib/types";
import prompts from "./prompts.json";

/**
 * The prompts a new, empty store starts with (see content/SOURCES.md). After that, admin changes
 * live in the store, not here.
 */
export const SEED_PROMPTS = prompts as Prompt[];
