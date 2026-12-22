import { Suspense } from "react";
import { connection } from "next/server";
import { adminConfigured, isAdmin } from "@/lib/admin";
import { emailConfigured, leadInbox } from "@/lib/email";
import { leadMonths, listLeads } from "@/lib/store";
import { checkedSites } from "@/lib/visitors";
import { AdminLogin, LeadsList } from "@/components/LeadsAdmin";
import { ToolNav } from "@/components/ToolNav";

// Team only. Not linked from the tool, and kept out of search engines.
export const metadata = { title: "Leads", robots: { index: false, follow: false } };

export default function LeadsPage() {
  return (
    <div className="page-wide">
      <Suspense fallback={<p className="mt-8 text-muted">Loading…</p>}>
        <Leads />
      </Suspense>
    </div>
  );
}

async function Leads() {
  await connection();
  if (!adminConfigured()) {
    return (
      <>
        <ToolNav />
        <div className="mx-auto mt-10 max-w-[1280px] rounded-[28px] border border-[#ebe6da] bg-white p-8">
          <h1 className="text-2xl font-extrabold tracking-[-0.035em]">The Leads page is closed</h1>
          <p className="mt-1 text-muted">Set ADMIN_PASSWORD (at least 12 characters) on the server to open it.</p>
        </div>
      </>
    );
  }
  // Leads are only read after the password check, so they never reach anyone else's browser.
  if (!(await isAdmin()))
    return (
      <>
        <ToolNav />
        <AdminLogin />
      </>
    );
  // "Today" for the team in Rajkot; en-CA gives YYYY-MM-DD.
  const [leads, sites] = await Promise.all([listLeads(), checkedSites()]);
  // Latest activity first, so a client who comes back moves to the top.
  const lastSeen = (l: (typeof leads)[number]) => [l.createdAt, sites.activity[l.id]?.last ?? ""].sort()[1];
  leads.sort((a, b) => lastSeen(b).localeCompare(lastSeen(a)));
  return <LeadsList emailedTo={emailConfigured() ? leadInbox() : undefined} leads={leads} activity={sites.activity} months={leadMonths()} sites={sites.rows} sitesTotal={sites.total} today={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })} />;
}
