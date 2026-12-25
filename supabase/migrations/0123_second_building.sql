-- Walkup, migration 0123: one login can belong to more than one building, Part B steps 4 to 6 of
-- docs/specs/multi-building-and-read-only.md (DECISIONS #73). Needs 0122, which keeps the buildings apart.

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if position(p_from in v) = 0 then raise exception '% has changed; update 0123', p_fn; end if;
  execute replace(v, p_from, p_to);
end $$;

-- 1. An invite can add a building to a login that already has one. That login must have finished two-step sign-in.
select pg_temp.patch('public.redeem_invite(text, text)',
$$  if exists (select 1 from public.persons where auth_user_id = v_uid) then
    raise exception 'this account already belongs to a building' using errcode = '23505';
  end if;$$,
$$  if exists (select 1 from public.persons where auth_user_id = v_uid) and not public.session_is_aal2() then
    raise exception 'Finish two-step sign-in, then open this link again.' using errcode = '42501';
  end if;
  if exists (select 1 from public.persons where auth_user_id = v_uid and association_id = v_invite.association_id) then
    raise exception '%', case when v_invite.association_id in (select public.my_building_ids()) then 'You already belong to this building.'
      else 'You were in this building before. Ask a board admin to give you access again.' end using errcode = '23505', hint = 'already_here';
  end if;$$);

-- One link, one person, even when two press Join at once.
select pg_temp.patch('public.redeem_invite(text, text)', 'where token = p_token;', 'where token = p_token for update;');
-- The new building is the one that opens, in this sign-in only.
select pg_temp.patch('public.redeem_invite(text, text)', '  return v_invite.association_id;',
$$  if coalesce(auth.jwt() ->> 'session_id', '') <> '' then
    perform public.choose_building(v_invite.association_id);
  end if;
  return v_invite.association_id;$$);

-- 2. Someone with a building can set up another
-- The part that builds it moves to a function only other functions can call. create_association_and_owner keeps its rule
-- (one building, and only for a login that has none), so a double press at sign-up still makes one.
do $do$
declare
  v text := pg_get_functiondef('public.create_association_and_owner(text, text, text, text, text)'::regprocedure);
  v_check text := $c$  if exists (select 1 from public.persons where auth_user_id = v_uid) then
    raise exception 'this account already belongs to a building'
      using errcode = '23505';
  end if;$c$;
  v_seed text;
  v_body text;
begin
  if position(v_check in v) = 0 or position('FUNCTION public.create_association_and_owner(' in v) = 0 then
    raise exception 'create_association_and_owner has changed; update 0123';
  end if;
  v := replace(replace(v, v_check, ''), 'FUNCTION public.create_association_and_owner(', 'FUNCTION public.make_building(');
  -- The starting funds and accounts check the caller's role in the chosen building, which a new one isn't yet.
  foreach v_seed in array array['seed_default_funds', 'seed_chart_of_accounts'] loop
    v_body := regexp_replace(pg_get_functiondef(('public.' || v_seed || '(uuid)')::regprocedure), 'if not \(public\.has_role_in.*?end if;', '');
    if v_body ~ 'has_role_in' or position('perform public.' || v_seed || '(' in v) = 0 then
      raise exception '% has changed; update 0123', v_seed;
    end if;
    execute replace(v_body, 'FUNCTION public.' || v_seed || '(', 'FUNCTION public.new_building_' || v_seed || '(');
    execute format('revoke all on function public.%I(uuid) from public, anon, authenticated', 'new_building_' || v_seed);
    v := replace(v, 'perform public.' || v_seed || '(', 'perform public.new_building_' || v_seed || '(');
  end loop;
  execute v;
end $do$;
revoke all on function public.make_building(text, text, text, text, text) from public, anon, authenticated;
create or replace function public.create_association_and_owner(p_legal_name text, p_display_name text, p_state_code text, p_full_name text, p_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('create-building:' || auth.uid()::text, 0));
  if exists (select 1 from public.persons where auth_user_id = auth.uid()) then
    raise exception 'this account already belongs to a building' using errcode = '23505';
  end if;
  return public.make_building(p_legal_name, p_display_name, p_state_code, p_full_name, p_email);
end $$;

-- The name, the address and the owner contact are saved together, because the new building isn't the chosen one yet.
create function public.create_another_building(p_display_name text, p_street text, p_city text, p_state text, p_postal text, p_county text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_name  text;
  v_email text;
  v_assoc uuid;
  v_built boolean;
begin
  if v_uid is null or not public.session_is_aal2() then
    raise exception 'Finish two-step sign-in first.' using errcode = '42501';
  end if;
  select p.full_name into v_name from public.persons p
   where p.auth_user_id = v_uid and p.association_id = public.current_building() limit 1;
  if v_name is null then
    raise exception 'Set up your first building first.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_display_name), '') = '' or coalesce(btrim(p_street), '') = '' or coalesce(btrim(p_city), '') = ''
     or p_state is null or p_state !~ '^[A-Z]{2}$' or p_postal is null or p_postal !~ '^\d{5}(-\d{4})?$'
     or length(p_display_name) > 120 or length(p_street) > 200 or length(p_city) > 120 or length(coalesce(p_county, '')) > 120 then
    raise exception 'Check the address and try again.' using errcode = '22023';
  end if;
  -- Two quick presses make one building.
  perform pg_advisory_xact_lock(hashtextextended('create-building:' || v_uid::text, 0));
  if exists (select 1 from public.associations a where a.id in (select public.my_building_ids())
              and lower(btrim(a.street_address)) = lower(btrim(p_street)) and left(a.postal_code, 5) = left(p_postal, 5)) then
    raise exception 'You already have a building at this address.' using errcode = '23505', hint = 'already_here';
  end if;
  select u.email into v_email from auth.users u where u.id = v_uid;
  -- Whoever sets a building up becomes its first admin by their own hand. The list of trial emails misses older buildings.
  select exists (select 1 from public.role_grants g join public.persons p on p.id = g.person_id
                  where p.auth_user_id = v_uid and g.role = 'board_admin' and g.granted_by = v_uid) into v_built;
  v_assoc := public.make_building(null, btrim(p_display_name), p_state, v_name, v_email);
  update public.associations a
     set street_address = btrim(p_street), city = btrim(p_city), postal_code = p_postal, county = nullif(btrim(coalesce(p_county, '')), '')
   where a.id = v_assoc;
  update public.associations a
     set board_contact_name = v_name, board_contact_email = v_email
   where a.id = v_assoc and v_email ~ '^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$' and length(v_name) <= 120;
  if v_built then
    update public.billing_accounts b set trial_ends_at = least(b.trial_ends_at, now()) where b.association_id = v_assoc;
  end if;
  return v_assoc;
end $$;
revoke all on function public.create_another_building(text, text, text, text, text, text) from public, anon;
grant execute on function public.create_another_building(text, text, text, text, text, text) to authenticated;

-- 3. What the switcher lists: the person's own buildings, by name only. `opened_for` is what a tab showing the chosen one
-- sends back with each save (current_building compares it).
create function public.my_buildings()
returns table (id uuid, name text, chosen boolean, opened_for text) language sql stable security definer set search_path = '' as $$
  with c as (
    select public.current_building() as id,
           (select '.' || (extract(epoch from s.chosen_at) * 1000000)::bigint from public.session_buildings s
             where s.session_id = auth.jwt() ->> 'session_id' and s.user_id = auth.uid()) as switch)
  select a.id, a.display_name, a.id = c.id, c.id::text || coalesce(c.switch, '')
    from public.associations a cross join c
    join public.persons p on p.association_id = a.id and p.auth_user_id = auth.uid()
   where public.session_is_aal2() and a.id in (select public.my_building_ids())
   order by p.login_added_at nulls first, a.created_at, a.id
$$;
revoke all on function public.my_buildings() from public, anon;
grant execute on function public.my_buildings() to authenticated;
