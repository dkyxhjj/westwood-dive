/**
 * Rate limits for the player routes. Many students share one public IP (campus and dorm Wi-Fi),
 * so each player is limited by their own cookie id, and the IP only gets a much higher cap as a
 * backstop for someone resetting cookies. 100 players on one IP can start and play at once.
 */
import { GameError } from "./errors";
import { clientIp } from "./http";
import { getStore } from "./store";

export const LIMIT_WINDOW_MS = 60_000;

/** Requests a minute: `player` per player cookie, `ip` per IP. */
export const LIMITS = {
  /** Starting a run: a player needs one, maybe a few practice runs. */
  start: { player: 10, ip: 300 },
  /** Answers: a fast typist sends a few a prompt; 100 players at 30 a minute is the IP cap. */
  answer: { player: 30, ip: 3_000 },
  /** The invite card, opening an invite link, and picking a card colour. */
  refMe: { player: 30, ip: 3_000 },
  refOpen: { player: 20, ip: 600 },
  refColor: { player: 30, ip: 600 },
  /** A Share tap: the browser sends each kind once a dive, so a few a minute is plenty. */
  share: { player: 10, ip: 600 },
} as const;

export type LimitBucket = keyof typeof LIMITS;

/** Refuses with `rate_limited` once the player, or their IP, is over the bucket's limit. No cookie yet: only the IP counts. */
export async function limitPlayer(bucket: LimitBucket, playerId: string | null, ip?: string) {
  const store = getStore();
  const { player, ip: perIp } = LIMITS[bucket];
  // the player's own limit first, so one player over it doesn't use up the IP's share
  if (playerId && !(await store.rateLimit(`${bucket}:p:${playerId}`, player, LIMIT_WINDOW_MS))) throw new GameError("rate_limited", 429);
  if (!(await store.rateLimit(`${bucket}:ip:${ip ?? (await clientIp())}`, perIp, LIMIT_WINDOW_MS))) throw new GameError("rate_limited", 429);
}
