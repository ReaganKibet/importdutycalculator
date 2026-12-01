// Free-tier rules shared by the server and the UI.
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
  /** Calculations charged today. */
  used: number;
  limit: number;
  /** null when the plan is unlimited. */
  remaining: number | null;
  plan: string;
  planExpiresAt: string | null;
}
