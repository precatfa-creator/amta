-- Storage, login limits and the reminder timer for the hosted version of Amta.
-- Only the server reads this, with the secret key. Browsers get no access at all.
-- Every row belongs to one account from Supabase Authentication.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- One row per account: profile, settings, notifications and everything else except items.
create table if not exists public.amta_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  rev bigint not null default 0,
  -- Rows were removed at this revision, so older copies must reload everything.
  reset_rev bigint not null default 0,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.amta_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  rev bigint not null,
  data jsonb not null,
  primary key (user_id, id)
);
create index if not exists amta_items_rev on public.amta_items (user_id, rev);

create table if not exists public.amta_config (
  id int primary key default 1 check (id = 1),
  cron_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  site_url text
);
insert into public.amta_config (id) values (1) on conflict do nothing;

create table if not exists public.amta_login_attempts (
  address text not null,
  at timestamptz not null default now()
);
create index if not exists amta_login_attempts_address on public.amta_login_attempts (address, at);

alter table public.amta_state enable row level security;
alter table public.amta_items enable row level security;
alter table public.amta_config enable row level security;
alter table public.amta_login_attempts enable row level security;
revoke all on public.amta_state, public.amta_items, public.amta_config, public.amta_login_attempts
  from anon, authenticated;
grant select, insert, update, delete
  on public.amta_state, public.amta_items, public.amta_config, public.amta_login_attempts to service_role;

-- Everything of one account that changed after revision "since". Use -1 for a full copy.
create or replace function public.amta_pull(account uuid, since bigint)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(
    (
      select case
        when s.rev = since then jsonb_build_object('rev', s.rev, 'unchanged', true)
        else jsonb_build_object(
          'rev', s.rev,
          'full', since < s.reset_rev,
          'state', s.state,
          'items', coalesce((
            select jsonb_agg(i.data order by i.rev, i.id)
            from public.amta_items i
            where i.user_id = account and (since < s.reset_rev or i.rev > since)
          ), '[]'::jsonb)
        )
      end
      from public.amta_state s where s.user_id = account
    ),
    jsonb_build_object('rev', 0, 'full', true, 'state', null, 'items', '[]'::jsonb)
  );
$$;

-- Saves one set of changes, unless someone else saved first.
create or replace function public.amta_push(
  account uuid, expected bigint, new_state jsonb, upserts jsonb, removed text[]
)
returns jsonb language plpgsql set search_path = '' as $$
declare
  current_rev bigint;
  next_rev bigint;
begin
  insert into public.amta_state (user_id, state) values (account, new_state)
  on conflict (user_id) do nothing;
  select rev into current_rev from public.amta_state where user_id = account for update;
  if current_rev is distinct from expected then
    return jsonb_build_object('ok', false);
  end if;
  next_rev := current_rev + 1;

  insert into public.amta_items (user_id, id, rev, data)
  select account, e ->> 'id', next_rev, e from jsonb_array_elements(upserts) e
  on conflict (user_id, id) do update set rev = excluded.rev, data = excluded.data;

  delete from public.amta_items where user_id = account and id = any (removed);

  update public.amta_state
  set rev = next_rev,
      state = new_state,
      reset_rev = case when cardinality(removed) > 0 then next_rev else reset_rev end,
      updated_at = now()
  where user_id = account;
  return jsonb_build_object('ok', true, 'rev', next_rev);
end;
$$;

-- Counts a login attempt. False after 10 within 15 minutes from the same address.
create or replace function public.amta_login_allowed(address text)
returns boolean language plpgsql set search_path = '' as $$
declare
  recent int;
begin
  delete from public.amta_login_attempts a where a.at < now() - interval '15 minutes';
  select count(*) into recent from public.amta_login_attempts a where a.address = amta_login_allowed.address;
  if recent >= 10 then
    return false;
  end if;
  insert into public.amta_login_attempts (address) values (amta_login_allowed.address);
  return true;
end;
$$;

-- The accounts to check for due reminders, or null when the secret is wrong.
create or replace function public.amta_cron_accounts(secret text)
returns jsonb language sql stable set search_path = '' as $$
  select case
    when exists (select 1 from public.amta_config c where c.cron_secret = secret)
      then coalesce((select jsonb_agg(s.user_id) from public.amta_state s), '[]'::jsonb)
  end;
$$;

-- Wakes the app so it can send due reminders. Does nothing until site_url is set.
create or replace function public.amta_tick()
returns void language plpgsql set search_path = '' as $$
declare
  c record;
begin
  select site_url, cron_secret into c from public.amta_config where id = 1;
  if c.site_url is null then
    return;
  end if;
  perform net.http_post(
    url := c.site_url || '/api/cron/tick',
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Amta-Cron', c.cron_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
end;
$$;

revoke execute on function public.amta_pull(uuid, bigint) from public, anon, authenticated;
revoke execute on function public.amta_push(uuid, bigint, jsonb, jsonb, text[]) from public, anon, authenticated;
revoke execute on function public.amta_login_allowed(text) from public, anon, authenticated;
revoke execute on function public.amta_cron_accounts(text) from public, anon, authenticated;
revoke execute on function public.amta_tick() from public, anon, authenticated;
grant execute on function public.amta_pull(uuid, bigint) to service_role;
grant execute on function public.amta_push(uuid, bigint, jsonb, jsonb, text[]) to service_role;
grant execute on function public.amta_login_allowed(text) to service_role;
grant execute on function public.amta_cron_accounts(text) to service_role;

select cron.schedule('amta-reminders', '* * * * *', 'select public.amta_tick()');
select cron.schedule(
  'amta-cron-cleanup', '17 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$
);
