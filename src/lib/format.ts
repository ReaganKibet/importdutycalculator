export const kes = (n: number) => "KES " + Math.round(n).toLocaleString("en-KE");
export const num = (n: number) => Math.round(n).toLocaleString("en-KE");
export const pct = (r: number) => Math.round(r * 1000) / 10 + "%";
export const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
