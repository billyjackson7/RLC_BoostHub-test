// The decal codes as a Supabase Edge Function. docs/DECAL-CODES.md says how it gets there.
// The words of the owner and the bot (`node scripts/decal-codes.js setup` and `bot` print their SHA-256) are secrets here,
// GIFTS_ADMIN and GIFTS_BOT, or rows in gifts.words. GIFTS_FILES, if set: where the packages lie as well. The rest is there by itself.
import { createHandler } from "./handler.mjs";
import { supabaseStore } from "./supabase.mjs";

const secrets = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const key = secrets.default || Object.values(secrets)[0] || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const store = supabaseStore({ url: Deno.env.get("SUPABASE_URL"), key, files: Deno.env.get("GIFTS_FILES") });

Deno.serve(createHandler(store, { admin: Deno.env.get("GIFTS_ADMIN"), bot: Deno.env.get("GIFTS_BOT") }));
