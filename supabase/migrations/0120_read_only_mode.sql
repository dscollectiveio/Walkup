-- Walkup, migration 0120: read-only mode that really blocks (row 1.037, Part A of docs/specs/multi-building-and-read-only.md).
-- OFF until read_only_switch.enforced is true. The daily billing run copies BILLING_ENFORCE into it.
-- The promises are DECISIONS #44: never blocks viewing or downloading, never affects owners, never blocks safety, privacy
-- or access changes, and never starts without 14 days of grace and an email at least 7 days before.

-- 1. The switch
create table public.read_only_switch (
  id         boolean primary key default true check (id),
  enforced   boolean not null default false,
  changed_at timestamptz not null default now()
);
insert into public.read_only_switch (id) values (true);
alter table public.read_only_switch enable row level security;
revoke all on public.read_only_switch from public, anon, authenticated, service_role;
comment on table public.read_only_switch is 'One row. While enforced is false nothing in Walkup is read-only.';

create function public.set_read_only_enforced(p_on boolean)
returns void language sql security definer set search_path = '' as $$
  update public.read_only_switch set enforced = coalesce(p_on, false), changed_at = now() where enforced is distinct from coalesce(p_on, false)
$$;
revoke all on function public.set_read_only_enforced(boolean) from public, anon, authenticated;
grant execute on function public.set_read_only_enforced(boolean) to service_role;

-- 2. "Can this building be changed right now?" The same rules as src/lib/billing/entitlement-rules.ts; a test compares them.
create function public.building_is_read_only(p_association_id uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  b       public.billing_accounts%rowtype;
  v_comp  timestamptz;
  v_lapse timestamptz;
begin
  if not coalesce((select s.enforced from public.read_only_switch s), false) then return false; end if;
  select * into b from public.billing_accounts a where a.association_id = p_association_id;
  if not found then return false; end if;
  if exists (select 1 from public.billing_comps c where c.association_id = p_association_id and c.revoked_at is null
              and c.starts_on <= current_date and (c.expires_on is null or c.expires_on >= current_date)) then
    return false;
  end if;
  if b.subscription_status in ('active', 'trialing') then return false; end if;

  if b.subscription_status in ('past_due', 'unpaid') then
    v_lapse := coalesce(b.payment_failed_at, b.current_period_end);
  else
    if b.trial_ends_at > now() then return false; end if;
    select max(least(coalesce(c.revoked_at, 'infinity'), coalesce((c.expires_on + 1)::timestamptz, 'infinity'))) into v_comp
      from public.billing_comps c where c.association_id = p_association_id;
    v_lapse := greatest(b.trial_ends_at, case when b.subscription_status is not null then b.current_period_end end, v_comp);
  end if;
  if v_lapse is null or now() < v_lapse + interval '14 days' then return false; end if;

  -- Told by email at least 7 days ago, about this lapse and not an earlier one.
  return exists (
    select 1 from public.billing_notices n
     where n.association_id = p_association_id
       and n.kind in ('read_only', 'early_access_end', 'founding_charge')
       and n.emailed_at <= now() - interval '7 days'
       and n.effective_on <= (now() at time zone 'America/Chicago')::date
       and n.effective_on >= (v_lapse at time zone 'America/Chicago')::date - 1);
exception when others then
  -- Billing that can't be read never locks a building.
  return false;
end $$;
revoke all on function public.building_is_read_only(uuid) from public, anon, authenticated;
grant execute on function public.building_is_read_only(uuid) to service_role;

-- 3. Who it stops: the board, an accountant and a property manager. Owners are never the customer.
-- Nobody signed in means a scheduled job or a Stripe message, which keep their own rules (section 6).
create function public.write_is_paused(p_association_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and p_association_id is not null
     and public.building_is_read_only(p_association_id)
     and exists (select 1 from public.role_grants g join public.persons p on p.id = g.person_id
                  where p.auth_user_id = auth.uid() and g.association_id = p_association_id
                    and g.role in ('board_admin', 'board_member', 'accountant', 'property_manager')
                    and g.revoked_at is null and (g.expires_on is null or g.expires_on >= current_date))
$$;
revoke all on function public.write_is_paused(uuid) from public, anon;
grant execute on function public.write_is_paused(uuid) to authenticated;
comment on function public.write_is_paused(uuid) is 'True when the signed-in person works for this building and it is read-only. The page banner and every block use this one answer.';

-- 4. The block
create function public.tg_read_only()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if (select s.enforced from public.read_only_switch s)
     and public.write_is_paused((case when tg_table_name = 'associations' then v_row ->> 'id' else v_row ->> 'association_id' end)::uuid) then
    -- 22023: the screens show this code's message as written, where 42501 becomes "Only a board member can do that".
    raise exception 'Your building is read-only until a plan is chosen. Nothing was changed.' using errcode = '22023', hint = 'read_only';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function public.tg_read_only() from public, anon, authenticated;

-- Every table with building records, except the ones a read-only building still needs. A test fails if a new table is in neither.
do $do$
declare
  t text;
  v_open constant text[] := array[
    -- choosing a plan
    'billing_accounts', 'billing_comps', 'billing_notices', 'billing_notice_deliveries', 'billing_refund_requests', 'billing_webhook_events',
    -- people and access: invite, change a role, remove someone, privacy requests
    'persons', 'person_contact_details', 'role_grants', 'invites', 'unit_owners', 'unit_property_managers', 'board_positions', 'attorney_shares', 'access_reviews',
    -- safety
    'building_emergency_contacts', 'building_emergency_info',
    -- owners' online payments, which Stripe has already taken
    'association_payment_accounts', 'online_dues_payments', 'stripe_payouts', 'stripe_connect_events',
    -- the daily bank balance, and disconnecting or repairing a bank
    'bank_connections', 'bank_connection_secrets', 'bank_account_balances',
    -- email choices, and the email record a privacy request clears. New emails need a batch, which is blocked.
    'email_preferences', 'email_suppressions', 'email_log', 'email_outbox',
    -- a person's own reading marks and views, and Walkup's own logs
    'announcement_reads', 'owner_document_notices', 'repairs_seen', 'saved_views', 'audit_log', 'google_api_calls', 'contractor_search_cache',
    'platform_admin_notes', 'platform_signup_alerts'];
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'association_id' and not a.attisdropped
     where n.nspname = 'public' and c.relkind = 'r' and c.relname <> all (v_open)
  loop
    -- The name sorts first, so this answer comes before any other rule's.
    execute format('create trigger a_read_only before insert or update or delete on public.%I for each row execute function public.tg_read_only()', t);
  end loop;
end $do$;
create trigger a_read_only before update or delete on public.associations for each row execute function public.tg_read_only();
-- A new bank connection is new records; the rest of that table stays open.
create trigger a_read_only before insert on public.bank_connections for each row execute function public.tg_read_only();

-- 5. Files
create function public.file_write_is_paused(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then public.write_is_paused(split_part(p_name, '/', 1)::uuid) else false end
$$;
revoke all on function public.file_write_is_paused(text) from public, anon;
grant execute on function public.file_write_is_paused(text) to authenticated;

do $do$
begin
  if to_regclass('storage.objects') is null then return; end if;
  -- Restrictive: these can only take away, never allow something the other rules refuse.
  create policy read_only_insert on storage.objects as restrictive for insert to authenticated with check (not public.file_write_is_paused(name));
  create policy read_only_update on storage.objects as restrictive for update to authenticated using (not public.file_write_is_paused(name));
  create policy read_only_delete on storage.objects as restrictive for delete to authenticated using (not public.file_write_is_paused(name));
end $do$;

-- 6. The board's own automatic jobs pause too, since the board can't switch them off meanwhile. Automatic charges catch up
-- by themselves once a plan is chosen. Matching Stripe payouts (0117) and daily balances carry on.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if position(p_from in v) = 0 then raise exception '% has changed; update 0120', p_fn; end if;
  execute replace(v, p_from, p_to);
end $$;
select pg_temp.patch('public.dues_run_auto_charge(date)', 'where x.dues_auto_charge and x.dues_auto_charge_since is not null',
  'where x.dues_auto_charge and x.dues_auto_charge_since is not null and not public.building_is_read_only(x.id)');
select pg_temp.patch('public.dues_run_auto_match(date)', 'where x.dues_auto_match and x.dues_auto_match_since is not null',
  'where x.dues_auto_match and x.dues_auto_match_since is not null and not public.building_is_read_only(x.id)');
select pg_temp.patch('public.email_run_rules(date)', 'where r.enabled and r.paused_at is null', 'where r.enabled and not public.building_is_read_only(r.association_id) and r.paused_at is null');
select pg_temp.patch('public.email_run_statement_rule(date)', 'where r.enabled and r.paused_at is null', 'where r.enabled and not public.building_is_read_only(r.association_id) and r.paused_at is null');
