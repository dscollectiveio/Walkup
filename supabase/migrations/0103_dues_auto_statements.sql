-- ============================================================================
-- Monthly owner statements by email (Automations card, "Email each owner a
-- statement on the 1st").
--
-- A board admin turns it on; on the 1st of each month the daily email job
-- queues last month's statement for every unit's contact person, and the
-- existing sender emails it with the PDF attached. It is a standing rule, so it
-- carries the same safeguards as the reminder rules (0055):
--   * runs only while email sending is on and not suspended;
--   * stops if the admin who switched it on no longer holds a board_admin grant;
--   * can be paused;
--   * every recipient goes through email_skip_reason (opt-outs, bounces, daily
--     limits, one-email-a-week rules);
--   * runs once per month: last_period_end records the month already sent, and
--     switching it on starts from the NEXT 1st, never a catch-up send.
-- The statement PDF is built by the job itself. It has no signed-in person, so
-- email_statement_pdf_data (service role only) hands it the same figures
-- unit_statement / unit_statement_summary give a signed-in reader.
-- ============================================================================

create table public.statement_rules (
  id              uuid primary key default gen_random_uuid(),
  association_id  uuid not null unique references public.associations(id) on delete restrict,
  enabled         boolean not null default false,
  paused_at       timestamptz,
  enabled_by      uuid references auth.users(id),
  enabled_at      timestamptz,
  -- The last day of the last month already sent (or skipped past on switch-on).
  last_period_end date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (not enabled or enabled_at is not null)
);

comment on table public.statement_rules is
  'The standing rule behind "Email each owner a statement on the 1st". One row per association. Written only by dues_set_auto_statements and the job.';

alter table public.statement_rules enable row level security;

create policy statement_rules_select on public.statement_rules
  for select to authenticated
  using (public.can_read_financials(association_id));

revoke insert, update, delete on public.statement_rules from authenticated, anon;

create trigger audit_statement_rules
  after insert or update or delete on public.statement_rules
  for each row execute function public.tg_audit();

-- A batch may now come from a statement rule instead of a reminder rule.
alter table public.email_batches add column statement_rule_id uuid references public.statement_rules(id) on delete restrict;

do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.email_batches'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) like '%source%rule_id%'
  loop
    execute format('alter table public.email_batches drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.email_batches
  add constraint email_batches_rule_source
  check (source = 'manual' or rule_id is not null or statement_rule_id is not null);

-- ----------------------------------------------------------------------------
-- Switch it on or off (board admin). Switching on never sends a back-dated month.
-- ----------------------------------------------------------------------------
create or replace function public.dues_set_auto_statements(p_association_id uuid, p_enabled boolean, p_today date)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_prev_end date := (date_trunc('month', p_today) - interval '1 day')::date;
begin
  if not public.has_role_in(p_association_id, array['board_admin']::public.app_role[]) then
    raise exception 'Only a board admin can change automatic statements.' using errcode = '42501';
  end if;
  if p_enabled and not exists (
       select 1 from public.email_settings s
        where s.association_id = p_association_id and s.sending_enabled and s.suspended_at is null) then
    raise exception 'Turn on email sending before switching on automatic statements.' using errcode = '22023', hint = 'sending_off';
  end if;

  insert into public.statement_rules (association_id, enabled, enabled_by, enabled_at, last_period_end)
  values (p_association_id, p_enabled, case when p_enabled then auth.uid() end, case when p_enabled then now() end,
          case when p_enabled then v_prev_end end)
  on conflict (association_id) do update set
    enabled = excluded.enabled,
    enabled_by = case when excluded.enabled then auth.uid() else statement_rules.enabled_by end,
    enabled_at = case when excluded.enabled then now() else statement_rules.enabled_at end,
    paused_at = case when excluded.enabled then null else statement_rules.paused_at end,
    -- Turning it on while already on keeps the record of what was sent; off then on starts from the next 1st.
    last_period_end = case when excluded.enabled and not statement_rules.enabled then v_prev_end
                           else statement_rules.last_period_end end,
    updated_at = now();
end $$;

revoke all on function public.dues_set_auto_statements(uuid, boolean, date) from public, anon;
grant execute on function public.dues_set_auto_statements(uuid, boolean, date) to authenticated;

-- ----------------------------------------------------------------------------
-- The daily run. Queues last month's statements on or after the 1st, once.
-- ----------------------------------------------------------------------------
create or replace function public.email_run_statement_rule(p_today date)
returns table (association_id uuid, batch_id uuid, queued integer)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  rl       record;
  c        record;
  v_from   date;
  v_to     date;
  v_batch  uuid;
  v_n      integer;
  v_id     uuid;
  v_skip   text;
  v_facts  jsonb;
begin
  if not public.email_is_service() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  v_to := (date_trunc('month', p_today) - interval '1 day')::date;
  v_from := date_trunc('month', v_to)::date;

  for rl in
    select r.* from public.statement_rules r
      join public.email_settings s on s.association_id = r.association_id
     where r.enabled and r.paused_at is null and s.sending_enabled and s.suspended_at is null
       and (r.last_period_end is null or r.last_period_end < v_to)
       and exists (
         select 1 from public.role_grants g join public.persons gp on gp.id = g.person_id
          where gp.auth_user_id = r.enabled_by and g.association_id = r.association_id
            and g.role = 'board_admin' and g.revoked_at is null
            and (g.expires_on is null or g.expires_on >= p_today))
  loop
    v_batch := null; v_n := 0;

    for c in
      select p.id as person_id, lower(p.email) as email, p.full_name,
             array_agg(distinct uo.unit_id) as unit_ids
        from public.unit_owners uo
        join public.persons p on p.id = public.email_contact_person(uo.unit_id, uo.person_id)
       where uo.association_id = rl.association_id and uo.effective_from <= p_today
         and (uo.effective_to is null or uo.effective_to >= p_today)
       group by p.id, p.email, p.full_name
    loop
      v_skip := public.email_skip_reason(rl.association_id, c.person_id, c.email, 'statement');
      if v_skip is not null then continue; end if;
      if v_batch is null then
        insert into public.email_batches
          (association_id, kind, source, statement_rule_id, status, period_start, period_end, created_by, approved_by, approved_at)
        values (rl.association_id, 'statement', 'rule', rl.id, 'approved', v_from, v_to, rl.enabled_by, rl.enabled_by, now())
        returning id into v_batch;
      end if;
      select jsonb_build_object('units', jsonb_agg(public.email_statement_facts(x, v_from, v_to)))
        into v_facts from unnest(c.unit_ids) x;
      perform public.email_ensure_preferences(c.person_id);
      v_id := gen_random_uuid();
      insert into public.email_outbox
        (id, association_id, batch_id, kind, person_id, unit_ids, to_email, to_name, facts,
         template_key, status, queued_at, idempotency_key)
      values
        (v_id, rl.association_id, v_batch, 'statement', c.person_id, c.unit_ids, c.email, left(c.full_name, 120),
         v_facts, 'statement', 'queued', now(), 'wk-' || v_id::text);
      perform public.email_log_event(rl.association_id, v_id, c.person_id, c.email, 'statement', 'queued', 'rule statement_monthly');
      v_n := v_n + 1;
    end loop;

    update public.statement_rules set last_period_end = v_to, updated_at = now() where id = rl.id;
    if v_batch is not null then
      association_id := rl.association_id; batch_id := v_batch; queued := v_n;
      return next;
    end if;
  end loop;
end $$;

revoke all on function public.email_run_statement_rule(date) from public, anon, authenticated;
grant execute on function public.email_run_statement_rule(date) to service_role;

-- ----------------------------------------------------------------------------
-- What the PDF needs, for the job (service role only; no signed-in reader).
-- ----------------------------------------------------------------------------
create or replace function public.email_statement_pdf_data(p_unit_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_assoc uuid;
  v_sum   record;
begin
  if not public.email_is_service() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select association_id into v_assoc from public.units where id = p_unit_id;
  if v_assoc is null then
    return null;
  end if;
  select * into v_sum from public.unit_position_core(p_unit_id, p_to);
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'association_name', (select coalesce(nullif(a.display_name, ''), a.legal_name) from public.associations a where a.id = v_assoc),
    'unit_label', v_sum.unit_label,
    'position', jsonb_build_object('owed', v_sum.owed, 'overdue', v_sum.overdue, 'credit', v_sum.credit, 'net', v_sum.net),
    'owners', coalesce((
      select jsonb_agg(p.full_name order by uo.effective_from)
        from public.unit_owners uo join public.persons p on p.id = uo.person_id
       where uo.unit_id = p_unit_id and (uo.effective_to is null or uo.effective_to >= public.email_today())), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.seq) from public.unit_statement_core(p_unit_id, p_from, p_to) s), '[]'::jsonb));
end $$;

revoke all on function public.email_statement_pdf_data(uuid, date, date) from public, anon, authenticated;
grant execute on function public.email_statement_pdf_data(uuid, date, date) to service_role;

-- ----------------------------------------------------------------------------
-- Turning email sending off switches the statement rule off too, the same way
-- it switches every reminder rule off (0055), so the Automations card never
-- shows a rule as on that cannot run.
-- ----------------------------------------------------------------------------
create or replace function public.tg_statement_rule_follows_sending()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.sending_enabled and not new.sending_enabled then
    update public.statement_rules set enabled = false, updated_at = now() where association_id = new.association_id and enabled;
  end if;
  return null;
end $$;

revoke all on function public.tg_statement_rule_follows_sending() from public, anon, authenticated;

create trigger statement_rule_follows_sending
  after update of sending_enabled on public.email_settings
  for each row execute function public.tg_statement_rule_follows_sending();
