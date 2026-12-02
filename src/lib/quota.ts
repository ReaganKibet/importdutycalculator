// Free-tier rules shared by the server and the UI.

/** Checks a visitor gets on a phone or computer before they need an account. */
export const GUEST_FREE_CHECKS = 1;
/** Free calculations a day with an account. Counted per account and per device, so extra accounts on one phone add nothing. */
export const FREE_DAILY_LIMIT = 2;

/** The calendar day in Nairobi (UTC+3, no daylight saving), as YYYY-MM-DD. Free calculations reset at midnight there. */
export function nairobiDay(now: Date = new Date()): string {
  return new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
}

/** When the current Nairobi day ends, as a Date. */
export function nextReset(now: Date = new Date()): Date {
  const d = nairobiDay(now);
  return new Date(Date.parse(d + "T00:00:00Z") + 24 * 3600_000 - 3 * 3600_000);
}

export interface Usage {
  /** Free calculations used today: the higher of this account's count and this device's count. */
  used: number;
  limit: number;
  /** null when the plan is unlimited. */
  remaining: number | null;
  plan: string;
  planExpiresAt: string | null;
}

/** What a visitor without an account may do on this device. */
export interface GuestState {
  /** The free check without an account has been used on this device. */
  used: boolean;
  /** Someone has signed in on this device before, so they should sign in rather than use a guest check. */
  hasAccount: boolean;
}

/** Why a signed-in free user was stopped. DEVICE: another account on this phone or computer used today's free checks. */
export type LimitReason = "ACCOUNT" | "DEVICE";
