// Who is asking? There are no accounts yet, so each browser gets a random secret in
// an httpOnly cookie. Only a SHA-256 hash of it is stored next to scans and site
// data, so a leaked data folder can't be used to impersonate a visitor.
//
// This gives "my scans" and private per-visitor data (analytics imports, Google
// connections) without passwords. Losing the cookie (new browser, cleared cookies)
// means losing access to that private data, never exposing it to someone else.
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";

// "2": cookies from before sign-out cleared them ("ac_owner") are ignored, because they kept
// skipping the email popup. Changing this name makes every browser a new visitor once.
export const OWNER_COOKIE = "ac_owner2";
const ONE_YEAR = 60 * 60 * 24 * 365;

const hash = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** Hashed owner id of the current visitor, or null if they have never started a scan. */
export async function currentOwner(): Promise<string | null> {
  const secret = (await cookies()).get(OWNER_COOKIE)?.value;
  return secret && /^[a-f0-9]{64}$/.test(secret) ? hash(secret) : null;
}

/**
 * Hashed owner id, creating the cookie if needed. Route Handlers only: cookies
 * can't be set while a Server Component renders.
 */
export async function ensureOwner(): Promise<string> {
  const existing = await currentOwner();
  if (existing) return existing;
  const secret = randomBytes(32).toString("hex");
  (await cookies()).set(OWNER_COOKIE, secret, {
    httpOnly: true, // never readable by page scripts
    sameSite: "lax", // the embed lives on the same site (encircletechnologies.com), so Lax still works
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ONE_YEAR,
  });
  return hash(secret);
}

/**
 * Makes this browser a new visitor again, so the email and questions are asked afresh.
 * Route Handlers only. Saved scans and leads are not deleted.
 */
export const forgetOwner = async () => (await cookies()).delete(OWNER_COOKIE);

export const isOwner = (owners: string[] | undefined, owner: string | null) => !!owner && !!owners?.includes(owner);
