-- ============================================================================
-- Automatic dues charging (Automations card, "Charge dues automatically on the
-- due day").
--
-- A board admin turns it on; from then on a daily job posts each plan's
-- installment on its due day. Every charge is logged and can be undone the
-- same day by a board member.
--
-- Decisions (conservative on purpose, because this writes the ledger unattended):
--   * Only installments due ON OR AFTER the day it was switched on are charged
--     automatically. Older uncharged installments stay in "Needs you" for a
--     person to catch up, so turning the switch on never posts a pile of
--     back charges by surprise.
--   * An undone charge is never re-charged by the job (its log row stays), so
--     "Undo" means the board decided against it; it returns to "Needs you".
--   * The job is a single SECURITY DEFINER function callable only by the
--     service role, and it posts the same balanced entry record_assessment_charge
--     does (debit 1200, credit 4000, source 'assessment'). It never reads or
--     writes anything else. It has no signed-in person, so created_by is null.
-- ============================================================================

alter table public.associations
  add column dues_auto_charge boolean not null default false,
  add column dues_auto_charge_since date;

comment on column public.associations.dues_auto_charge is
  'When true, the daily job charges each plan installment on its due day. Off by default.';
comment on column public.associations.dues_auto_charge_since is
  'The day auto-charge was switched on. Installments due before this are never charged automatically.';

create table public.dues_auto_charge_log (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations(id) on delete restrict,
  schedule_id    uuid not null references public.assessment_schedules(id) on delete restrict,
  unit_id        uuid not null references public.units(id) on delete restrict,
  period_start   date not null,
  due_on         date not null,
  amount         numeric(14,2) not null check (amount > 0),
  -- No foreign key: an undone charge row is deleted, the log row stays.
  charge_id      uuid,
  entry_id       uuid references public.journal_entries(id) on delete restrict,
  charged_on     date not null,
  undone_at      timestamptz,
  undone_by      uuid references auth.users(id),
  created_at     timestamptz not null default now(),
  unique (schedule_id, period_start)
);

comment on table public.dues_auto_charge_log is
  'One row per installment the daily job charged. An undone row stays so the job never charges that installment again.';

create index on public.dues_auto_charge_log (association_id, charged_on);

alter table public.dues_auto_charge_log enable row level security;

create policy dues_auto_charge_log_select on public.dues_auto_charge_log
  for select to authenticated
  using (public.can_read_financials(association_id));

-- Written only by the functions below.
revoke insert, update, delete on public.dues_auto_charge_log from authenticated, anon;

-- ----------------------------------------------------------------------------
-- Switch it on or off (board admin).
-- ----------------------------------------------------------------------------
create or replace function public.dues_set_auto_charge(p_association_id uuid, p_enabled boolean, p_today date)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_role_in(p_association_id, array['board_admin']::public.app_role[]) then
    raise exception 'Only a board admin can change automatic charging.' using errcode = '42501';
  end if;
  update public.associations
     set dues_auto_charge = p_enabled,
         dues_auto_charge_since = case when p_enabled and not dues_auto_charge then p_today
                                       when p_enabled then dues_auto_charge_since
                                       else dues_auto_charge_since end
   where id = p_association_id;
end $$;

revoke all on function public.dues_set_auto_charge(uuid, boolean, date) from public, anon;
grant execute on function public.dues_set_auto_charge(uuid, boolean, date) to authenticated;

-- ----------------------------------------------------------------------------
-- The daily job. Returns one row per association that charged anything.
-- ----------------------------------------------------------------------------
create or replace function public.dues_run_auto_charge(p_today date)
returns table (association_id uuid, charged integer, skipped integer)
language plpgsql security definer set search_path = ''
as $$
declare
  a        record;
  p        record;
  v_ar     uuid;
  v_income uuid;
  v_fy     uuid;
  v_step   integer;
  v_start  date;
  v_due    date;
  v_entry  uuid;
  v_charge uuid;
  v_label  text;
  v_n      integer;
  v_skip   integer;
begin
  -- Two overlapping runs would both see an installment as uncharged.
  if not pg_try_advisory_xact_lock(hashtext('dues_run_auto_charge')) then
    return;
  end if;

  for a in
    select x.id, x.dues_due_day, x.dues_auto_charge_since
      from public.associations x
     where x.dues_auto_charge and x.dues_auto_charge_since is not null
  loop
    select id into v_ar from public.accounts
     where accounts.association_id = a.id and code = '1200' and is_active limit 1;
    select id into v_income from public.accounts
     where accounts.association_id = a.id and code = '4000' and is_active limit 1;
    if v_ar is null or v_income is null then
      continue;
    end if;

    v_n := 0;
    v_skip := 0;

    for p in
      select s.id, s.unit_id, s.frequency::text as frequency, s.total_amount, s.fund_id, s.starts_on, s.ends_on
        from public.assessment_schedules s
       where s.association_id = a.id
         and s.unit_id is not null
         and not s.is_special
         and s.total_amount is not null and s.total_amount > 0
         and (s.ends_on is null or s.ends_on >= p_today)
    loop
      -- Every period start from the plan's first whole period through today (mirrors
      -- periodStartsThrough in src/lib/dues/installments.ts).
      if p.frequency = 'one_time' then
        v_start := p.starts_on;
        v_step := 0;
      else
        v_step := case p.frequency when 'monthly' then 1 when 'quarterly' then 3 else 12 end;
        v_start := make_date(
          extract(year from p.starts_on)::int,
          case when p.frequency = 'annual' then 1
               else ((extract(month from p.starts_on)::int - 1) / v_step) * v_step + 1 end,
          1);
        if v_start < p.starts_on then
          v_start := (v_start + make_interval(months => v_step))::date;
        end if;
      end if;

      loop
        exit when v_start > p_today or (p.ends_on is not null and v_start > p.ends_on);

        v_due := case when p.frequency = 'one_time' then v_start
                      else make_date(extract(year from v_start)::int, extract(month from v_start)::int,
                                     least(28, greatest(1, a.dues_due_day))) end;

        if v_due <= p_today and v_due >= a.dues_auto_charge_since
           and not exists (select 1 from public.assessment_charges c
                            where c.schedule_id = p.id and c.period_start = v_start)
           and not exists (select 1 from public.dues_auto_charge_log l
                            where l.schedule_id = p.id and l.period_start = v_start)
        then
          select id into v_fy from public.fiscal_years f
           where f.association_id = a.id and f.starts_on <= v_start and f.ends_on >= v_start and f.status <> 'closed' limit 1;
          if v_fy is null then
            v_skip := v_skip + 1;
          else
            v_label := 'Dues · ' || case p.frequency
              when 'monthly'   then to_char(v_start, 'FMMonth YYYY')
              when 'quarterly' then 'Q' || extract(quarter from v_start)::int || ' ' || extract(year from v_start)::int
              when 'annual'    then extract(year from v_start)::int::text
              else to_char(v_start, 'Mon FMDD, YYYY') end;

            insert into public.journal_entries
              (association_id, fiscal_year_id, entry_date, memo, source, is_posted, created_by)
            values (a.id, v_fy, v_due, v_label, 'assessment', false, null)
            returning id into v_entry;

            insert into public.journal_lines
              (association_id, journal_entry_id, account_id, fund_id, unit_id, debit, credit)
            values
              (a.id, v_entry, v_ar,     p.fund_id, p.unit_id, p.total_amount, 0),
              (a.id, v_entry, v_income, p.fund_id, p.unit_id, 0, p.total_amount);

            update public.journal_entries set is_posted = true, posted_at = now() where id = v_entry;

            insert into public.assessment_charges
              (association_id, schedule_id, unit_id, charge_type, period_start, due_on, amount, journal_entry_id)
            values (a.id, p.id, p.unit_id, 'assessment', v_start, v_due, p.total_amount, v_entry)
            returning id into v_charge;

            insert into public.dues_auto_charge_log
              (association_id, schedule_id, unit_id, period_start, due_on, amount, charge_id, entry_id, charged_on)
            values (a.id, p.id, p.unit_id, v_start, v_due, p.total_amount, v_charge, v_entry, p_today);

            v_n := v_n + 1;
          end if;
        end if;

        exit when v_step = 0;
        v_start := (v_start + make_interval(months => v_step))::date;
      end loop;
    end loop;

    if v_n > 0 or v_skip > 0 then
      association_id := a.id;
      charged := v_n;
      skipped := v_skip;
      return next;
    end if;
  end loop;
end $$;

revoke all on function public.dues_run_auto_charge(date) from public, anon, authenticated;
grant execute on function public.dues_run_auto_charge(date) to service_role;

-- ----------------------------------------------------------------------------
-- Undo an automatic charge, same day only (board).
-- ----------------------------------------------------------------------------
create or replace function public.dues_undo_auto_charge(p_log_id uuid, p_today date)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  l public.dues_auto_charge_log%rowtype;
begin
  select * into l from public.dues_auto_charge_log where id = p_log_id for update;
  if not found then
    raise exception 'That automatic charge was not found.' using errcode = '22023';
  end if;
  if not public.is_board(l.association_id) then
    raise exception 'Only a board member can undo a charge.' using errcode = '42501';
  end if;
  if l.undone_at is not null then
    raise exception 'That charge was already undone.' using errcode = '22023';
  end if;
  if l.charged_on <> p_today then
    raise exception 'Automatic charges can only be undone the day they are made.' using errcode = '22023';
  end if;
  if exists (select 1 from public.payment_allocations pa where pa.charge_id = l.charge_id) then
    raise exception 'A payment has already been applied to this charge, so it cannot be undone.' using errcode = '22023';
  end if;

  perform public.reverse_journal_entry(l.entry_id);
  delete from public.assessment_charges where id = l.charge_id;
  update public.dues_auto_charge_log set undone_at = now(), undone_by = auth.uid() where id = l.id;
end $$;

revoke all on function public.dues_undo_auto_charge(uuid, date) from public, anon;
grant execute on function public.dues_undo_auto_charge(uuid, date) to authenticated;
