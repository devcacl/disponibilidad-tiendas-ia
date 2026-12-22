-- Assistant audit log. Stores metadata, not the text of the questions.
create table if not exists public.ai_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  type text not null check (type in ('answer', 'decision')),
  trace_id uuid not null,
  channel text not null,
  data jsonb not null default '{}'::jsonb
);
create index if not exists ai_events_created_at on public.ai_events (created_at desc);
create index if not exists ai_events_trace on public.ai_events (trace_id);

-- Only the server reads and writes: no policies or grants for the browser.
alter table public.ai_events enable row level security;
revoke all on public.ai_events from anon, authenticated;
grant select, insert on public.ai_events to service_role;
