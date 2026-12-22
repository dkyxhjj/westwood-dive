export class GameError extends Error {
  constructor(
    public code: string,
    public status = 400,
    /** Extra values sent along with the code. */
    public details: Record<string, unknown> = {},
  ) {
    super(code);
  }
}
