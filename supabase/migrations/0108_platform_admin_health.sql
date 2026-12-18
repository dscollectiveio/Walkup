-- ============================================================================
-- 0108: platform admin, setup health and private notes
-- ============================================================================
-- Doug (the platform admin) manages accounts from /admin. 0086 and 0062 give him each building's signup, people and
-- plan. This adds what he needs when something arises, still as flags, counts and dates only:
--
--   platform_health_core()          service role only. One row per live building: bank connected, Stripe Connect
--                                   status, email sending state, when anyone in the building last signed in, whether a
--                                   board admin has ever signed in, terms accepted, open refund requests, failed Stripe
--                                   syncs in the last 30 days. The daily "needs attention" email reads it.
--   platform_buildings_health()     platform admin only. The same rows, for the /admin screens.
--   platform_admin_emails()         service role only. Who the daily "needs attention" note goes to.
--   platform_webhook_events(id)     platform admin only. The last 20 Stripe events recorded for a building.
--   platform_admin_notes            Doug's private notes per building. No policy and no grant: only the three
--                                   functions below touch it.
--   platform_notes_for / _note_add / _note_delete   platform admin only.
--
-- No ledger, bank, bill, document or owner detail is read here (DECISIONS #31).

-- ----------------------------------------------------------------------------
-- Health flags
-- ----------------------------------------------------------------------------
create or replace function public.platform_health_core()
returns table (
  association_id         uuid,
  display_name           text,
  created_at             timestamptz,
  bank_connected         boolean,
  bank_error             boolean,
  connect_status         text,
  email_sending          boolean,
  email_suspended_at     timestamptz,
  email_suspended_reason text,
  last_sign_in_at        timestamptz,
  admin_signed_in        boolean,
  terms_accepted_at      timestamptz,
  open_refunds           integer,
  failed_syncs           integer
)
language sql stable security definer set search_path = ''
as $$
  select a.id,
         a.display_name,
         a.created_at,
         exists (select 1 from public.bank_connections c where c.association_id = a.id and c.status = 'active'),
         exists (select 1 from public.bank_connections c where c.association_id = a.id and c.status = 'error'),
         coalesce(
           (select case when p.charges_enabled and p.payouts_enabled and p.details_submitted then 'ready' else 'started' end
              from public.association_payment_accounts p
             where p.association_id = a.id and p.disconnected_at is null
             order by p.connected_at desc limit 1),
           (select 'disconnected' from public.association_payment_accounts p where p.association_id = a.id limit 1),
           'none'),
         coalesce((select s.sending_enabled from public.email_settings s where s.association_id = a.id), false),
         (select s.suspended_at from public.email_settings s where s.association_id = a.id),
         (select s.suspended_reason from public.email_settings s where s.association_id = a.id),
         (select max(u.last_sign_in_at)
            from public.persons p join auth.users u on u.id = p.auth_user_id
           where p.association_id = a.id),
         exists (select 1
                   from public.role_grants g
                   join public.persons p on p.id = g.person_id
                   join auth.users u on u.id = p.auth_user_id
                  where g.association_id = a.id and g.role = 'board_admin' and g.revoked_at is null
                    and u.last_sign_in_at is not null),
         (select b.terms_accepted_at from public.billing_accounts b where b.association_id = a.id),
         (select count(*)::integer from public.billing_refund_requests r where r.association_id = a.id and r.status = 'open'),
         (select count(*)::integer from public.billing_webhook_events w
           where w.association_id = a.id and w.outcome = 'failed' and w.received_at > now() - interval '30 days')
    from public.associations a
   where a.deleted_at is null
$$;

revoke all on function public.platform_health_core() from public, anon, authenticated;
grant execute on function public.platform_health_core() to service_role;

create or replace function public.platform_buildings_health()
returns table (
  association_id         uuid,
  display_name           text,
  created_at             timestamptz,
  bank_connected         boolean,
  bank_error             boolean,
  connect_status         text,
  email_sending          boolean,
  email_suspended_at     timestamptz,
  email_suspended_reason text,
  last_sign_in_at        timestamptz,
  admin_signed_in        boolean,
  terms_accepted_at      timestamptz,
  open_refunds           integer,
  failed_syncs           integer
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can see every building.' using errcode = '42501';
  end if;
  return query select * from public.platform_health_core();
end $$;

revoke all on function public.platform_buildings_health() from public, anon;
grant execute on function public.platform_buildings_health() to authenticated;

-- The platform admins' emails, for the daily "needs attention" note (service role only).
create or replace function public.platform_admin_emails()
returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(distinct lower(btrim(u.email))), '{}'::text[])
    from public.platform_admins pa
    join auth.users u on u.id = pa.user_id
   where u.email is not null
$$;

revoke all on function public.platform_admin_emails() from public, anon, authenticated;
grant execute on function public.platform_admin_emails() to service_role;

-- ----------------------------------------------------------------------------
-- Recent Stripe events for one building
-- ----------------------------------------------------------------------------
create or replace function public.platform_webhook_events(p_association_id uuid)
returns table (
  type         text,
  received_at  timestamptz,
  processed_at timestamptz,
  outcome      text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can see Stripe events.' using errcode = '42501';
  end if;
  return query
  select w.type, w.received_at, w.processed_at, w.outcome
    from public.billing_webhook_events w
   where w.association_id = p_association_id
   order by w.received_at desc
   limit 20;
end $$;

revoke all on function public.platform_webhook_events(uuid) from public, anon;
grant execute on function public.platform_webhook_events(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Private notes
-- ----------------------------------------------------------------------------
create table public.platform_admin_notes (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations(id) on delete restrict,
  body           text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at     timestamptz not null default now(),
  created_by     uuid references auth.users(id) on delete set null
);

create index on public.platform_admin_notes (association_id, created_at desc);

alter table public.platform_admin_notes enable row level security;
revoke all on public.platform_admin_notes from anon, authenticated;

comment on table public.platform_admin_notes is
  'Private notes the platform admin keeps about a building. No policy and no grant: only platform_notes_for, platform_note_add and platform_note_delete touch it, and they check is_platform_admin().';

create or replace function public.platform_notes_for(p_association_id uuid)
returns table (id uuid, body text, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can read notes.' using errcode = '42501';
  end if;
  return query
  select n.id, n.body, n.created_at
    from public.platform_admin_notes n
   where n.association_id = p_association_id
   order by n.created_at desc;
end $$;

revoke all on function public.platform_notes_for(uuid) from public, anon;
grant execute on function public.platform_notes_for(uuid) to authenticated;

create or replace function public.platform_note_add(p_association_id uuid, p_body text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can add notes.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.associations a where a.id = p_association_id) then
    raise exception 'That building was not found.' using errcode = '22023';
  end if;
  insert into public.platform_admin_notes (association_id, body, created_by)
  values (p_association_id, btrim(p_body), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.platform_note_add(uuid, text) from public, anon;
grant execute on function public.platform_note_add(uuid, text) to authenticated;

create or replace function public.platform_note_delete(p_note_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only a platform admin can delete notes.' using errcode = '42501';
  end if;
  delete from public.platform_admin_notes where id = p_note_id;
end $$;

revoke all on function public.platform_note_delete(uuid) from public, anon;
grant execute on function public.platform_note_delete(uuid) to authenticated;
