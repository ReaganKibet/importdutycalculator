// Netlify Function. Reached at /api/pay through the rewrite in netlify.toml.
import { handlePay } from "../../src/server/pay";
import { mpesaConfig } from "../../src/server/mpesa";
import { supabasePayStore } from "../../src/server/supabaseStore";

const store = supabasePayStore(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const cfg = mpesaConfig(process.env);

export default (request: Request) => handlePay(request, store, cfg);
