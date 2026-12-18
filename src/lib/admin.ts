// One shared password for Encircle's team: opens the Leads page, and shows how to fix
// each problem in reports. Set ADMIN_PASSWORD (12+ characters).
// Without it the page stays closed. The session cookie is signed with a key made from the
// password, so changing the password signs everyone out.
import { cookies } from "next/headers";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "ac_admin";
const HOURS = 12;
const MIN_LENGTH = 12;

const password = () => process.env.ADMIN_PASSWORD ?? "";
export const adminConfigured = () => password().length >= MIN_LENGTH;

const digest = (s: string) => createHash("sha256").update(s).digest();
const sign = (expires: string) => createHmac("sha256", digest(`leads:${password()}`)).update(expires).digest("hex");

/** Compares hashes, so neither the content nor the length leaks through timing. */
export const passwordMatches = (given: string) => adminConfigured() && timingSafeEqual(digest(given), digest(password()));

export async function isAdmin(): Promise<boolean> {
  const value = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!value || !adminConfigured()) return false;
  const [expires, signature] = value.split(".");
  if (!signature || !(Number(expires) > Date.now())) return false;
  return timingSafeEqual(digest(signature), digest(sign(expires)));
}

/** Route Handlers only. */
export async function startAdminSession() {
  const expires = String(Date.now() + HOURS * 3600_000);
  (await cookies()).set(ADMIN_COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true,
    sameSite: "strict", // other sites can't send requests as the signed-in person
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: HOURS * 3600,
  });
}

export const endAdminSession = async () => (await cookies()).delete(ADMIN_COOKIE);
