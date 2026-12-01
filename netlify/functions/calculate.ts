// Netlify Function. Reached at /api/calculate through the rewrite in netlify.toml.
import raw from "../../data/crsp.json";
import { rowsFrom, type RawData } from "../../src/server/calc";
import { handleCalculate } from "../../src/server/handler";
import { supabaseStore } from "../../src/server/supabaseStore";

const rows = rowsFrom(raw as unknown as RawData);
const store = supabaseStore(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

export default (request: Request) => handleCalculate(request, rows, store);
