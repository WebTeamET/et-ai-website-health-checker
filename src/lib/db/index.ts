// Picks the storage: Supabase when SUPABASE_URL and SUPABASE_SECRET_KEY are set, otherwise files.
import { filesDb } from "./files";
import { supabaseDb } from "./supabase";
import type { Db } from "./types";

function pick(): Db {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url && !key) return filesDb;
  // Falling back to files here would quietly save leads in the wrong place.
  if (!url || !key) throw new Error("Set both SUPABASE_URL and SUPABASE_SECRET_KEY, or neither.");
  if (key.startsWith("sb_publishable_")) throw new Error("SUPABASE_SECRET_KEY holds the publishable key. Use the secret key (sb_secret_…).");
  return supabaseDb(url, key);
}

let chosen: Db | undefined;
/** Chosen on first use, so a build doesn't need the keys. */
export const db = (): Db => (chosen ??= pick());
