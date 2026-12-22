// Daily Vercel Cron job (vercel.json): weekly/monthly re-scans, report emails
// and deleting expired data. Vercel sends CRON_SECRET with each call.
import { runScansInBackground } from "@/lib/run-scans";

export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "Not allowed." }, { status: 401 });
  runScansInBackground();
  return Response.json({ ok: true });
}
