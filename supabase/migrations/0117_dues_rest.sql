-- 0117: Dues, the rest of area 4 (DECISIONS #62).
--
-- 2.042 what each unit already owed, credits included   3.002, 3.008 missing funds, accounts and years are created
-- 3.011 a higher cap on waiting payment reports          3.016 undo an automatic charge after the day it was made
-- 3.022 a note may link to Walkup or name the board      3.037 an owner may pay part of the balance online
-- 3.038 exact Stripe payouts are recorded by themselves  3.039 people can fix the spelling of their own name

create or replace function pg_temp.patch(p_fn regprocedure, p_pairs text[])
returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. array_length(p_pairs, 1) loop
    if position(p_pairs[i][1] in v) = 0 then raise exception 'patch % of % not found', i, p_fn; end if;
    v := replace(v, p_pairs[i][1], p_pairs[i][2]);
  end loop;
  execute v;
end $$;

-- ----------------------------------------------------------------------------
-- 1. The books dues need (3.002, 3.008)
-- ----------------------------------------------------------------------------
-- Adds only what is missing. An account the board switched off stays off. Returns the fiscal year covering p_date.
create function public.prepare_dues_books(p_association_id uuid, p_date date default current_date)
returns uuid language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_board(p_association_id) then
    raise exception 'only a board member can do that' using errcode = '42501';
  end if;
  -- A mistyped year would otherwise open a year nobody has books for.
  if p_date is null or p_date < current_date - 1100 or p_date > current_date + 400 then
    raise exception 'Check the date. It should be within the last three years.' using errcode = '22023', hint = 'date_bad';
  end if;
  perform 1 from public.associations where id = p_association_id for update;
  if not exists (select 1 from public.funds f where f.association_id = p_association_id and f.kind = 'operating') then
    insert into public.funds (association_id, name, kind, is_restricted) values (p_association_id, 'Operating', 'operating', false);
  end if;
  if not exists (select 1 from public.funds f where f.association_id = p_association_id and f.kind = 'reserve') then
    insert into public.funds (association_id, name, kind, is_restricted) values (p_association_id, 'Reserve', 'reserve', true);
  end if;
  -- As seed_chart_of_accounts (0093) makes them.
  insert into public.accounts (association_id, code, name, type, is_cash_account, is_exempt_function_income, is_exempt_expenditure)
  select p_association_id, v.code, v.name, v.type::public.account_type, v.cash, v.inc, v.exp
    from (values
      ('1000', 'Operating Cash',         'asset',   true,  null::boolean, false),
      ('1010', 'Reserve Cash',           'asset',   true,  null,          false),
      ('1200', 'Assessments Receivable', 'asset',   false, null,          false),
      ('3000', 'Operating Fund Balance', 'equity',  false, null,          null),
      ('4000', 'Regular Assessments',    'income',  false, true,          null),
      ('4010', 'Special Assessments',    'income',  false, true,          null),
      ('4020', 'Late Fees',              'income',  false, true,          null),
      ('5060', 'Bank & Merchant Fees',   'expense', false, null,          true)
    ) as v(code, name, type, cash, inc, exp)
   where not exists (select 1 from public.accounts a where a.association_id = p_association_id and a.code = v.code);
  return public.ensure_fiscal_year(p_association_id, p_date);
end $$;
revoke all on function public.prepare_dues_books(uuid, date) from public, anon;
grant execute on function public.prepare_dues_books(uuid, date) to authenticated;

select pg_temp.patch('public.set_unit_dues(uuid,jsonb)', array[array[
  $p$  select f.id into v_fund from public.funds f$p$,
  $p$  perform public.prepare_dues_books(p_association_id);
  select f.id into v_fund from public.funds f$p$]]);

-- ----------------------------------------------------------------------------
-- 2. What each unit already owed (2.042)
-- ----------------------------------------------------------------------------
-- The same records the "unit balances" import makes: money owed is a charge called "Balance carried forward", so a balance
-- entered here and one imported are one thing, never two. A credit is a payment nothing has used yet; its other side is the
-- fund balance, because the cash itself is already inside the bank's starting balance.
create function public.unit_starting_balances(p_association_id uuid)
returns table (unit_id uuid, amount numeric, as_of date, locked boolean)
language sql stable security definer set search_path = ''
as $$
  select x.unit_id, sum(x.amount)::numeric(14,2), min(x.as_of), bool_or(x.used) or count(*) > 1
    from (
      select c.unit_id, c.amount, c.due_on as as_of,
             c.waived_at is not null or c.written_off_at is not null
               or exists (select 1 from public.payment_allocations pa where pa.charge_id = c.id)
               or exists (select 1 from public.import_rows r where r.created_id = c.id)
               or exists (select 1 from public.fiscal_years y where y.id = e.fiscal_year_id and y.status = 'closed') as used
        from public.assessment_charges c join public.journal_entries e on e.id = c.journal_entry_id
       where c.association_id = p_association_id and c.charge_type = 'other' and e.memo = 'Balance carried forward'
      union all
      select p.unit_id, -p.amount, p.received_on,
             exists (select 1 from public.payment_allocations pa where pa.payment_id = p.id)
               or exists (select 1 from public.fiscal_years y where y.id = e.fiscal_year_id and y.status = 'closed')
        from public.payments p join public.journal_entries e on e.id = p.journal_entry_id
       where p.association_id = p_association_id and p.reference = 'Balance carried forward' and e.memo = 'Credit carried forward'
    ) x
   where public.can_read_financials(p_association_id)
   group by x.unit_id
$$;
revoke all on function public.unit_starting_balances(uuid) from public, anon;
grant execute on function public.unit_starting_balances(uuid) to authenticated;

-- p_balances: [{"unit_id", "amount"}]. Above zero is owed, below zero is a credit, zero takes a saved balance away. A unit not
-- listed is left alone, and so is one whose balance and date have not changed. All of them are saved, or none.
create function public.set_unit_balances(p_association_id uuid, p_as_of date, p_balances jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  b         jsonb;
  v_unit    record;
  v_old     record;
  v_row     record;
  v_amount  numeric(14,2);
  v_fy      uuid;
  v_fund    uuid;
  v_ar      uuid;
  v_income  uuid;
  v_equity  uuid;
  v_entry   uuid;
  v_changed integer := 0;
begin
  if not public.has_duty(p_association_id, 'books') then
    raise exception 'not authorized to enter balances for this association' using errcode = '42501';
  end if;
  if p_balances is null or jsonb_typeof(p_balances) <> 'array' or jsonb_array_length(p_balances) not between 1 and 500
     or (select count(distinct x ->> 'unit_id') from jsonb_array_elements(p_balances) x) <> jsonb_array_length(p_balances) then
    raise exception 'enter what each unit owed' using errcode = '22023', hint = 'no_amounts';
  end if;
  if p_as_of is null or p_as_of > current_date then
    raise exception 'choose a date that is not in the future' using errcode = '22023', hint = 'date_bad';
  end if;
  v_fy := public.prepare_dues_books(p_association_id, p_as_of);
  select f.id into v_fund from public.funds f where f.association_id = p_association_id and f.kind = 'operating' order by f.id limit 1;
  select a.id into v_ar from public.accounts a where a.association_id = p_association_id and a.code = '1200' and a.is_active;
  select a.id into v_income from public.accounts a where a.association_id = p_association_id and a.code = '4000' and a.is_active;
  select a.id into v_equity from public.accounts a where a.association_id = p_association_id and a.code = '3000' and a.is_active;
  if v_ar is null or v_income is null or v_equity is null then
    raise exception 'an account dues need is switched off' using errcode = '22023', hint = 'account_off';
  end if;

  for b in select value from jsonb_array_elements(p_balances) loop
    select u.id, u.label into v_unit from public.units u where u.id = (b ->> 'unit_id')::uuid and u.association_id = p_association_id;
    if not found then
      raise exception 'that unit is not in this building' using errcode = '42501';
    end if;
    if coalesce(b ->> 'amount', '') !~ '^-?[0-9]{1,8}(\.[0-9]{1,2})?$' then
      raise exception 'enter an amount for %', v_unit.label using errcode = '22023', hint = 'amount_bad';
    end if;
    v_amount := (b ->> 'amount')::numeric;

    select s.amount, s.as_of, s.locked into v_old from public.unit_starting_balances(p_association_id) s where s.unit_id = v_unit.id;
    if found then
      continue when v_old.amount = v_amount and (v_old.as_of = p_as_of or v_old.locked);
      if v_old.locked then
        raise exception '%', v_unit.label using errcode = '22023', hint = 'in_use';
      end if;
    end if;
    -- Dues Walkup already charged by this date would be counted twice.
    if v_amount <> 0 and exists (select 1 from public.assessment_charges c
                                  where c.unit_id = v_unit.id and c.charge_type = 'assessment' and c.due_on <= p_as_of
                                    and c.waived_at is null and c.written_off_at is null) then
      raise exception '%', v_unit.label using errcode = '22023', hint = 'after_dues';
    end if;

    for v_row in
      select c.id as charge_id, null::uuid as payment_id, c.journal_entry_id as entry_id
        from public.assessment_charges c join public.journal_entries e on e.id = c.journal_entry_id
       where c.unit_id = v_unit.id and c.charge_type = 'other' and e.memo = 'Balance carried forward'
      union all
      select null, p.id, p.journal_entry_id
        from public.payments p join public.journal_entries e on e.id = p.journal_entry_id
       where p.unit_id = v_unit.id and p.reference = 'Balance carried forward' and e.memo = 'Credit carried forward'
    loop
      perform public.reverse_journal_entry(v_row.entry_id);
      delete from public.assessment_charges where id = v_row.charge_id;
      delete from public.payments where id = v_row.payment_id;
    end loop;

    if v_amount > 0 then
      perform public.record_assessment_charge(p_association_id, v_fy, v_unit.id, 'other', p_as_of, p_as_of, v_amount,
                                              v_fund, v_ar, v_income, null, 'Balance carried forward');
    elsif v_amount < 0 then
      v_entry := public.post_journal_entry(p_association_id, v_fy, p_as_of, 'Credit carried forward', 'manual', jsonb_build_array(
        jsonb_build_object('account_id', v_equity, 'fund_id', v_fund, 'debit', -v_amount),
        jsonb_build_object('account_id', v_ar, 'fund_id', v_fund, 'unit_id', v_unit.id, 'credit', -v_amount)));
      insert into public.payments (association_id, unit_id, received_on, amount, method, reference, fund_id, journal_entry_id)
      values (p_association_id, v_unit.id, p_as_of, -v_amount, null, 'Balance carried forward', v_fund, v_entry);
    end if;
    v_changed := v_changed + 1;
  end loop;
  return v_changed;
end $$;
revoke all on function public.set_unit_balances(uuid, date, jsonb) from public, anon;
grant execute on function public.set_unit_balances(uuid, date, jsonb) to authenticated;

-- A unit's credit is not the building's opening balance, so it must not stop the bank's starting balance (0115) from being entered.
select pg_temp.patch('public.has_other_opening(uuid)', array[array[
  $p$and not exists (select 1 from public.starting_balances s where s.entry_id = e.id)$p$,
  $p$and not exists (select 1 from public.starting_balances s where s.entry_id = e.id)
       and not exists (select 1 from public.payments p where p.journal_entry_id = e.id)$p$]]);

-- ----------------------------------------------------------------------------
-- 3. Waiting payment reports (3.011): still a cap, so the form can't bury the treasurer, but one nobody meets by accident
-- ----------------------------------------------------------------------------
create or replace function public.tg_dues_report_pending_cap()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.dues_payment_reports r
       where r.unit_id = new.unit_id and r.status = 'pending') >= 50 then
    raise exception 'there are already fifty reports waiting for this unit' using errcode = '53400', hint = 'report_cap';
  end if;
  return new;
end $$;

-- ----------------------------------------------------------------------------
-- 4. Undo an automatic charge on any day, while nothing depends on it (3.016)
-- ----------------------------------------------------------------------------
select pg_temp.patch('public.dues_undo_auto_charge(uuid,date)', array[array[
  $p$  if l.charged_on <> p_today then
    raise exception 'Automatic charges can only be undone the day they are made.' using errcode = '22023';
  end if;$p$,
  $p$  if exists (select 1 from public.assessment_charges c
              where c.id = l.charge_id and (c.waived_at is not null or c.written_off_at is not null)) then
    raise exception 'This charge was already waived or written off, so there is nothing to undo.' using errcode = '22023';
  end if;
  if exists (select 1 from public.assessment_charges c
              where c.unit_id = l.unit_id and c.charge_type = 'late_fee' and c.period_start = l.period_start
                and c.waived_at is null and c.written_off_at is null) then
    raise exception 'A late fee was added because of this charge, so it cannot be undone.' using errcode = '22023';
  end if;
  if exists (select 1 from public.journal_entries e join public.fiscal_years y on y.id = e.fiscal_year_id
              where e.id = l.entry_id and y.status = 'closed') then
    raise exception 'The books for that year are closed, so this charge cannot be undone.' using errcode = '22023';
  end if;$p$]]);

-- ----------------------------------------------------------------------------
-- 5. Notes in emails (3.022): links to Walkup and the building's own contact address, nothing else
-- ----------------------------------------------------------------------------
-- Every word with a link or an address in it must be exactly one of those two. No "?" part, so a link can't hide another one.
create function public.board_note_allowed(p_association_id uuid, p_note text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from (select btrim(t, '.,;:!?()"''') as w from regexp_split_to_table(coalesce(p_note, ''), '\s+') t) x
     where x.w ~* '(://|www\.|@)'
       and x.w !~* '^(https://)?(www\.)?walkuphoa\.com(/[a-z0-9/_-]*)?$'
       and lower(x.w) is distinct from (select lower(btrim(a.board_contact_email)) from public.associations a where a.id = p_association_id))
$$;
revoke all on function public.board_note_allowed(uuid, text) from public, anon, authenticated;

create function public.tg_email_outbox_note()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.board_note_allowed(new.association_id, new.board_note) then
    raise exception 'Links can only go to Walkup, and the only address allowed is your board contact email.' using errcode = '22023', hint = 'note_link';
  end if;
  return new;
end $$;
revoke all on function public.tg_email_outbox_note() from public, anon, authenticated;
create trigger email_outbox_note before insert or update of board_note on public.email_outbox
  for each row when (new.board_note is not null) execute function public.tg_email_outbox_note();

alter table public.email_outbox drop constraint email_outbox_board_note_check;
alter table public.email_outbox add constraint email_outbox_board_note_check check (board_note is null or char_length(board_note) <= 500);

-- ----------------------------------------------------------------------------
-- 6. Paying part of the balance online (3.037)
-- ----------------------------------------------------------------------------
-- The full balance is what the unit owes after any credit it holds, which is what the owner's page already says.
create or replace function public.unit_open_balance(p_unit_id uuid)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select greatest(0,
    coalesce((select sum(cb.balance) from public.charge_balances cb
               where cb.unit_id = p_unit_id and cb.status in ('open', 'partial')), 0)
    - coalesce((select sum(pu.amount_unapplied) from public.payment_unapplied pu where pu.unit_id = p_unit_id), 0)
  )::numeric(14,2)
$$;

drop function public.start_online_dues_payment(uuid, uuid);
create function public.start_online_dues_payment(
  p_association_id uuid,
  p_unit_id        uuid,
  p_amount         numeric default null
) returns table (payment_id uuid, amount numeric, stripe_account_id text, livemode boolean)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_acct    public.association_payment_accounts%rowtype;
  v_amount  numeric(14,2);
  v_id      uuid;
begin
  if p_unit_id not in (select public.owned_unit_ids(p_association_id)) then
    raise exception 'you can only pay dues for a unit you own'
      using errcode = '42501';
  end if;

  select * into v_acct
    from public.association_payment_accounts
   where association_id = p_association_id and disconnected_at is null;
  if not found or not (v_acct.charges_enabled and v_acct.payouts_enabled) then
    raise exception 'online payments aren''t turned on for this association';
  end if;

  -- A Checkout left open past its 30-minute expiry, or a row whose Stripe call
  -- never came back, no longer blocks a new attempt.
  update public.online_dues_payments
     set status = 'canceled', updated_at = now()
   where unit_id = p_unit_id
     and ((status = 'creating' and created_at < now() - interval '10 minutes')
       or (status = 'checkout' and created_at < now() - interval '40 minutes'));

  if exists (select 1 from public.online_dues_payments
              where unit_id = p_unit_id and status in ('creating', 'checkout', 'processing')) then
    raise exception 'a payment for this unit is already in progress';
  end if;

  v_amount := public.unit_open_balance(p_unit_id);
  if v_amount <= 0 then
    raise exception 'nothing is owed on this unit right now';
  end if;
  -- Part of the balance, when the owner chose that. Never more than is owed.
  if p_amount is not null then
    if p_amount <> round(p_amount, 2) or p_amount < least(1, v_amount) then
      raise exception 'enter an amount of at least $1' using errcode = '22023', hint = 'amount_low';
    end if;
    if p_amount > v_amount then
      raise exception 'that is more than this unit owes' using errcode = '22023', hint = 'amount_high';
    end if;
    v_amount := p_amount;
  end if;

  insert into public.online_dues_payments
    (association_id, unit_id, person_id, payment_account_id, amount, livemode, created_by)
  values
    (p_association_id, p_unit_id, public.current_person_id(p_association_id), v_acct.id,
     v_amount, v_acct.livemode, auth.uid())
  returning id into v_id;

  return query select v_id, v_amount, v_acct.stripe_account_id, v_acct.livemode;
end $$;
revoke all on function public.start_online_dues_payment(uuid, uuid, numeric) from public, anon;
grant execute on function public.start_online_dues_payment(uuid, uuid, numeric) to authenticated;

-- ----------------------------------------------------------------------------
-- 7. Stripe payouts that match a deposit exactly are recorded by themselves (3.038)
-- ----------------------------------------------------------------------------
-- The posting itself, from 0097, unchanged: every check on the deposit, the payout and the fees is still here.
create or replace function public.stripe_payout_entry(
  p_bank_transaction_id uuid,
  p_payout_id           uuid
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  t           public.bank_transactions%rowtype;
  c           public.bank_connections%rowtype;
  po          public.stripe_payouts%rowtype;
  v_fy        uuid;
  v_ar        uuid;
  v_fee_acct  uuid;
  v_gross     numeric(14,2);
  v_fees      numeric(14,2);
  v_count     integer;
  v_lines     jsonb;
  v_entry     uuid;
  v_pay       record;
  v_payment   uuid;
  v_remaining numeric(14,2);
  v_apply     numeric(14,2);
  v_open      record;
begin
  select * into t from public.bank_transactions where id = p_bank_transaction_id for update;
  if not found then
    raise exception 'bank transaction not found';
  end if;

  select * into po from public.stripe_payouts where id = p_payout_id for update;
  if not found or po.association_id <> t.association_id then
    raise exception 'Stripe payout not found';
  end if;

  if t.journal_entry_id is not null or po.journal_entry_id is not null then
    raise exception 'this deposit is already in the books';
  end if;
  if t.pending then
    raise exception 'a pending transaction can''t be posted until the bank settles it';
  end if;
  if t.removed_at is not null then
    raise exception 'the bank retracted this transaction, so it can''t be posted';
  end if;
  if po.status <> 'paid' then
    raise exception 'Stripe hasn''t finished paying this out yet';
  end if;
  if t.amount <> po.amount then
    raise exception 'the deposit (%) doesn''t match the Stripe payout (%)', t.amount, po.amount;
  end if;

  select count(*), coalesce(sum(amount), 0), coalesce(sum(fee), 0)
    into v_count, v_gross, v_fees
    from public.online_dues_payments
   where payout_id = po.id and status = 'succeeded';
  if v_count = 0 then
    raise exception 'no settled dues payments are linked to this payout yet';
  end if;
  if exists (select 1 from public.online_dues_payments
              where payout_id = po.id and status = 'succeeded' and fee is null) then
    raise exception 'Stripe hasn''t reported the fee on every payment in this payout yet';
  end if;
  -- v1 posts payouts made only of dues payments. Anything else in the payout
  -- (a refund, a dispute) shows up as a mismatch and is left for a person.
  if v_gross - v_fees <> po.amount then
    raise exception 'the payout (%) isn''t the dues collected (%) less fees (%); post it by hand',
      po.amount, v_gross, v_fees;
  end if;

  select * into c from public.bank_connections where id = t.bank_connection_id;
  if c.cash_account_id is null or c.fund_id is null then
    raise exception 'this bank connection isn''t linked to a ledger cash account yet';
  end if;

  select id into v_ar from public.accounts
   where association_id = t.association_id and code = '1200' and is_active limit 1;
  if v_ar is null then
    raise exception 'no Assessments Receivable (1200) account on file';
  end if;
  select id into v_fee_acct from public.accounts
   where association_id = t.association_id and code = '5060' and is_active limit 1;
  if v_fee_acct is null and v_fees > 0 then
    raise exception 'no Bank & Merchant Fees (5060) account on file';
  end if;

  v_fy := public.ensure_fiscal_year(t.association_id, t.posted_on);

  v_lines := jsonb_build_array(
    jsonb_build_object('account_id', c.cash_account_id, 'fund_id', c.fund_id, 'debit', po.amount,
                       'line_memo', 'Stripe payout'));
  if v_fees > 0 then
    v_lines := v_lines || jsonb_build_object('account_id', v_fee_acct, 'fund_id', c.fund_id,
                                             'debit', v_fees, 'line_memo', 'Stripe fees');
  end if;
  v_lines := v_lines || coalesce((
    select jsonb_agg(jsonb_build_object('account_id', v_ar, 'fund_id', c.fund_id,
                                        'unit_id', odp.unit_id, 'credit', odp.amount,
                                        'line_memo', 'Dues paid online'))
      from public.online_dues_payments odp
     where odp.payout_id = po.id and odp.status = 'succeeded'), '[]'::jsonb);

  -- Written here rather than through post_journal_entry, which needs a signed-in board member; the callers check who may.
  insert into public.journal_entries (association_id, fiscal_year_id, entry_date, memo, source, source_id, is_posted, created_by)
  values (t.association_id, v_fy, t.posted_on,
          format('Stripe payout: %s online dues payment%s', v_count, case when v_count = 1 then '' else 's' end),
          'payment', t.id, false, auth.uid())
  returning id into v_entry;
  insert into public.journal_lines (association_id, journal_entry_id, account_id, fund_id, unit_id, debit, credit, line_memo)
  select t.association_id, v_entry, (l ->> 'account_id')::uuid, (l ->> 'fund_id')::uuid, (l ->> 'unit_id')::uuid,
         coalesce((l ->> 'debit')::numeric, 0), coalesce((l ->> 'credit')::numeric, 0), l ->> 'line_memo'
    from jsonb_array_elements(v_lines) l;
  update public.journal_entries set is_posted = true, posted_at = now(), posted_by = auth.uid() where id = v_entry;

  for v_pay in
    select * from public.online_dues_payments
     where payout_id = po.id and status = 'succeeded'
     order by created_at, id
  loop
    insert into public.payments
      (association_id, unit_id, received_on, amount, method, reference, fund_id, journal_entry_id)
    values
      (t.association_id, v_pay.unit_id, t.posted_on, v_pay.amount, 'ach',
       v_pay.stripe_payment_intent_id, c.fund_id, v_entry)
    returning id into v_payment;

    v_remaining := v_pay.amount;
    for v_open in
      select cb.id, cb.balance
        from public.charge_balances cb
       where cb.unit_id = v_pay.unit_id and cb.status in ('open', 'partial')
       order by cb.due_on, cb.id
    loop
      exit when v_remaining <= 0;
      v_apply := least(v_open.balance, v_remaining);
      insert into public.payment_allocations (association_id, payment_id, charge_id, amount)
      values (t.association_id, v_payment, v_open.id, v_apply);
      v_remaining := v_remaining - v_apply;
    end loop;

    update public.online_dues_payments
       set status = 'deposited', deposited_at = now(), payment_id = v_payment, updated_at = now()
     where id = v_pay.id;
  end loop;

  update public.stripe_payouts
     set bank_transaction_id = t.id, journal_entry_id = v_entry, updated_at = now()
   where id = po.id;
  update public.bank_transactions set journal_entry_id = v_entry where id = t.id;

  return v_entry;
end $$;
revoke all on function public.stripe_payout_entry(uuid, uuid) from public, anon, authenticated;

create or replace function public.post_stripe_payout(p_bank_transaction_id uuid, p_payout_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_assoc uuid;
begin
  select t.association_id into v_assoc from public.bank_transactions t where t.id = p_bank_transaction_id;
  if not found then
    raise exception 'bank transaction not found';
  end if;
  if not public.has_duty(v_assoc, 'books') or not public.is_board(v_assoc) then
    raise exception 'not authorized to post bank transactions for this association' using errcode = '42501';
  end if;
  return public.stripe_payout_entry(p_bank_transaction_id, p_payout_id);
end $$;

-- The daily job. It records a payout only when nothing is in doubt: the bank names Stripe on the deposit, the amounts are
-- equal to the cent, the dates are within a week, and no other payout or deposit could be the match. Everything else waits
-- in the bank feed for a person, and so does a deposit someone has taken back out of the books.
create function public.dues_run_payout_match()
returns table (association_id uuid, matched integer)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  r       record;
  v_assoc uuid[] := '{}';
begin
  if not pg_try_advisory_xact_lock(hashtext('dues_run_payout_match')) then
    return;
  end if;
  for r in
    with pair as (
      select po.id as payout_id, po.association_id as assoc, t.id as tx_id, t.description
        from public.stripe_payouts po
        join public.bank_transactions t
          on t.association_id = po.association_id and t.amount = po.amount
         and abs(t.posted_on - po.arrival_date) <= 7
         and t.journal_entry_id is null and t.posting_kind is null and not t.pending and t.removed_at is null and t.excluded_at is null
       where po.status = 'paid' and po.journal_entry_id is null and po.amount > 0
    )
    select p.payout_id, p.tx_id, p.assoc from pair p
     where p.description ~* 'stripe'
       and (select count(*) from pair x where x.payout_id = p.payout_id) = 1
       and (select count(*) from pair x where x.tx_id = p.tx_id) = 1
       and not exists (select 1 from public.journal_entries e where e.source_id = p.tx_id)
       and not exists (select 1 from public.dues_deposit_ignores i where i.bank_transaction_id = p.tx_id)
     order by p.assoc, p.payout_id
  loop
    begin
      perform public.stripe_payout_entry(r.tx_id, r.payout_id);
      v_assoc := v_assoc || r.assoc;
    exception when others then
      -- A fee not known yet, a refund inside the payout, a closed year: left for a person, and never stops the others.
      raise notice 'payout % left for a person (%)', r.payout_id, sqlstate;
    end;
  end loop;
  return query select a, count(*)::integer from unnest(v_assoc) a group by a;
end $$;
revoke all on function public.dues_run_payout_match() from public, anon, authenticated;
grant execute on function public.dues_run_payout_match() to service_role;

-- ----------------------------------------------------------------------------
-- 8. People can fix their own name (3.039). Email is how they sign in, so that stays with the board.
-- ----------------------------------------------------------------------------
drop function public.update_my_profile(uuid, text, text);
create function public.update_my_profile(
  p_association_id  uuid,
  p_phone           text,
  p_mailing_address text,
  p_full_name       text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_person uuid := public.current_person_id(p_association_id);
  v_phone  text := nullif(btrim(p_phone), '');
  v_addr   text := nullif(btrim(p_mailing_address), '');
  v_name   text := btrim(p_full_name);
begin
  if v_person is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_phone is not null and char_length(v_phone) > 40 then
    raise exception 'phone number is too long' using errcode = '22023';
  end if;
  if v_addr is not null and char_length(v_addr) > 300 then
    raise exception 'mailing address is too long' using errcode = '22023';
  end if;
  if v_name is not null then
    if char_length(v_name) not between 1 and 120 or v_name ~ '[[:cntrl:]<>@]' then
      raise exception 'enter your name' using errcode = '22023', hint = 'name_bad';
    end if;
    update public.persons set full_name = v_name where id = v_person and full_name is distinct from v_name;
  end if;
  if v_phone is null and v_addr is null then
    delete from public.person_contact_details where person_id = v_person;
  else
    insert into public.person_contact_details (person_id, association_id, phone, mailing_address)
    values (v_person, p_association_id, v_phone, v_addr)
    on conflict (person_id) do update
      set phone = excluded.phone, mailing_address = excluded.mailing_address;
  end if;
end $$;
revoke all on function public.update_my_profile(uuid, text, text, text) from public, anon;
grant execute on function public.update_my_profile(uuid, text, text, text) to authenticated;
comment on function public.update_my_profile(uuid, text, text, text) is
  'The signed-in person edits their own name, phone and mailing address. Email is the board''s record.';

-- 0115 left this trigger helper callable by signed-out visitors. It does nothing outside its trigger, but nothing should be open.
revoke all on function public.tg_guard_transfer_match() from public, anon;
