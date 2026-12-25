-- ============================================================================
-- Walkup, migration 0119: insurance, people and access (requirements sheet v9, areas 8 and 9). DECISIONS #64 to #68.
-- Nothing is dropped and no saved value is lost: required columns become optional and three date rules change.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. A policy needs an insurer and a renewal date. The rest can come later (2.082).
-- ----------------------------------------------------------------------------
alter table public.insurance_policies alter column effective_from drop not null;
alter table public.insurance_policies alter column annual_premium drop not null;
alter table public.insurance_policies add column coverage_stated boolean not null default true;
comment on column public.insurance_policies.coverage_stated is
  'False while nobody has said what kind of policy this is. coverage holds ''other'' meanwhile and the app shows "Not added yet".';
comment on column public.insurance_policies.effective_from is 'Null means not added yet.';
comment on column public.insurance_policies.annual_premium is 'Null means not added yet. Never shown or added up as zero.';

/* The kind counts as stated once it changes, or once the board fills in the start date on the full form. */
create or replace function public.tg_policy_coverage_stated()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not old.coverage_stated
     and (new.coverage is distinct from old.coverage or (old.effective_from is null and new.effective_from is not null)) then
    new.coverage_stated := true;
  end if;
  return new;
end $$;
revoke all on function public.tg_policy_coverage_stated() from public, anon, authenticated;
create trigger policy_coverage_stated before update on public.insurance_policies
  for each row execute function public.tg_policy_coverage_stated();

/* The setup screen: insurer and renewal date. Runs as the caller, so the table's own rules decide who may save. */
create or replace function public.quick_add_policy(p_association_id uuid, p_carrier text, p_renews_on date, p_client_token uuid)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
begin
  if not public.is_board(p_association_id) then
    raise exception 'Only a board member can save a policy.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_carrier), '') = '' or length(p_carrier) > 200 or p_renews_on is null
     or p_renews_on < current_date - 3650 or p_renews_on > current_date + 3650 then
    raise exception 'Enter the insurer and the renewal date.' using errcode = '22023';
  end if;
  select id into v_id from public.insurance_policies where association_id = p_association_id and client_token = p_client_token;
  if v_id is not null then return v_id; end if;
  insert into public.insurance_policies (association_id, coverage, coverage_stated, carrier_name, effective_to, client_token, updated_by)
  values (p_association_id, 'other', false, btrim(p_carrier), p_renews_on, p_client_token, auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.quick_add_policy(uuid, text, date, uuid) from public, anon;
grant execute on function public.quick_add_policy(uuid, text, date, uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Invites: 14 days for owners, 7 for everyone else (1.033, 2.036, 6.016)
-- ----------------------------------------------------------------------------
alter table public.invites alter column expires_at set default now() + interval '14 days';

create or replace function public.tg_invite_staff_rules()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.role <> 'owner' then
    if new.email is null or btrim(new.email) = '' or position('@' in new.email) < 2 then
      raise exception 'an invite for anyone but an owner needs the email address it is for'
        using errcode = 'check_violation';
    end if;
    if tg_op = 'INSERT' then
      new.expires_at := least(new.expires_at, now() + interval '7 days');
    end if;
  end if;
  return new;
end $$;

/* What the join page may show the person it is for: their own name, once they are signed in with the invited email. */
create or replace function public.my_invite(p_token text)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('full_name', p.full_name)
    from public.invites i
    join public.persons p on p.id = i.person_id and p.association_id = i.association_id
    join auth.users u on u.id = auth.uid()
   where i.token = p_token and i.redeemed_at is null and i.expires_at > now()
     and coalesce(btrim(p.email), '') <> '' and lower(btrim(p.email)) = lower(btrim(u.email))
$$;
revoke all on function public.my_invite(text) from public, anon;
grant execute on function public.my_invite(text) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. No end date for helpers who can only look (1.038, 6.014): attorney and observer. A property manager can make changes
--    and an accountant can add documents, so both keep theirs.
-- ----------------------------------------------------------------------------
alter table public.role_grants drop constraint role_grants_outside_role_ends;
alter table public.role_grants
  add constraint role_grants_outside_role_ends check (role <> 'property_manager' or expires_on is not null);

update public.role_grants set expires_on = null
 where role in ('attorney', 'observer') and revoked_at is null and expires_on >= current_date;

do $do$
declare
  v_def text := pg_get_functiondef('public.redeem_invite(text, text)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, $q$v_invite.role in ('accountant', 'property_manager', 'attorney', 'observer')$q$,
                          $q$v_invite.role in ('accountant', 'property_manager')$q$);
  if v_new = v_def then raise exception 'redeem_invite has changed; update 0119'; end if;
  execute v_new;
end $do$;

-- ----------------------------------------------------------------------------
-- 4. A board position needs no term end (6.012)
-- ----------------------------------------------------------------------------
do $do$
declare
  v_def text := pg_get_functiondef('public.change_board_position(uuid, text, uuid, date, boolean)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, 'coalesce(p_term_end, current_date + 730)', 'p_term_end');
  if v_new = v_def then raise exception 'change_board_position has changed; update 0119'; end if;
  execute v_new;
end $do$;

-- ----------------------------------------------------------------------------
-- 5. Move out: ends a person's ownership and access in one step (6.018). Nothing is deleted.
-- ----------------------------------------------------------------------------
create or replace function public.move_out_person(p_person_id uuid, p_last_day date)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.persons%rowtype;
begin
  select * into p from public.persons where id = p_person_id for update;
  if not found or not public.has_role_in(p.association_id, array['board_admin']::public.app_role[]) then
    raise exception 'Only a board admin can do this.' using errcode = '42501';
  end if;
  if p.auth_user_id = auth.uid() then
    raise exception 'You can''t move yourself out. Ask another board admin.' using errcode = '22023';
  end if;
  if p_last_day is null or p_last_day > current_date or p_last_day < current_date - 3650 then
    raise exception 'Enter the last day they owned the unit. It can''t be in the future.' using errcode = '22023';
  end if;
  if exists (select 1 from public.unit_owners uo where uo.person_id = p.id
              and (uo.effective_to is null or uo.effective_to > p_last_day) and uo.effective_from > p_last_day) then
    raise exception 'That is before they became the owner. Check the date.' using errcode = '22023';
  end if;
  update public.unit_owners set effective_to = p_last_day
   where person_id = p.id and (effective_to is null or effective_to > p_last_day);
  update public.board_positions set ended_at = greatest(current_date, term_start) where person_id = p.id and ended_at is null;
  -- The rule that keeps one board admin who can sign in still applies here.
  update public.role_grants set revoked_at = now(), revoked_by = auth.uid() where person_id = p.id and revoked_at is null;
end $$;
revoke all on function public.move_out_person(uuid, date) from public, anon;
grant execute on function public.move_out_person(uuid, date) to authenticated;
