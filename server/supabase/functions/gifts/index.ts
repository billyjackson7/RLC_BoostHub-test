// The decal codes as a Supabase Edge Function. docs/DECAL-CODES.md says how it gets there.
// Secret to set: GIFTS_ADMIN (what `node scripts/decal-codes.js setup` prints). The rest is there by itself.
import { createHandler } from "./handler.mjs";
import { supabaseStore } from "./supabase.mjs";

const secrets = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const key = secrets.default || Object.values(secrets)[0] || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const store = supabaseStore({ url: Deno.env.get("SUPABASE_URL"), key });

Deno.serve(createHandler(store, { admin: Deno.env.get("GIFTS_ADMIN") }));
