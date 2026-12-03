// Netlify Function. Reached at /api/track through the rewrite in netlify.toml.
import { handleTrack, type Geo } from "../../src/server/track";
import { supabaseTrackStore } from "../../src/server/supabaseStore";

const store = supabaseTrackStore(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

export default (request: Request, context?: { geo?: Geo }) => handleTrack(request, store, context?.geo);
