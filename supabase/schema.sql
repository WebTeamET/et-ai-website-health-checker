-- Website Health Check tables. Run once: Supabase dashboard → SQL Editor → paste → Run.
-- Safe to run again: it never deletes data.
--
-- `data` holds the full record. The other columns make rows easy to read and search in the
-- dashboard; the "generated" ones are copied from `data` by the database, so edit `data`, not them.

create table if not exists public.scans (
  id uuid primary key,
  created_at timestamptz not null,
  owners text[] not null default '{}',          -- hashed browser ids, not personal data
  item jsonb not null,                          -- short version for lists
  data jsonb not null,
  site text generated always as (data->>'site') stored,
  status text generated always as (data->>'status') stored,
  group_id text generated always as (data->>'groupId') stored
);
create index if not exists scans_created on public.scans (created_at desc);
create index if not exists scans_site on public.scans (site);
create index if not exists scans_group on public.scans (group_id) where group_id is not null;
create index if not exists scans_owners on public.scans using gin (owners);
create index if not exists scans_waiting on public.scans (status, created_at) where status in ('queued', 'running');

-- PERSONAL DATA: names, emails, phone numbers.
create table if not exists public.leads (
  id uuid primary key,
  created_at timestamptz not null,
  data jsonb not null,
  name text generated always as (data->>'name') stored,
  email text generated always as (data->>'email') stored,
  phone text generated always as (data->>'phone') stored,
  site text generated always as (data->>'site') stored,
  kind text generated always as (data->>'kind') stored,
  status text generated always as (coalesce(data->>'status', 'new')) stored,
  report_due text generated always as (data->>'reportDue') stored
);
create index if not exists leads_created on public.leads (created_at desc);
create index if not exists leads_due on public.leads (id) where report_due is not null;

-- Which lead a browser belongs to.
create table if not exists public.visitors (
  owner text primary key,
  lead_id uuid not null
);

-- Browsers that may open full reports.
create table if not exists public.report_access (
  owner text primary key,
  granted_at timestamptz not null default now()
);

-- Saved websites: schedule, competitors and (PERSONAL DATA) alert email addresses.
create table if not exists public.sites (
  site text primary key,
  data jsonb not null
);

-- CLIENT DATA: analytics a visitor uploaded or connected. Only ever shown to that visitor.
create table if not exists public.owner_sites (
  owner text not null,
  site text not null,
  data jsonb not null,
  primary key (owner, site)
);

create table if not exists public.checklists (
  scan_id uuid primary key,
  data jsonb not null
);

create table if not exists public.ai_explanations (
  scan_id uuid not null,
  issue_key text not null,
  body text not null,
  primary key (scan_id, issue_key)
);

-- Small pictures of problem elements (base64 JPEG), kept apart from scans so lists stay fast.
create table if not exists public.scan_shots (
  scan_id uuid not null,
  key text not null,
  data text not null,
  primary key (scan_id, key)
);

-- Jobs a scanner is working on right now, so two scanners never take the same one.
create table if not exists public.claims (
  id uuid primary key,
  claimed_at timestamptz not null
);

-- Only our server (secret key) may use these tables. Row level security with no policies,
-- plus removed rights, blocks the public key completely.
do $$
declare t text;
begin
  foreach t in array array['scans','leads','visitors','report_access','sites','owner_sites','checklists','ai_explanations','scan_shots','claims'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
