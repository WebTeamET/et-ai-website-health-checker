import { Suspense } from "react";
import { connection } from "next/server";
import { adminConfigured, isAdmin } from "@/lib/admin";
import { emailConfigured, leadInbox } from "@/lib/email";
import { leadMonths, listLeads } from "@/lib/store";
import { checkedSites } from "@/lib/visitors";
import { AdminLogin, AdminScreen, LeadsList } from "@/components/LeadsAdmin";
import { ToolNav } from "@/components/ToolNav";

// Team only. Not linked from the tool, and kept out of search engines.
export const metadata = { title: "Leads", robots: { index: false, follow: false } };

export default function LeadsPage() {
  return (
    <Suspense fallback={<p className="page-wide text-muted">Loading…</p>}>
      <Leads />
    </Suspense>
  );
}

async function Leads() {
  await connection();
  if (!adminConfigured()) {
    return (
      <AdminScreen>
        <h1 className="text-2xl font-extrabold tracking-[-0.035em]">The Leads page is closed</h1>
        <p className="mt-2 text-muted">Set ADMIN_PASSWORD (at least 12 characters) on the server to open it.</p>
      </AdminScreen>
    );
  }
  // Leads are only read after the password check, so they never reach anyone else's browser.
  if (!(await isAdmin()))
    return (
      <AdminScreen>
        <AdminLogin />
      </AdminScreen>
    );
  // "Today" for the team in Rajkot; en-CA gives YYYY-MM-DD.
  const [leads, sites] = await Promise.all([listLeads(), checkedSites()]);
  // Latest activity first, so a client who comes back moves to the top.
  const lastSeen = (l: (typeof leads)[number]) => [l.createdAt, sites.activity[l.id]?.last ?? ""].sort()[1];
  leads.sort((a, b) => lastSeen(b).localeCompare(lastSeen(a)));
  return (
    <div className="page-wide">
      <ToolNav />
      <LeadsList emailedTo={emailConfigured() ? leadInbox() : undefined} leads={leads} activity={sites.activity} months={leadMonths()} sites={sites.rows} sitesTotal={sites.total} today={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })} />
    </div>
  );
}
