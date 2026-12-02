/** "07xx xxx xxx", "+254 7xx…" or "2547…" to 2547XXXXXXXX. Returns null if it isn't a Kenyan mobile number. */
export function normalisePhone(input: string): string | null {
  const d = input.replace(/[\s\-()]/g, "").replace(/^\+/, "");
  const m = d.match(/^(?:254|0)?([17]\d{8})$/);
  return m ? "254" + m[1] : null;
}
