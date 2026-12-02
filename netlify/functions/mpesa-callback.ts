// Netlify Function. Safaricom posts M-Pesa results here: /api/mpesa-callback?key=MPESA_CALLBACK_SECRET.
import { handleMpesaCallback } from "../../src/server/pay";
import { supabasePayStore } from "../../src/server/supabaseStore";

const store = supabasePayStore(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

export default (request: Request) => handleMpesaCallback(request, store, process.env.MPESA_CALLBACK_SECRET);
