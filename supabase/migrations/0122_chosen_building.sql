-- Walkup, migration 0122: more than one building per login, Part B steps 1 to 3 of docs/specs/multi-building-and-read-only.md.
-- The chosen building is kept on the server with the sign-in session, and the database shows and changes only that one.
-- With one building, which is everyone today, nothing changes. The rule against joining a second building stays (step 4).

-- 1. Which building this sign-in is working in
create table public.session_buildings (
  session_id     text primary key,
  user_id        uuid not null,
  association_id uuid not null references public.associations (id) on delete restrict,
  chosen_at      timestamptz not null default now()
);
create index session_buildings_user_idx on public.session_buildings (user_id);
create index session_buildings_association_idx on public.session_buildings (association_id);
alter table public.session_buildings enable row level security;
revoke all on public.session_buildings from public, anon, authenticated, service_role;
comment on table public.session_buildings is 'The building each sign-in session chose. Read only through current_building(), written only by choose_building().';

-- The buildings the signed-in person has a live role in. The same "live" as has_role_in.
create function public.my_building_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct g.association_id
    from public.role_grants g
    join public.persons p on p.id = g.person_id
    join public.associations a on a.id = g.association_id and a.deleted_at is null
   where p.auth_user_id = auth.uid()
     and g.revoked_at is null and (g.expires_on is null or g.expires_on >= current_date)
$$;
revoke all on function public.my_building_ids() from public, anon;
grant execute on function public.my_building_ids() to authenticated;

-- When a person's login was attached, so "the building you joined first" is known. Empty for everyone from before this.
alter table public.persons add column login_added_at timestamptz;
create function public.tg_login_added_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.login_added_at := case when new.auth_user_id is not null then now() end;
  else
    new.login_added_at := case when new.auth_user_id is distinct from old.auth_user_id
                               then case when new.auth_user_id is not null then now() end else old.login_added_at end;
  end if;
  return new;
end $$;
revoke all on function public.tg_login_added_at() from public, anon, authenticated;
create trigger persons_login_added_at before insert or update on public.persons
  for each row execute function public.tg_login_added_at();

-- The chosen building if the person still has a role there, otherwise the one they joined first. Null when they have none,
-- or nobody is signed in. Never taken from a web address or a form.
-- A save also says which building its tab was opened for, and which switch that was (src/lib/tab-building.ts). That is only
-- compared: if anything was switched since, everything in the request is refused, so a form opened for one building can't
-- save to another, even after switching away and back. Before two-step there is nothing to protect: no records are open.
create function public.current_building()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_building uuid;
  v_switch   text;
  v_opened   text := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-walkup-building';
begin
  select s.association_id, '.' || (extract(epoch from s.chosen_at) * 1000000)::bigint into v_building, v_switch
    from public.session_buildings s
   where s.session_id = auth.jwt() ->> 'session_id' and s.user_id = auth.uid();
  if v_building is null or v_building not in (select public.my_building_ids()) then
    select a.id into v_building
      from public.associations a
      join public.persons p on p.association_id = a.id and p.auth_user_id = auth.uid()
     where a.id in (select public.my_building_ids())
     order by p.login_added_at nulls first, a.created_at, a.id limit 1;
  end if;
  if v_building is not null and v_opened is not null and v_opened <> v_building::text || coalesce(v_switch, '')
     -- A save that doesn't say matters only to someone with more than one building.
     and (v_opened <> 'none' or (select count(*) from public.my_building_ids()) > 1)
     and public.session_is_aal2() then
    raise exception 'You switched buildings. Nothing was saved. Reload this page.' using errcode = '22023', hint = 'switched_building';
  end if;
  return v_building;
end $$;
revoke all on function public.current_building() from public, anon;
grant execute on function public.current_building() to authenticated;

create function public.in_current_building(p_association_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_association_id = public.current_building(), public.current_building() is null)
$$;
revoke all on function public.in_current_building(uuid) from public, anon;
grant execute on function public.in_current_building(uuid) to authenticated;

create function public.choose_building(p_association_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_session text := auth.jwt() ->> 'session_id';
begin
  if auth.uid() is null or coalesce(v_session, '') = '' then
    raise exception 'Sign in again to switch buildings.' using errcode = '42501';
  end if;
  if p_association_id is null or p_association_id not in (select public.my_building_ids()) then
    raise exception 'You don''t have access to that building.' using errcode = '42501';
  end if;
  insert into public.session_buildings (session_id, user_id, association_id)
  values (v_session, auth.uid(), p_association_id)
  on conflict (session_id) do update set association_id = excluded.association_id, chosen_at = clock_timestamp()
    -- Choosing the same building again is not a switch, so other tabs stay usable.
    where public.session_buildings.user_id = excluded.user_id and public.session_buildings.association_id <> excluded.association_id;
end $$;
revoke all on function public.choose_building(uuid) from public, anon;
grant execute on function public.choose_building(uuid) to authenticated;

-- 2. Narrow the permission helpers, which the functions that skip table rules use
-- These run once for every row a table rule looks at, so each asks with one lookup and only works out the chosen
-- building for someone who has a role in more than one. Calling in_current_building here made a bank list 8 times slower.
create or replace function public.has_role_in(assoc uuid, roles public.app_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select public.session_is_aal2() and coalesce((
    select bool_or(g.association_id = assoc and g.role = any(roles))
           and (bool_and(g.association_id = assoc) or assoc = public.current_building())
      from public.role_grants g
      join public.persons p on p.id = g.person_id
     where p.auth_user_id = auth.uid()
       and g.revoked_at is null
       and (g.expires_on is null or g.expires_on >= current_date)), false)
$$;
create or replace function public.current_person_id(assoc uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select p.id
    from public.persons p
   where p.auth_user_id = auth.uid()
     and p.association_id = assoc
     and public.session_is_aal2()
     and (public.current_building() is null or assoc = public.current_building())
   limit 1
$$;
create or replace function public.owned_unit_ids(assoc uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select uo.unit_id
    from public.unit_owners uo
    join public.persons p on p.id = uo.person_id
   where p.auth_user_id = auth.uid()
     and uo.association_id = assoc
     and (uo.effective_to is null or uo.effective_to >= current_date)
     and public.session_is_aal2()
     and public.in_current_building(assoc)
$$;
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if position(p_from in v) = 0 then raise exception '% has changed; update 0122', p_fn; end if;
  execute replace(v, p_from, p_to);
end $$;
select pg_temp.patch('public.setup_window()', 'where p.auth_user_id = v_uid and g.role', 'where public.in_current_building(a.id) and p.auth_user_id = v_uid and g.role');

-- 3. Every table with building records shows and changes only the current building, even if a page forgets to filter.
-- A test fails if a new table has no such rule.
do $do$
declare t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'association_id' and not a.attisdropped
     where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname <> 'session_buildings'
  loop
    -- (select ...) is worked out once per query, not once per row.
    execute format($f$create policy current_building on public.%I as restrictive for all to authenticated
      using (association_id is null or coalesce(association_id = (select public.current_building()), (select public.current_building()) is null))
      with check (association_id is null or coalesce(association_id = (select public.current_building()), (select public.current_building()) is null))$f$, t);
  end loop;
end $do$;
create policy current_building on public.associations as restrictive for all to authenticated
  using (coalesce(id = (select public.current_building()), (select public.current_building()) is null))
  with check (coalesce(id = (select public.current_building()), (select public.current_building()) is null));

-- 4. Files, by the building id that starts their path
create function public.file_in_current_building(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then public.in_current_building(split_part(p_name, '/', 1)::uuid) else true end
$$;
revoke all on function public.file_in_current_building(text) from public, anon;
grant execute on function public.file_in_current_building(text) to authenticated;
do $do$
begin
  if to_regclass('storage.objects') is null then return; end if;
  create policy current_building on storage.objects as restrictive for all to authenticated
    using (public.file_in_current_building(name)) with check (public.file_in_current_building(name));
end $do$;

-- 5. Small gaps from the security review (DECISIONS #72)
-- An email already claimed can be recorded as sent or failed after its sender switches buildings: the claim's own token
-- and the same role that may send it are enough. Nothing else about sending changes.
create function public.holds_email_claim(p_outbox_id uuid, p_claim_token uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.session_is_aal2() and exists (
    select 1 from public.email_outbox o
      join public.persons p on p.association_id = o.association_id and p.auth_user_id = auth.uid()
      join public.role_grants g on g.person_id = p.id and g.association_id = o.association_id
     where o.id = p_outbox_id and o.status = 'sending' and o.claim_token = p_claim_token
       and (g.role = 'board_admin' or (o.kind = 'announcement' and g.role = 'board_member' and exists (
              select 1 from public.board_positions b where b.association_id = o.association_id and b.person_id = p.id and b.position = 'secretary'
                 and b.ended_at is null and (b.term_end is null or b.term_end >= current_date))))
       and g.revoked_at is null
       and (g.expires_on is null or g.expires_on >= current_date))
$$;
revoke all on function public.holds_email_claim(uuid, uuid) from public, anon, authenticated;
select pg_temp.patch('public.email_mark_sent(uuid, uuid, text, text)', 'public.email_is_service() or', 'public.email_is_service() or public.holds_email_claim(p_outbox_id, p_claim_token) or');
select pg_temp.patch('public.email_mark_failed(uuid, uuid, text, boolean)', 'public.email_is_service() or', 'public.email_is_service() or public.holds_email_claim(p_outbox_id, p_claim_token) or');

-- An owner's own online payment is continued or canceled only in its building, and with two-step like the rest.
select pg_temp.patch('public.attach_online_dues_checkout(uuid, text)', 'and created_by = auth.uid()', 'and created_by = auth.uid() and public.current_person_id(association_id) is not null');
select pg_temp.patch('public.cancel_online_dues_payment(uuid)', 'and created_by = auth.uid()', 'and created_by = auth.uid() and public.current_person_id(association_id) is not null');
