/**
 * Referrals: a player's link (/?r=CODE) and the friends it brought in. Nothing here touches
 * scoring, tiers, matching, timers, streaks or prompts, and the game never waits on it: every
 * entry point catches its own failures (a missing table included) and answers as if there were
 * no referral.
 */
import { randomInt } from "node:crypto";
import { GameError, siteUrl } from "./game";
import { colorById, DEFAULT_COLOR, isUnlocked, newestColor } from "./reportColors";
import { getStore } from "./store";

/** A link counts if the invited player finishes a counted dive within this long of opening it. */
export const REFERRAL_TTL = 7 * 24 * 60 * 60 * 1000;
/** Six characters from these: no 0/O or 1/I to mix up. */
export const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CODE_LENGTH = 6;
/** The admin's off switch: "off" hides every referral screen and stops counting. */
export const REFERRALS_SETTING = "referrals";

const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

export function newCode(): string {
  return Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}

/** A code as typed or linked, or null if it can't be one. */
export function cleanCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

export const referralLink = (code: string) => `${siteUrl()}/?r=${code}`;

/** Off only when the admin says so; if the setting can't be read, off too. */
export async function referralsOn(): Promise<boolean> {
  try {
    return (await getStore().getSetting(REFERRALS_SETTING)) !== "off";
  } catch {
    return false;
  }
}

function quietly<T>(what: string, fallback: T) {
  return (e: unknown): T => {
    console.error(`[referrals] ${what} failed`, e);
    return fallback;
  };
}

/**
 * Someone opened /?r=CODE. Saved only for a real code that isn't theirs, from a player with no
 * runs yet. A pending referral from another code wins while it's still within REFERRAL_TTL.
 * Returns whether this player now counts as invited. Never throws.
 */
export async function openReferral(playerId: string, raw: unknown, now = Date.now()): Promise<{ invited: boolean }> {
  const code = cleanCode(raw);
  if (!code || !(await referralsOn())) return { invited: false };
  return (async () => {
    const store = getStore();
    const owner = await store.referralCodeOwner(code);
    if (!owner || owner === playerId) return { invited: false };
    await store.countReferralOpen(code);
    if ((await store.listPlayerRuns(playerId)).length > 0) {
      // a player who had played before opening the link: still invited only by a link opened earlier
      const had = await store.getReferral(playerId);
      return { invited: !!had && had.countedAt === undefined && had.openedAt + REFERRAL_TTL > now };
    }
    const saved = await store.openReferral({ inviteeId: playerId, referrerId: owner, code, openedAt: now }, now - REFERRAL_TTL);
    if (saved) return { invited: true };
    const had = await store.getReferral(playerId);
    return { invited: !!had && had.countedAt === undefined };
  })().catch(quietly("open", { invited: false }));
}

/**
 * After a player finishes a run: gives them a code once they've finished a counted dive, and
 * counts their referral if this is the run it was waiting for. Safe to repeat. Never throws.
 */
export async function settleReferrals(playerId: string, now = Date.now()): Promise<void> {
  if (!(await referralsOn())) return;
  await (async () => {
    const store = getStore();
    const finished = (await store.listPlayerRuns(playerId))
      .filter((r) => r.counted && r.finishedAt !== undefined && r.quitAt === undefined)
      .sort((a, b) => a.finishedAt! - b.finishedAt!);
    if (finished.length === 0) return;
    await ensureCode(playerId, now);
    const pending = await store.getReferral(playerId);
    if (!pending || pending.countedAt !== undefined) return;
    const run = finished.find((r) => r.startedAt >= pending.openedAt && r.finishedAt! <= pending.openedAt + REFERRAL_TTL);
    if (run) await store.creditReferral(playerId, { id: run.id, startedAt: run.startedAt, finishedAt: run.finishedAt! }, REFERRAL_TTL);
  })().catch(quietly("settle", undefined));
}

async function ensureCode(playerId: string, now: number): Promise<string | undefined> {
  const store = getStore();
  const had = await store.referralCodeOf(playerId);
  if (had) return had;
  // 32^6 codes: a clash is rare, and another try picks a new one
  for (let i = 0; i < 5; i++) {
    const code = await store.addReferralCode(playerId, newCode(), now);
    if (code) return code;
  }
  return undefined;
}

export interface MyReferral {
  enabled: boolean;
  /** Only once they've finished a counted dive. */
  code: string | null;
  link: string | null;
  /** Invited players who finished a counted dive. */
  friends: number;
  /** This player came through someone's link and finished a counted dive. */
  invited: boolean;
  /** Their report card colour's id (reportColors.ts); always one they've unlocked. */
  color: string;
  /** A colour that unlocked since they last looked, by name, once: "New color unlocked: Mint". */
  newColor: string | null;
}

const OFF: MyReferral = { enabled: false, code: null, link: null, friends: 0, invited: false, color: DEFAULT_COLOR.id, newColor: null };

/** What the invite card shows. Settles first, so it's up to date. Never throws. */
export async function myReferral(playerId: string | null, now = Date.now()): Promise<MyReferral> {
  if (!(await referralsOn())) return OFF;
  if (!playerId) return { ...OFF, enabled: true };
  return (async () => {
    await settleReferrals(playerId, now);
    const store = getStore();
    const [code, friends, mine] = await Promise.all([store.referralCodeOf(playerId), store.countReferrals(playerId), store.getReferral(playerId)]);
    const colors = await reportColor(playerId, friends).catch(quietly("colour", { color: DEFAULT_COLOR.id, newColor: null }));
    return { enabled: true, code: code ?? null, link: code ? referralLink(code) : null, friends, invited: mine?.countedAt !== undefined && !!mine, ...colors };
  })().catch(quietly("read", OFF));
}

/** The player's colour; the newest one unlocked takes over (and is announced) the first time it's seen. */
async function reportColor(playerId: string, friends: number): Promise<{ color: string; newColor: string | null }> {
  const store = getStore();
  const newest = newestColor(friends);
  const saved = await store.getReportColor(playerId);
  if (newest.friends > 0 && saved?.announced !== newest.id && (await store.announceColor(playerId, newest.id))) {
    return { color: newest.id, newColor: newest.name };
  }
  // read again: a request sent alongside may have just announced (and applied) a newer colour
  const now = newest.friends > 0 && saved?.announced !== newest.id ? await store.getReportColor(playerId) : saved;
  const chosen = colorById(now?.color);
  return { color: chosen && isUnlocked(chosen, friends) ? chosen.id : DEFAULT_COLOR.id, newColor: null };
}

/** The player picks a report card colour. Only an unlocked one, checked here. */
export async function chooseColor(playerId: string | null, id: unknown): Promise<void> {
  if (!(await referralsOn())) throw new GameError("referrals_off", 404);
  const color = typeof id === "string" ? colorById(id) : undefined;
  if (!color) throw new GameError("bad_color");
  const friends = playerId ? await getStore().countReferrals(playerId) : 0;
  if (!playerId || !isUnlocked(color, friends)) throw new GameError("color_locked", 403);
  await getStore().saveReportColor(playerId, color.id);
}

/** The admin's referral card. A missing table shows as zeros rather than breaking the Stats tab. */
export async function referralReport() {
  const empty = { opens: 0, joined: 0, newPlayers: 0, canReturn: 0, returned: 0, top: [] };
  const s = await getStore().referralStats().catch((e) => {
    console.error("referral stats failed", e);
    return empty;
  });
  const pct = (a: number, b: number) => (b === 0 ? null : Math.round((a / b) * 100));
  return {
    enabled: await referralsOn(),
    opens: s.opens,
    joined: s.joined,
    /** Of players whose first finished counted dive came after referrals began. */
    fromReferrals: pct(s.joined, s.newPlayers),
    newPlayers: s.newPlayers,
    /** Of joined players whose next dive is out. */
    cameBack: pct(s.returned, s.canReturn),
    canReturn: s.canReturn,
    top: s.top,
  };
}
