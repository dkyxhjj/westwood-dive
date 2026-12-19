/** Server only: the browser can't read env vars, so admin gets the number from the API. */
function minimum(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : 17;
}

/** How many answers a prompt needs before it can be approved. Set with MIN_ANSWERS. */
export const MIN_ANSWERS_TO_APPROVE = minimum(process.env.MIN_ANSWERS);

/** The minimum for a complete set, never stricter than the normal one. */
export const MIN_COMPLETE_SET_ANSWERS = Math.min(5, MIN_ANSWERS_TO_APPROVE);

export const minAnswersFor = (prompt: { completeSet?: boolean }) => (prompt.completeSet ? MIN_COMPLETE_SET_ANSWERS : MIN_ANSWERS_TO_APPROVE);
