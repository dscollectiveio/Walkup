-- ============================================================================
-- Charges are never posted before their due date.
--
--   1. assessment_schedules.charge_on: the day a required extra reserve
--      contribution is to be charged. Until then it is a scheduled item, not a
--      charge, so it is not owed, not in a balance and not in a bar.
--   2. One-time clean-up: any unpaid charge already posted with a due date in
--      the future (for example a $100 contribution dated Dec 31 posted in
--      November) is reversed in the books and deleted as a charge. The entry and
--      its reversal both stay, so the history is intact. A required
--      contribution goes back to its schedule with charge_on set to the old due
--      date; a regular installment simply reappears as "coming up" from its plan.
--      A charge that already has a payment applied is left alone.
-- ============================================================================

alter table public.assessment_schedules add column charge_on date;

comment on column public.assessment_schedules.charge_on is
  'For a required extra reserve contribution (is_special): the day it is charged to the unit. Null for a voluntary one and for dues plans.';

do $$
declare
  c        record;
  v_today  date := (now() at time zone 'America/Chicago')::date;
  v_entry  public.journal_entries%rowtype;
  v_new    uuid;
  v_sched  uuid;
begin
  for c in
    select ac.*
      from public.assessment_charges ac
     where ac.due_on > v_today
       and ac.journal_entry_id is not null
       and ac.waived_at is null
       and ac.written_off_at is null
       and ac.charge_type in ('assessment', 'special_assessment')
       and not exists (select 1 from public.payment_allocations pa where pa.charge_id = ac.id)
       and not exists (select 1 from public.journal_entries r where r.reverses_entry_id = ac.journal_entry_id)
  loop
    select * into v_entry from public.journal_entries where id = c.journal_entry_id;
    if not found or not v_entry.is_posted then
      continue;
    end if;

    -- The reversal: same date and year as the entry, lines swapped, as reverse_journal_entry does.
    insert into public.journal_entries
      (association_id, fiscal_year_id, entry_date, memo, source, source_id, reverses_entry_id, is_posted, created_by)
    values
      (v_entry.association_id, v_entry.fiscal_year_id, v_entry.entry_date,
       'Reversal: ' || coalesce(v_entry.memo, ''), 'reversal', v_entry.source_id, v_entry.id, false, null)
    returning id into v_new;

    insert into public.journal_lines
      (association_id, journal_entry_id, account_id, fund_id, unit_id, debit, credit, line_memo)
    select association_id, v_new, account_id, fund_id, unit_id, credit, debit, line_memo
      from public.journal_lines where journal_entry_id = v_entry.id;

    update public.journal_entries set is_posted = true, posted_at = now() where id = v_new;

    delete from public.assessment_charges where id = c.id;

    if c.charge_type = 'special_assessment' then
      select id into v_sched from public.assessment_schedules
       where unit_id = c.unit_id and is_special and ends_on is null
       order by starts_on desc limit 1;
      if v_sched is not null then
        update public.assessment_schedules set charge_on = c.due_on where id = v_sched;
      else
        insert into public.assessment_schedules
          (association_id, unit_id, name, frequency, fund_id, allocation_method, starts_on, is_special,
           total_amount, annual_amount, charge_on)
        select c.association_id, c.unit_id, 'Extra reserve contribution', 'annual',
               (select id from public.funds f where f.association_id = c.association_id and f.kind = 'reserve' limit 1),
               'fixed_per_unit', make_date(extract(year from c.due_on)::int, 1, 1), true,
               c.amount, c.amount, c.due_on
         where exists (select 1 from public.funds f where f.association_id = c.association_id and f.kind = 'reserve');
      end if;
    end if;
  end loop;
end $$;
