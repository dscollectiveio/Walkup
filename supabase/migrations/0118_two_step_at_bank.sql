-- ============================================================================
-- Walkup, migration 0118: two-step sign-in starts at the bank connection (rows 1.016, 1.019), a 30-day trial once per
-- account email (1.039), and a record of who agreed to the Terms (1.008). Plan: docs/specs/two-step-at-bank.md.
--
-- The gate from 0025 is NOT loosened: has_role_in, owned_unit_ids and current_person_id still refuse a session that has
-- not passed two-step. They are restated here because the dev project never received 0025; elsewhere this changes nothing.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Remembered devices
-- ----------------------------------------------------------------------------
create table public.trusted_devices (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  token_hash  text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- What the password and the authenticator were when the device was remembered. A change to either ends it.
  fingerprint text not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  revoked_at  timestamptz
);
create index trusted_devices_user on public.trusted_devices (user_id);

create table public.trusted_sessions (
  session_id text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  device_id  uuid not null references public.trusted_devices(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.trusted_devices enable row level security;
alter table public.trusted_sessions enable row level security;
-- No policies and no grants: only the functions below reach these tables.
revoke all on public.trusted_devices, public.trusted_sessions from public, anon, authenticated, service_role;

comment on table public.trusted_devices is 'Browsers a person chose to remember for 30 days (1.019). Only the SHA-256 of the browser''s token is kept.';

/* The password hash and the verified authenticators, hashed together. Null when there is no verified authenticator. */
create or replace function public.account_fingerprint(p_user uuid)
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_factors text;
  v_password text;
begin
  select string_agg(f.id::text, ',' order by f.id) into v_factors
    from auth.mfa_factors f where f.user_id = p_user and f.status::text = 'verified';
  if v_factors is null then return null; end if;
  select coalesce(u.encrypted_password, '') into v_password from auth.users u where u.id = p_user;
  return encode(sha256(convert_to(v_factors || '|' || coalesce(v_password, ''), 'UTF8')), 'hex');
end $$;
revoke all on function public.account_fingerprint(uuid) from public, anon, authenticated, service_role;

/* A code was really entered in this session. A remembered device does not count. */
create or replace function public.session_entered_code()
returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'aal') = 'aal2', false)
$$;
revoke all on function public.session_entered_code() from public, anon;
grant execute on function public.session_entered_code() to authenticated;

/* Two-step is satisfied: a code in this session, or a password sign-in on a device the person chose to remember. */
create or replace function public.session_is_aal2()
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_session text;
begin
  if coalesce((auth.jwt() ->> 'aal') = 'aal2', false) then return true; end if;
  v_session := auth.jwt() ->> 'session_id';
  if v_session is null or auth.uid() is null then return false; end if;
  return exists (
    select 1
      from public.trusted_sessions s
      join public.trusted_devices d on d.id = s.device_id and d.user_id = s.user_id
     where s.session_id = v_session
       and s.user_id = auth.uid()
       and d.revoked_at is null
       and d.expires_at > now()
       and d.fingerprint = public.account_fingerprint(s.user_id));
end $$;
revoke all on function public.session_is_aal2() from public, anon;
grant execute on function public.session_is_aal2() to authenticated;

create or replace function public.trust_this_device(p_token_hash text)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_age integer := public.mfa_totp_age_seconds();
  v_print text;
  v_until timestamptz := now() + interval '30 days';
begin
  if auth.uid() is null or not public.session_entered_code() or v_age is null or v_age > 900 then
    raise exception 'Enter a code from your authenticator app first.' using errcode = '42501';
  end if;
  v_print := public.account_fingerprint(auth.uid());
  if v_print is null then
    raise exception 'Set up two-step sign-in first.' using errcode = '42501';
  end if;
  delete from public.trusted_devices where user_id = auth.uid() and (expires_at <= now() or revoked_at is not null);
  insert into public.trusted_devices (user_id, token_hash, fingerprint, expires_at)
  values (auth.uid(), p_token_hash, v_print, v_until);
  return v_until;
end $$;
revoke all on function public.trust_this_device(text) from public, anon;
grant execute on function public.trust_this_device(text) to authenticated;

/* After the password: vouches for this one session when the browser's token is this account's own and still good. */
create or replace function public.use_trusted_device(p_token_hash text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_session text := auth.jwt() ->> 'session_id';
  v_device uuid;
begin
  if auth.uid() is null or v_session is null then return false; end if;
  select d.id into v_device
    from public.trusted_devices d
   where d.token_hash = p_token_hash and d.user_id = auth.uid()
     and d.revoked_at is null and d.expires_at > now()
     and d.fingerprint = public.account_fingerprint(auth.uid());
  if v_device is null then return false; end if;
  insert into public.trusted_sessions (session_id, user_id, device_id)
  values (v_session, auth.uid(), v_device)
  on conflict (session_id) do update set device_id = excluded.device_id where trusted_sessions.user_id = excluded.user_id;
  return true;
end $$;
revoke all on function public.use_trusted_device(text) from public, anon;
grant execute on function public.use_trusted_device(text) to authenticated;

/* Ends every remembered device, including any session one of them is vouching for. Allowed at any assurance level. */
create or replace function public.forget_trusted_devices()
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_n integer;
begin
  update public.trusted_devices set revoked_at = now() where user_id = auth.uid() and revoked_at is null and expires_at > now();
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.forget_trusted_devices() from public, anon;
grant execute on function public.forget_trusted_devices() to authenticated;

create or replace function public.trusted_device_count()
returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.trusted_devices d
   where d.user_id = auth.uid() and d.revoked_at is null and d.expires_at > now()
     and d.fingerprint = public.account_fingerprint(d.user_id)
$$;
revoke all on function public.trusted_device_count() from public, anon;
grant execute on function public.trusted_device_count() to authenticated;

-- ----------------------------------------------------------------------------
-- 2. The gate, exactly as 0025 wrote it
-- ----------------------------------------------------------------------------
create or replace function public.has_role_in(assoc uuid, roles public.app_role[])
returns boolean
language sql stable security definer set search_path = '' as $$
  select public.session_is_aal2() and exists (
    select 1
      from public.role_grants g
      join public.persons p on p.id = g.person_id
     where p.auth_user_id = auth.uid()
       and g.association_id = assoc
       and g.role = any(roles)
       and g.revoked_at is null
       and (g.expires_on is null or g.expires_on >= current_date)
  )
$$;

create or replace function public.owned_unit_ids(assoc uuid)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  select uo.unit_id
    from public.unit_owners uo
    join public.persons p on p.id = uo.person_id
   where p.auth_user_id = auth.uid()
     and uo.association_id = assoc
     and (uo.effective_to is null or uo.effective_to >= current_date)
     and public.session_is_aal2()
$$;

create or replace function public.current_person_id(assoc uuid)
returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id
    from public.persons p
   where p.auth_user_id = auth.uid()
     and p.association_id = assoc
     and public.session_is_aal2()
   limit 1
$$;

-- Platform admin never runs on a remembered device.
create or replace function public.is_platform_admin()
returns boolean
language sql stable security definer set search_path = '' as $$
  select public.session_entered_code()
     and exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

-- ----------------------------------------------------------------------------
-- 3. The setup window: a brand-new account may set up its own empty building
-- ----------------------------------------------------------------------------
create or replace function public.setup_window()
returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_assoc uuid;
begin
  if v_uid is null then return null; end if;
  if exists (select 1 from auth.mfa_factors f where f.user_id = v_uid and f.status::text = 'verified') then return null; end if;
  select g.association_id into v_assoc
    from public.persons p
    join public.role_grants g on g.person_id = p.id and g.association_id = p.association_id
    join public.associations a on a.id = p.association_id and a.deleted_at is null
   where p.auth_user_id = v_uid and g.role = 'board_admin' and g.revoked_at is null and g.granted_by = v_uid
     and (g.expires_on is null or g.expires_on >= current_date)
   limit 1;
  if v_assoc is null then return null; end if;
  if exists (select 1 from public.persons p where p.association_id = v_assoc and p.auth_user_id is not null and p.auth_user_id <> v_uid)
     or exists (select 1 from public.bank_connections c where c.association_id = v_assoc)
     or exists (select 1 from public.bank_transactions t where t.association_id = v_assoc)
     or exists (select 1 from public.journal_entries j where j.association_id = v_assoc) then
    return null;
  end if;
  return v_assoc;
end $$;
revoke all on function public.setup_window() from public, anon;
grant execute on function public.setup_window() to authenticated;

create or replace function public.setup_building()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'id', a.id, 'display_name', a.display_name, 'street_address', a.street_address, 'city', a.city,
           'state_code', a.state_code, 'postal_code', a.postal_code, 'county', a.county,
           'units', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'label', u.label) order by u.sort_order, u.label)
                                from public.units u where u.association_id = a.id), '[]'::jsonb))
    from public.associations a
   where a.id = public.setup_window()
$$;
revoke all on function public.setup_building() from public, anon;
grant execute on function public.setup_building() to authenticated;

create or replace function public.setup_save_address(
  p_display_name text, p_street text, p_city text, p_state text, p_postal text, p_county text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_assoc uuid := public.setup_window();
begin
  if v_assoc is null then
    raise exception 'Set up two-step sign-in to change this building.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_display_name), '') = '' or coalesce(btrim(p_street), '') = '' or coalesce(btrim(p_city), '') = ''
     or p_state !~ '^[A-Z]{2}$' or p_postal !~ '^\d{5}(-\d{4})?$'
     or length(p_display_name) > 120 or length(p_street) > 200 or length(p_city) > 120 or length(coalesce(p_county, '')) > 120 then
    raise exception 'Check the address and try again.' using errcode = '22023';
  end if;
  update public.associations a
     set display_name = btrim(p_display_name), street_address = btrim(p_street), city = btrim(p_city), state_code = p_state,
         postal_code = p_postal, county = nullif(btrim(coalesce(p_county, '')), ''), latitude = null, longitude = null
   where a.id = v_assoc;
  -- Owners write to the person who set the building up until the board says otherwise.
  update public.associations a
     set board_contact_name = p.full_name, board_contact_email = p.email
    from public.persons p
   where a.id = v_assoc and p.association_id = v_assoc and p.auth_user_id = auth.uid()
     and a.board_contact_email is null and p.email ~ '^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$' and length(p.full_name) <= 120;
end $$;
revoke all on function public.setup_save_address(text, text, text, text, text, text) from public, anon;
grant execute on function public.setup_save_address(text, text, text, text, text, text) to authenticated;

/* Adds units and renames existing ones, all or nothing. A null id is a new unit. Never removes one. */
create or replace function public.setup_save_units(p_ids uuid[], p_labels text[])
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_assoc uuid := public.setup_window();
  v_last integer;
  i integer;
begin
  if v_assoc is null then
    raise exception 'Set up two-step sign-in to change this building.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_labels), 0) = 0 or cardinality(p_ids) is distinct from cardinality(p_labels) or cardinality(p_labels) > 200
     or exists (select 1 from unnest(p_labels) l where l is null or btrim(l) = '' or length(l) > 40) then
    raise exception 'Check the unit names and try again.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_ids) x where x is not null
              and not exists (select 1 from public.units u where u.id = x and u.association_id = v_assoc)) then
    raise exception 'Your units changed in another window. Reload the page.' using errcode = '22023';
  end if;
  select coalesce(max(u.sort_order), 0) into v_last from public.units u where u.association_id = v_assoc;
  for i in 1 .. cardinality(p_labels) loop
    if p_ids[i] is null then
      v_last := v_last + 1;
      insert into public.units (association_id, label, sort_order) values (v_assoc, btrim(p_labels[i]), v_last);
    else
      update public.units u set label = btrim(p_labels[i]) where u.id = p_ids[i] and u.label <> btrim(p_labels[i]);
    end if;
  end loop;
end $$;
revoke all on function public.setup_save_units(uuid[], text[]) from public, anon;
grant execute on function public.setup_save_units(uuid[], text[]) to authenticated;

-- Creating a building seeds its funds and categories through two board-admin functions. They also accept the setup window,
-- and only while the building has none yet. The lists themselves are untouched.
do $do$
declare
  v_name text;
  v_table text;
  v_def text;
  v_new text;
begin
  foreach v_name in array array['seed_default_funds', 'seed_chart_of_accounts'] loop
    v_table := case v_name when 'seed_default_funds' then 'funds' else 'accounts' end;
    v_def := pg_get_functiondef(('public.' || v_name || '(uuid)')::regprocedure);
    v_new := regexp_replace(v_def, 'if not public\.has_role_in\(\s*p_association_id, array\[''board_admin''\]::public\.app_role\[\]\) then',
      'if not (public.has_role_in(p_association_id, array[''board_admin'']::public.app_role[])
          or (p_association_id is not distinct from public.setup_window()
              and not exists (select 1 from public.' || v_table || ' x where x.association_id = p_association_id))) then');
    if v_new = v_def then raise exception '% has changed; update 0118', v_name; end if;
    execute v_new;
  end loop;
end $do$;

-- ----------------------------------------------------------------------------
-- 4. A 30-day trial, once per account email. Trials already running keep their date.
-- ----------------------------------------------------------------------------
create table public.trial_emails (
  email_hash text primary key,
  used_at    timestamptz not null default now()
);
alter table public.trial_emails enable row level security;
revoke all on public.trial_emails from public, anon, authenticated, service_role;
comment on table public.trial_emails is 'SHA-256 of each account email that has had its free trial (1.039). Nothing else is kept.';

insert into public.trial_emails (email_hash, used_at)
select encode(sha256(convert_to(lower(btrim(u.email)), 'UTF8')), 'hex'), min(g.created_at)
  from (select rg.granted_by, a.created_at, p.auth_user_id
          from public.role_grants rg
          join public.persons p on p.id = rg.person_id
          join public.associations a on a.id = rg.association_id
         where rg.role = 'board_admin' and rg.granted_by = p.auth_user_id) g
  join auth.users u on u.id = g.auth_user_id
 where coalesce(btrim(u.email), '') <> ''
 group by 1
on conflict do nothing;

create or replace function public.billing_on_association_insert()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_hash text;
  v_first boolean := true;
begin
  select encode(sha256(convert_to(lower(btrim(u.email)), 'UTF8')), 'hex') into v_hash
    from auth.users u where u.id = auth.uid() and coalesce(btrim(u.email), '') <> '';
  if v_hash is not null then
    insert into public.trial_emails (email_hash) values (v_hash) on conflict do nothing;
    v_first := found;
  end if;
  insert into public.billing_accounts (association_id, trial_ends_at)
  values (new.id, case when v_first then now() + interval '30 days' else now() end)
  on conflict (association_id) do nothing;
  return new;
end $$;

-- ----------------------------------------------------------------------------
-- 5. Who agreed to the Terms, when, and which version
-- ----------------------------------------------------------------------------
create table public.terms_acceptances (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  terms_version text not null check (length(terms_version) between 1 and 40),
  accepted_at   timestamptz not null default now(),
  unique (user_id, terms_version)
);
alter table public.terms_acceptances enable row level security;
revoke all on public.terms_acceptances from public, anon, authenticated, service_role;
grant select on public.terms_acceptances to authenticated;
create policy terms_acceptances_own on public.terms_acceptances for select to authenticated using (user_id = auth.uid());

/* The sign-up form's tick travels with the new login (terms_version); the first signed-in request turns it into a record,
   dated when the login was made. Runs once: a later edit of the login's own details changes nothing. */
create or replace function public.record_my_terms_acceptance()
returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.terms_acceptances (user_id, terms_version, accepted_at)
  select u.id, left(u.raw_user_meta_data ->> 'terms_version', 40), u.created_at
    from auth.users u
   where u.id = auth.uid() and coalesce(u.raw_user_meta_data ->> 'terms_version', '') <> ''
     and not exists (select 1 from public.terms_acceptances t where t.user_id = u.id);
end $$;
revoke all on function public.record_my_terms_acceptance() from public, anon;
grant execute on function public.record_my_terms_acceptance() to authenticated;
