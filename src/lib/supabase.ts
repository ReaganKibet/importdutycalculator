// The browser's Supabase client. Accounts switch on when both variables are set at build time;
// without them the site runs open, with no sign-in and no limit.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && anon ? createClient(url, anon) : null;
export const ACCOUNTS_ON = !!supabase;
export const GOOGLE_SIGN_IN = import.meta.env.VITE_GOOGLE_SIGN_IN === "1";
