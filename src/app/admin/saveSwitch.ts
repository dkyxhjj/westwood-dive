/**
 * Moves a settings switch at once, saves it, and puts it back where it was with the error if
 * saving fails. Returns whether it saved.
 */
export async function saveSwitch<T>(before: T, next: T, set: (v: T) => void, save: () => Promise<unknown>, onMsg: (m: string) => void): Promise<boolean> {
  set(next);
  try {
    await save();
    return true;
  } catch (e) {
    set(before);
    onMsg((e as Error).message);
    return false;
  }
}
