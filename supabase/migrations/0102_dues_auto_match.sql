-- ============================================================================
-- Automatic deposit matching (Automations card, "Match deposits from payers
-- you've matched before").
--
-- Once a payer has been filed as dues for the SAME unit at least twice (the
-- bank_payee_history tally, 0046), a later deposit from that payer is applied
-- to that unit by a daily job and logged with Undo. First-time payers, and any
-- payer whose history is ambiguous, stay in "Needs you".
--
-- Conservative rules, because this writes the ledger unattended:
--   * Only deposits dated on or after the day it was switched on.
--   * The payer's history must be dues-for-one-unit only: no other filing
--     (income, another unit) for the same payee key in the money-in direction.
--   * The deposit must fit inside the unit's open charges, so it is applied in
--     full. Anything larger (a prepayment, an overpayment) stays for a person.
--   * Never a deposit the board marked "Not dues" (one-off or payer pattern).
--   * The bank connection must be linked to a cash account and fund.
--   * An undone match is never re-matched (its log row stays), and Undo puts
--     the deposit back to uncategorized, so it returns to Needs you.
-- Stripe payments are not part of this: connect_apply_payment already applies
-- them to the paying unit (0097).
--
-- The job is one SECURITY DEFINER function callable only by the service role.
-- It posts the same balanced entry and allocations post_bank_transaction does
-- for a 'dues' row, with no signed-in person (created_by null).
-- ============================================================================

alter table public.associations
  add column dues_auto_match boolean not null default false,
  add column dues_auto_match_since date;

comment on column public.associations.dues_auto_match is
  'When true, the daily job applies deposits from payers already matched to one unit twice. Off by default.';
comment on column public.associations.dues_auto_match_since is
  'The day auto-match was switched on. Deposits dated before this are never matched automatically.';

create table public.dues_auto_match_log (
  id                  uuid primary key default gen_random_uuid(),
  association_id      uuid not null references public.associations(id) on delete restrict,
  bank_transaction_id uuid not null references public.bank_transactions(id) on delete restrict,
  unit_id             uuid not null references public.units(id) on delete restrict,
  payer_key           text not null,
  amount              numeric(14,2) not null check (amount > 0),
  entry_id            uuid references public.journal_entries(id) on delete restrict,
  matched_on          date not null,
  undone_at           timestamptz,
  undone_by           uuid references auth.users(id),
  created_at          timestamptz not null default now(),
  unique (bank_transaction_id)
);

comment on table public.dues_auto_match_log is
  'One row per deposit the daily job applied to a unit. An undone row stays so the job never matches that deposit again.';

create index on public.dues_auto_match_log (association_id, matched_on);

alter table public.dues_auto_match_log enable row level security;

create policy dues_auto_match_log_select on public.dues_auto_match_log
  for select to authenticated
  using (public.can_read_financials(association_id));

revoke insert, update, delete on public.dues_auto_match_log from authenticated, anon;

-- ----------------------------------------------------------------------------
create or replace function public.dues_set_auto_match(p_association_id uuid, p_enabled boolean, p_today date)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_role_in(p_association_id, array['board_admin']::public.app_role[]) then
    raise exception 'Only a board admin can change automatic matching.' using errcode = '42501';
  end if;
  update public.associations
     set dues_auto_match = p_enabled,
         dues_auto_match_since = case when p_enabled and not dues_auto_match then p_today
                                      else dues_auto_match_since end
   where id = p_association_id;
end $$;

revoke all on function public.dues_set_auto_match(uuid, boolean, date) from public, anon;
grant execute on function public.dues_set_auto_match(uuid, boolean, date) to authenticated;

-- ----------------------------------------------------------------------------
create or replace function public.dues_run_auto_match(p_today date)
returns table (association_id uuid, matched integer)
language plpgsql security definer set search_path = ''
as $$
declare
  a        record;
  t        record;
  v_key    text;
  v_unit   uuid;
  v_n      integer;
  v_ar     uuid;
  v_cash   uuid;
  v_fund   uuid;
  v_fy     uuid;
  v_open   record;
  v_allocs jsonb;
  v_remain numeric(14,2);
  v_apply  numeric(14,2);
  v_entry  uuid;
  v_pay    uuid;
begin
  if not pg_try_advisory_xact_lock(hashtext('dues_run_auto_match')) then
    return;
  end if;

  for a in
    select x.id, x.dues_auto_match_since
      from public.associations x
     where x.dues_auto_match and x.dues_auto_match_since is not null
  loop
    select id into v_ar from public.accounts
     where accounts.association_id = a.id and code = '1200' and is_active limit 1;
    if v_ar is null then
      continue;
    end if;
    v_n := 0;

    for t in
      select b.id, b.description, b.amount, b.posted_on, b.plaid_transaction_id, b.bank_connection_id
        from public.bank_transactions b
       where b.association_id = a.id
         and b.amount > 0
         and not b.pending
         and b.removed_at is null
         and b.excluded_at is null
         and b.journal_entry_id is null
         and b.posting_kind is null
         and b.posted_on >= a.dues_auto_match_since
         and not exists (select 1 from public.dues_auto_match_log l where l.bank_transaction_id = b.id)
         and not exists (select 1 from public.dues_deposit_ignores i
                          where i.association_id = a.id and i.bank_transaction_id = b.id)
       order by b.posted_on, b.id
    loop
      v_key := public.bank_payee_key(t.description);
      continue when v_key is null or length(v_key) < 3;

      -- Not a payer the board said is never dues.
      continue when exists (select 1 from public.dues_deposit_ignores i
                             where i.association_id = a.id and i.pattern is not null
                               and position(lower(i.pattern) in v_key) > 0);

      -- The payer has only ever been filed as dues, for one unit, at least twice.
      continue when (select count(*) from public.bank_payee_history h
                      where h.association_id = a.id and h.payee_key = v_key and h.direction = 1) <> 1;
      select h.matched_unit_id into v_unit from public.bank_payee_history h
       where h.association_id = a.id and h.payee_key = v_key and h.direction = 1
         and h.posting_kind = 'dues' and h.count >= 2;
      continue when v_unit is null;

      select cb.cash_account_id, cb.fund_id into v_cash, v_fund
        from public.bank_connections cb where cb.id = t.bank_connection_id;
      continue when v_cash is null or v_fund is null;

      -- Apply oldest first, in full, or not at all.
      v_allocs := '[]'::jsonb;
      v_remain := t.amount;
      for v_open in
        select c.id, c.balance from public.charge_balances c
         where c.unit_id = v_unit and c.status in ('open', 'partial')
         order by c.due_on, c.id
      loop
        exit when v_remain <= 0;
        v_apply := least(v_open.balance, v_remain);
        v_allocs := v_allocs || jsonb_build_object('charge_id', v_open.id, 'amount', v_apply);
        v_remain := v_remain - v_apply;
      end loop;
      continue when v_remain > 0 or jsonb_array_length(v_allocs) = 0;

      v_fy := public.ensure_fiscal_year(a.id, t.posted_on);

      insert into public.journal_entries
        (association_id, fiscal_year_id, entry_date, memo, source, is_posted, created_by)
      values (a.id, v_fy, t.posted_on, 'Payment received', 'payment', false, null)
      returning id into v_entry;

      insert into public.journal_lines
        (association_id, journal_entry_id, account_id, fund_id, unit_id, debit, credit)
      values
        (a.id, v_entry, v_cash, v_fund, v_unit, t.amount, 0),
        (a.id, v_entry, v_ar,   v_fund, v_unit, 0, t.amount);

      update public.journal_entries set is_posted = true, posted_at = now() where id = v_entry;

      insert into public.payments
        (association_id, unit_id, received_on, amount, method, reference, fund_id, journal_entry_id)
      values (a.id, v_unit, t.posted_on, t.amount, 'ach', t.plaid_transaction_id, v_fund, v_entry)
      returning id into v_pay;

      insert into public.payment_allocations (association_id, payment_id, charge_id, amount)
      select a.id, v_pay, (x->>'charge_id')::uuid, (x->>'amount')::numeric
        from jsonb_array_elements(v_allocs) x;

      update public.bank_transactions
         set posting_kind = 'dues', matched_unit_id = v_unit, journal_entry_id = v_entry
       where id = t.id;

      insert into public.dues_auto_match_log
        (association_id, bank_transaction_id, unit_id, payer_key, amount, entry_id, matched_on)
      values (a.id, t.id, v_unit, v_key, t.amount, v_entry, p_today);

      v_n := v_n + 1;
    end loop;

    if v_n > 0 then
      association_id := a.id;
      matched := v_n;
      return next;
    end if;
  end loop;
end $$;

revoke all on function public.dues_run_auto_match(date) from public, anon, authenticated;
grant execute on function public.dues_run_auto_match(date) to service_role;

-- ----------------------------------------------------------------------------
-- Undo one automatic match (board). Reverses the entry, removes the payment,
-- and puts the deposit back to uncategorized so it returns to "Needs you".
-- ----------------------------------------------------------------------------
create or replace function public.dues_undo_auto_match(p_log_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  l public.dues_auto_match_log%rowtype;
  t public.bank_transactions%rowtype;
begin
  select * into l from public.dues_auto_match_log where id = p_log_id for update;
  if not found then
    raise exception 'That automatic match was not found.' using errcode = '22023';
  end if;
  if not public.has_role_in(l.association_id, array['board_admin']::public.app_role[]) then
    raise exception 'Only a board admin can undo a match.' using errcode = '42501';
  end if;
  if l.undone_at is not null then
    raise exception 'That match was already undone.' using errcode = '22023';
  end if;
  select * into t from public.bank_transactions where id = l.bank_transaction_id for update;
  if t.journal_entry_id is distinct from l.entry_id then
    raise exception 'This deposit has been changed since it was matched, so it cannot be undone here.' using errcode = '22023';
  end if;

  perform public.unpost_bank_transaction(t.id);
  update public.bank_transactions set posting_kind = null, matched_unit_id = null where id = t.id;
  update public.dues_auto_match_log set undone_at = now(), undone_by = auth.uid() where id = l.id;
end $$;

revoke all on function public.dues_undo_auto_match(uuid) from public, anon;
grant execute on function public.dues_undo_auto_match(uuid) to authenticated;
