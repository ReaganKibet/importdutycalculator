// Netlify Function. Reached at /api/admin through the rewrite in netlify.toml.
import { handleAdmin, adminList } from "../../src/server/admin";
import { supabaseAdminStore } from "../../src/server/supabaseStore";

const store = supabaseAdminStore(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

export default (request: Request) => handleAdmin(request, store, adminList(process.env.ADMIN_EMAILS));
