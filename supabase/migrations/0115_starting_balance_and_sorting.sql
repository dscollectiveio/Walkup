-- 0115: the rest of Bank and books (requirements 2.039 to 2.041, 2.052 to 2.057, 4.004, 4.007, 4.011).
--
-- * starting_balances: what each bank's cash account held on the first day of the books, confirmed by a board admin. One entry,
--   debit cash and credit fund balance. Changing it reverses the old entry and posts a new one.
-- * change_posted_transaction(): any posted bank transaction can change category, unit or kind in one step.
-- * post_transfer_pair(): both halves of a move between the association's own accounts, recorded once.
-- * Past transactions: blank categories wait in the bank feed, transfers are left out and counted, a missing year is made, and a
--   new category no longer needs a tax answer (income stays unconfirmed until Taxes asks).

-- Starting balances -------------------------------------------------------------------------------------------------------
create table public.starting_balances (
  id              uuid primary key default gen_random_uuid(),
  cash_account_id uuid not null unique references public.accounts(id) on delete restrict,
  association_id  uuid not null references public.associations(id) on delete restrict,
  starts_on       date not null,
  -- Null when every account held exactly zero, which has nothing to post.
  entry_id        uuid references public.journal_entries(id) on delete restrict,
  amounts         jsonb not null,
  confirmed_at    timestamptz not null default now(),
  confirmed_by    uuid references auth.users(id)
);
comment on table public.starting_balances is 'What a cash account held at the start of starts_on, before that day''s transactions. Written only by confirm_starting_balance().';
create index starting_balances_association_idx on public.starting_balances (association_id);
create index starting_balances_entry_idx on public.starting_balances (entry_id);
alter table public.starting_balances enable row level security;
create policy starting_balances_read on public.starting_balances for select to authenticated
  using (public.can_read_financials(association_id));
revoke all on public.starting_balances from anon, authenticated;
grant select on public.starting_balances to authenticated;
grant select, insert, update, delete on public.starting_balances to service_role;
create trigger audit_starting_balances after insert or update or delete on public.starting_balances
  for each row execute function public.tg_audit();

-- Confirmed and still standing: an entry someone reversed on the ledger no longer counts.
create or replace function public.starting_balance_stands(p_entry_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select p_entry_id is null or not exists (select 1 from public.journal_entries r where r.reverses_entry_id = p_entry_id) $$;
revoke all on function public.starting_balance_stands(uuid) from public, anon, authenticated;

-- An opening entered another way (the full import, or typed into the ledger) already answers the question.
create or replace function public.has_other_opening(p_association_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.can_read_financials(p_association_id) and exists (
    select 1 from public.journal_lines l
      join public.journal_entries e on e.id = l.journal_entry_id
      join public.accounts a on a.id = l.account_id and a.type = 'equity'
     where l.association_id = p_association_id and e.is_posted and e.reverses_entry_id is null
       and not exists (select 1 from public.journal_entries r where r.reverses_entry_id = e.id)
       and not exists (select 1 from public.starting_balances s where s.entry_id = e.id))
$$;
revoke all on function public.has_other_opening(uuid) from public, anon;
grant execute on function public.has_other_opening(uuid) to authenticated;

create or replace function public.starting_balance_status(p_association_id uuid)
returns table (cash_account_id uuid, cash_account_name text, starts_on date, confirmed boolean, accounts jsonb)
language sql stable security definer set search_path = ''
as $$
  with cash as (
    select distinct a.id, a.name, s.starts_on as saved_on, s.amounts,
           (s.cash_account_id is not null and public.starting_balance_stands(s.entry_id)) as stands
      from public.bank_connections c
      join public.accounts a on a.id = c.cash_account_id
      left join public.starting_balances s on s.cash_account_id = a.id
     where c.association_id = p_association_id and c.status <> 'disconnected'
       and public.can_read_financials(p_association_id)
  ), dated as (
    select x.*, case when x.stands then x.saved_on else least(
        coalesce((select o.books_start_on from public.associations o where o.id = p_association_id),
                 (select y.starts_on from public.fiscal_years y where y.association_id = p_association_id and current_date between y.starts_on and y.ends_on limit 1),
                 date_trunc('year', current_date)::date),
        (select min(e.entry_date) from public.journal_lines l join public.journal_entries e on e.id = l.journal_entry_id
          where l.account_id = x.id and e.is_posted)) end as day
      from cash x
  )
  select d.id, d.name, d.day, d.stands,
         coalesce(jsonb_agg(jsonb_build_object(
           'id', b.plaid_account_id,
           'name', coalesce((select n.nickname from public.bank_account_nicknames n
                              where n.bank_connection_id = b.bank_connection_id and n.plaid_account_id = b.plaid_account_id), b.name),
           'mask', b.mask,
           'saved', case when d.stands then d.amounts ->> b.plaid_account_id end,
           -- Worked back from today's balance, and only when nothing is missing: otherwise the board is asked, not shown a guess.
           'suggested', case when c.status = 'active' and c.history_complete_at is not null and b.current_balance is not null
               and c.last_synced_at is not null and abs(extract(epoch from (b.as_of - c.last_synced_at))) <= 86400
               and (select min(t.posted_on) from public.bank_transactions t
                     where t.bank_connection_id = c.id and t.removed_at is null and t.plaid_transaction_id not like 'import:%') <= d.day + 31
               and not exists (select 1 from public.bank_transactions t
                     where t.bank_connection_id = c.id and t.removed_at is null and t.posted_on >= d.day
                       and t.plaid_transaction_id not like 'import:%'
                       and ((t.pending and t.plaid_account_id = b.plaid_account_id)
                            or not exists (select 1 from public.bank_account_balances k
                                            where k.bank_connection_id = c.id and k.plaid_account_id = t.plaid_account_id)))
             then (b.current_balance - coalesce((select sum(t.amount) from public.bank_transactions t
                     where t.bank_connection_id = c.id and t.plaid_account_id = b.plaid_account_id
                       and t.posted_on >= d.day and not t.pending and t.removed_at is null), 0))::numeric(14,2)::text end)
           order by b.name, b.plaid_account_id) filter (where b.plaid_account_id is not null), '[]'::jsonb)
    from dated d
    join public.bank_connections c on c.cash_account_id = d.id and c.status <> 'disconnected'
    left join public.bank_account_balances b on b.bank_connection_id = c.id and b.account_type = 'depository'
   group by d.id, d.name, d.day, d.stands
$$;
revoke all on function public.starting_balance_status(uuid) from public, anon;
grant execute on function public.starting_balance_status(uuid) to authenticated;

-- p_amounts: {plaid_account_id: "1234.56"} for every checking and savings account behind this cash account.
create or replace function public.confirm_starting_balance(p_cash_account_id uuid, p_amounts jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_assoc uuid;
  v_old   public.starting_balances%rowtype;
  st      record;
  v_fy    uuid;
  v_entry uuid;
  v_lines jsonb;
begin
  select a.association_id into v_assoc from public.accounts a where a.id = p_cash_account_id and a.is_cash_account;
  if v_assoc is null or not public.has_role_in(v_assoc, array['board_admin']::public.app_role[]) then
    raise exception 'only a board admin can confirm the starting balance' using errcode = '42501';
  end if;
  perform 1 from public.associations where id = v_assoc for update;
  if public.has_other_opening(v_assoc) then
    raise exception 'your books already have an opening balance' using errcode = '22023', hint = 'has_opening';
  end if;
  select * into st from public.starting_balance_status(v_assoc) x where x.cash_account_id = p_cash_account_id;
  if not found or jsonb_array_length(st.accounts) = 0 then
    raise exception 'connect a bank account first' using errcode = '22023', hint = 'no_bank';
  end if;
  if p_amounts is null or jsonb_typeof(p_amounts) <> 'object'
     or (select count(*) from jsonb_object_keys(p_amounts)) <> jsonb_array_length(st.accounts)
     or exists (select 1 from jsonb_array_elements(st.accounts) x
                 where coalesce(p_amounts ->> (x ->> 'id'), '') !~ '^-?[0-9]{1,10}(\.[0-9]{1,2})?$') then
    raise exception 'enter what each account held' using errcode = '22023', hint = 'amount_bad';
  end if;

  select * into v_old from public.starting_balances where cash_account_id = p_cash_account_id;
  if v_old.entry_id is not null and st.confirmed then
    perform public.reverse_journal_entry(v_old.entry_id);
  end if;

  -- One pair of lines per fund. Savings accounts belong to the reserve fund, as on the Bank page.
  select jsonb_agg(l) into v_lines from (
    select jsonb_build_object('account_id', side.account_id, 'fund_id', g.fund_id,
             'debit', case when (g.total > 0) = side.is_cash then abs(g.total) else 0 end,
             'credit', case when (g.total > 0) = side.is_cash then 0 else abs(g.total) end) as l
      from (
        select f.id as fund_id, f.kind, sum((p_amounts ->> b.plaid_account_id)::numeric) as total
          from public.bank_connections c
          join public.bank_account_balances b on b.bank_connection_id = c.id and b.account_type = 'depository'
          left join public.bank_account_funds o on o.bank_connection_id = c.id and o.plaid_account_id = b.plaid_account_id
          join public.funds f on f.id = coalesce(o.fund_id, c.fund_id,
                 (select f2.id from public.funds f2 where f2.association_id = v_assoc and f2.kind = 'operating' limit 1))
         where c.cash_account_id = p_cash_account_id and c.status <> 'disconnected'
         group by f.id, f.kind) g
      cross join lateral (
        select p_cash_account_id as account_id, true as is_cash
        union all
        select a.id, false from public.accounts a
         where a.association_id = v_assoc and a.code = case when g.kind = 'reserve' then '3100' else '3000' end) side
     where g.total <> 0) s;

  if v_lines is not null then
    v_fy := public.ensure_fiscal_year(v_assoc, st.starts_on);
    v_entry := public.post_journal_entry(v_assoc, v_fy, st.starts_on, 'Starting balance', 'manual', v_lines);
  end if;
  insert into public.starting_balances (cash_account_id, association_id, starts_on, entry_id, amounts, confirmed_at, confirmed_by)
  values (p_cash_account_id, v_assoc, st.starts_on, v_entry, p_amounts, now(), auth.uid())
  on conflict (cash_account_id) do update
    set starts_on = excluded.starts_on, entry_id = excluded.entry_id, amounts = excluded.amounts,
        confirmed_at = excluded.confirmed_at, confirmed_by = excluded.confirmed_by;
end $$;
revoke all on function public.confirm_starting_balance(uuid, jsonb) from public, anon;
grant execute on function public.confirm_starting_balance(uuid, jsonb) to authenticated;

-- What reports check before saying the books start from a confirmed figure.
create or replace function public.starting_balance_open(p_association_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.can_read_financials(p_association_id) and not public.has_other_opening(p_association_id) and exists (
    select 1 from public.bank_connections c
     where c.association_id = p_association_id and c.status <> 'disconnected' and c.cash_account_id is not null
       and not exists (select 1 from public.starting_balances s
                        where s.cash_account_id = c.cash_account_id and public.starting_balance_stands(s.entry_id)))
$$;
revoke all on function public.starting_balance_open(uuid) from public, anon;
grant execute on function public.starting_balance_open(uuid) to authenticated;

-- Money in and money out leave opening balances out; the running balance still includes them. Appends two columns to 0039.
create or replace view public.monthly_cash_activity
with (security_invoker = true) as
with entries as (
  select
    e.id,
    e.entry_date,
    (
      e.source = 'transfer'
      or (
        e.source = 'reversal'
        and e.source_id is not null
        and exists (
          select 1 from public.journal_entries o
          where o.association_id = e.association_id
            and o.source = 'transfer'
            and o.source_id = e.source_id
        )
      )
    ) as is_transfer,
    -- Cash against fund balance is money the books started with, not money that came in.
    exists (
      select 1 from public.journal_lines q
      join public.accounts qa on qa.id = q.account_id and qa.type = 'equity'
      where q.journal_entry_id = e.id
    ) as is_opening
  from public.journal_entries e
  where e.is_posted
)
select
  l.association_id,
  date_trunc('month', en.entry_date)::date        as month,
  f.kind                                          as fund_kind,
  count(*)::int                                   as visible_lines,
  coalesce(sum(l.debit), 0)::numeric(14,2)::text  as inflow,
  coalesce(sum(l.credit), 0)::numeric(14,2)::text as outflow,
  coalesce(sum(l.debit)  filter (where en.is_transfer), 0)::numeric(14,2)::text as transfer_inflow,
  coalesce(sum(l.credit) filter (where en.is_transfer), 0)::numeric(14,2)::text as transfer_outflow,
  coalesce(sum(l.debit)  filter (where en.is_opening and not en.is_transfer), 0)::numeric(14,2)::text as opening_inflow,
  coalesce(sum(l.credit) filter (where en.is_opening and not en.is_transfer), 0)::numeric(14,2)::text as opening_outflow
from public.journal_lines l
join entries en        on en.id = l.journal_entry_id
join public.accounts a on a.id = l.account_id and a.is_cash_account
join public.funds f    on f.id = l.fund_id
group by l.association_id, date_trunc('month', en.entry_date), f.kind;

-- Moves between own accounts --------------------------------------------------------------------------------------------
alter table public.bank_transactions add column transfer_match_id uuid references public.bank_transactions(id) on delete restrict;
comment on column public.bank_transactions.transfer_match_id is 'The other half of a transfer, whose posting already covers both accounts. Set only by post_transfer_pair().';
create index bank_transactions_transfer_match_idx on public.bank_transactions (transfer_match_id) where transfer_match_id is not null;

create or replace function public.tg_guard_transfer_match()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' and new.transfer_match_id is distinct from (case when tg_op = 'UPDATE' then old.transfer_match_id end) then
    raise exception 'a transfer match is set by Walkup only' using errcode = '42501';
  end if;
  if new.transfer_match_id is not null and new.posting_kind is distinct from 'excluded' then
    raise exception 'this is the other half of a transfer already in your books; undo that transfer first' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger bank_transactions_guard_transfer_match before insert or update on public.bank_transactions
  for each row execute function public.tg_guard_transfer_match();

create or replace function public.post_transfer_pair(p_out uuid, p_in uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  o public.bank_transactions%rowtype;
  i public.bank_transactions%rowtype;
  v_out_cash uuid;
  v_in_cash uuid;
begin
  perform 1 from public.bank_transactions where id in (p_out, p_in) order by id for update;
  select * into o from public.bank_transactions where id = p_out;
  select * into i from public.bank_transactions where id = p_in;
  if o.id is null or i.id is null or o.association_id <> i.association_id or not public.has_duty(o.association_id, 'books') then
    raise exception 'not authorized to post bank transactions for this association' using errcode = '42501';
  end if;
  if o.amount >= 0 or i.amount <> -o.amount or abs(o.posted_on - i.posted_on) > 7 then
    raise exception 'those two transactions are not the two halves of one transfer' using errcode = '22023';
  end if;
  if o.journal_entry_id is not null or i.journal_entry_id is not null or o.pending or i.pending
     or o.removed_at is not null or i.removed_at is not null or o.transfer_match_id is not null or i.transfer_match_id is not null then
    raise exception 'one of those transactions has changed; reload the page' using errcode = '22023';
  end if;
  if exists (select 1 from public.bank_account_balances b where b.account_type <> 'depository'
              and ((b.bank_connection_id = o.bank_connection_id and b.plaid_account_id = o.plaid_account_id)
                or (b.bank_connection_id = i.bank_connection_id and b.plaid_account_id = i.plaid_account_id))) then
    raise exception 'only moves between checking and savings accounts can be matched' using errcode = '22023';
  end if;
  select cash_account_id into v_out_cash from public.bank_connections where id = o.bank_connection_id;
  select cash_account_id into v_in_cash from public.bank_connections where id = i.bank_connection_id;
  if v_out_cash is null or v_in_cash is null then
    raise exception 'one of those banks isn''t linked to an account in your books yet' using errcode = '22023';
  end if;

  if v_out_cash = v_in_cash then
    -- Both accounts share one cash account in the books, so nothing moved there.
    update public.bank_transactions set posting_kind = 'excluded', account_id = null, matched_unit_id = null, vendor_id = null,
           rule_id = null, excluded_at = now() where id in (o.id, i.id);
    return;
  end if;
  update public.bank_transactions set posting_kind = 'transfer', account_id = v_in_cash, matched_unit_id = null, vendor_id = null,
         rule_id = null, excluded_at = null where id = o.id;
  perform public.post_bank_transaction(o.id);
  update public.bank_transactions set posting_kind = 'excluded', account_id = null, matched_unit_id = null, vendor_id = null,
         rule_id = null, excluded_at = now(), transfer_match_id = o.id where id = i.id;
end $$;
revoke all on function public.post_transfer_pair(uuid, uuid) from public, anon;
grant execute on function public.post_transfer_pair(uuid, uuid) to authenticated;

-- Change category, any kind, in one step ----------------------------------------------------------------------------------
create or replace function public.change_posted_transaction(p_transaction_id uuid, p_kind text, p_account_id uuid, p_unit_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  t public.bank_transactions%rowtype;
begin
  select * into t from public.bank_transactions where id = p_transaction_id for update;
  if not found or not public.has_role_in(t.association_id, array['board_admin']::public.app_role[]) then
    raise exception 'not authorized to change bank transactions for this association' using errcode = '42501';
  end if;
  if t.journal_entry_id is null then
    raise exception 'this transaction isn''t posted; categorize it instead' using errcode = '22023';
  end if;
  if t.removed_at is not null then
    raise exception 'the bank retracted this transaction, so it can''t be changed here' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('expense', 'income', 'dues', 'transfer') then
    raise exception 'choose how this should be recorded' using errcode = '22023';
  end if;
  -- An online payout is split across owners' payments; one category would wipe that split out.
  if exists (select 1 from public.stripe_payouts s where s.journal_entry_id = t.journal_entry_id)
     or exists (select 1 from public.online_dues_payments d join public.payments p on p.id = d.payment_id where p.journal_entry_id = t.journal_entry_id) then
    raise exception 'this deposit is owners'' online payments, already split by unit, so it can''t be changed here' using errcode = '22023';
  end if;
  if p_kind = 'dues' then
    if not exists (select 1 from public.units u where u.id = p_unit_id and u.association_id = t.association_id) then
      raise exception 'choose the unit this is dues for' using errcode = '22023';
    end if;
  elsif not exists (select 1 from public.accounts a where a.id = p_account_id and a.association_id = t.association_id and a.is_active) then
    raise exception 'that category is not available' using errcode = '22023';
  end if;
  if t.posting_kind = p_kind and ((p_kind = 'dues' and t.matched_unit_id = p_unit_id) or (p_kind <> 'dues' and t.account_id = p_account_id)) then
    return t.journal_entry_id;
  end if;

  perform public.unpost_bank_transaction(t.id);
  update public.bank_transactions
     set posting_kind = p_kind,
         account_id = case when p_kind = 'dues' then null else p_account_id end,
         matched_unit_id = case when p_kind = 'dues' then p_unit_id end,
         vendor_id = case when p_kind = 'expense' then vendor_id end,
         rule_id = null
   where id = t.id;
  return public.post_bank_transaction(t.id);
end $$;
revoke all on function public.change_posted_transaction(uuid, text, uuid, uuid) from public, anon;
grant execute on function public.change_posted_transaction(uuid, text, uuid, uuid) to authenticated;

-- Imports -----------------------------------------------------------------------------------------------------------------
alter table public.import_rows drop constraint import_rows_created_table_check;
alter table public.import_rows add constraint import_rows_created_table_check
  check (created_table is null or created_table in ('journal_entries', 'expenses', 'assessment_charges', 'unit_owners', 'vendors', 'bank_transactions'));

-- Which bank feed an unsorted past transaction waits in: the bank that uses the chosen cash account.
create or replace function public.import_feed_connection(p_association_id uuid, p_cash_account_id uuid)
returns uuid language sql stable security definer set search_path = ''
as $$
  select c.id from public.bank_connections c
   where c.association_id = p_association_id and c.cash_account_id = p_cash_account_id and c.fund_id is not null
   order by (c.status = 'disconnected'), c.created_at desc limit 1
$$;
revoke all on function public.import_feed_connection(uuid, uuid) from public, anon, authenticated;

-- A year no one has set up is made when it is needed. A date far from today is more likely a typo, and a year that would
-- overlap one already there needs a person.
create or replace function public.import_year_addable(p_association_id uuid, p_date date)
returns boolean language sql stable security definer set search_path = ''
as $$
  with e as (
    select (make_date(extract(year from p_date)::int, coalesce(a.fiscal_year_end_month, 12), 1) + interval '1 month' - interval '1 day')::date as d
      from public.associations a where a.id = p_association_id
  ), y as (
    select case when d < p_date then (d + 1 + interval '1 year' - interval '1 day')::date else d end as ends_on from e
  )
  select p_date between current_date - interval '10 years' and current_date + interval '1 year'
     and not exists (select 1 from public.fiscal_years f, y
                      where f.association_id = p_association_id
                        and f.starts_on <= y.ends_on and f.ends_on > (y.ends_on - interval '1 year')::date)
$$;
revoke all on function public.import_year_addable(uuid, date) from public, anon, authenticated;

-- Patches the current definitions, and stops if any piece is not where it is expected.
create function pg_temp.patch(p_fn regprocedure, p_pairs text[])
returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. array_length(p_pairs, 1) loop
    if position(p_pairs[i][1] in v) = 0 then raise exception 'patch % of % not found', i, p_fn; end if;
    v := replace(v, p_pairs[i][1], p_pairs[i][2]);
  end loop;
  execute v;
end $$;

select pg_temp.patch('public.unpost_bank_transaction(uuid)', array[array[
  $p$update public.bank_transactions set journal_entry_id = null where id = t.id;$p$,
  $p$update public.bank_transactions set journal_entry_id = null where id = t.id;
  -- The other half of a transfer goes back to waiting: nothing covers it any more.
  update public.bank_transactions set posting_kind = null, excluded_at = null, transfer_match_id = null where transfer_match_id = t.id;$p$]]);

select pg_temp.patch('public.post_bank_transaction(uuid)', array[array[
  $p$  v_fy := public.ensure_fiscal_year(t.association_id, t.posted_on);$p$,
  $p$  if exists (select 1 from public.starting_balances s
              where s.cash_account_id = c.cash_account_id and t.posted_on < s.starts_on and public.starting_balance_stands(s.entry_id)) then
    raise exception 'this is from before your books begin, so it is already in your starting balance. Choose Not for the books'
      using errcode = '22023';
  end if;

  v_fy := public.ensure_fiscal_year(t.association_id, t.posted_on);$p$]]);

select pg_temp.patch('public.import_create_account(uuid,text,text,boolean)', array[
  array[$p$  if p_is_exempt is null then
    raise exception 'say whether this counts toward the association''s tax-exempt activity' using errcode = '22023', hint = 'exempt_required';
  end if;
$p$, ''],
  array[$p$'expense', false, p_is_exempt) returning$p$, $p$'expense', false, coalesce(p_is_exempt, true)) returning$p$],
  -- No answer: a suggestion that Taxes asks the board to confirm.
  array[$p$'income', false, p_is_exempt, now(), auth.uid()) returning$p$,
        $p$'income', false, coalesce(p_is_exempt, v_name ~* '\m(assessments?|dues|late fees?)\M'),
            case when p_is_exempt is not null then now() end, case when p_is_exempt is not null then auth.uid() end) returning$p$]]);

select pg_temp.patch('public.import_validate(uuid)', array[
  array[$p$  v_pct_left_out boolean := false;$p$, $p$  v_pct_left_out boolean := false;
  v_plan text;
  v_later boolean;
  v_feed uuid;
  v_left_out integer := 0;
  v_unsorted integer := 0;$p$],
  array[$p$    if coalesce(o ->> 'mapping_confirmed', '') <> 'true' then
      v_batch_errors := public.import_err(v_batch_errors, 'account_map', 'mapping_unconfirmed', 'Confirm that each category is matched to the right account. Walkup does not guess what counts toward your tax-exempt activity.');
    end if;
$p$, ''],
  array[$p$     where b2.association_id = b.association_id and b2.kind = 'opening_accounts' and b2.status = 'committed';$p$,
        $p$     where b2.association_id = b.association_id and b2.kind = 'opening_accounts' and b2.status = 'committed';
    v_open_date := greatest(v_open_date, (select s.starts_on - 1 from public.starting_balances s
                     where s.cash_account_id = v_cash.id and public.starting_balance_stands(s.entry_id)));
    v_feed := public.import_feed_connection(b.association_id, v_cash.id);$p$],
  array[$p$      if v_fy.id is null then
        v_batch_errors := public.import_err(v_batch_errors, 'as_of', 'fiscal_year_missing', 'No fiscal year covers that date. Add the year first.');$p$,
        $p$      if v_fy.id is null and not public.import_year_addable(b.association_id, v_as_of) then
        v_batch_errors := public.import_err(v_batch_errors, 'as_of', 'fiscal_year_missing', 'Walkup can''t set up a year for that date. Check the date.');$p$],
  array[$p$    if b.kind = 'opening_accounts' and v_as_of is not null and exists ($p$,
        $p$    if b.kind = 'opening_accounts' and exists (
         select 1 from public.starting_balances s where s.association_id = b.association_id and public.starting_balance_stands(s.entry_id)) then
      v_batch_errors := public.import_err(v_batch_errors, 'as_of', 'starting_balance_exists', 'You already confirmed a starting balance for your bank, so importing one would count it twice.');
    end if;
    if b.kind = 'opening_accounts' and v_as_of is not null and exists ($p$],
  array[$p$    if r.decision = 'skip' then$p$,
        $p$    v_plan := case when b.kind = 'transactions' then o -> 'plan_map' ->> lower(btrim(coalesce(m ->> 'category_key', ''))) end;
    v_later := b.kind = 'transactions' and (coalesce(btrim(m ->> 'category_key'), '') = '' or v_plan = 'later');
    if r.decision <> 'skip' and v_plan = 'skip' then v_left_out := v_left_out + 1; end if;
    if r.decision = 'skip' or v_plan = 'skip' then$p$],
  array[$p$        if v_fy.id is null then errs := public.import_err(errs, 'date', 'fiscal_year_missing', 'No fiscal year covers this date. Add the year first.');$p$,
        $p$        if v_fy.id is null and not public.import_year_addable(b.association_id, v_date) then errs := public.import_err(errs, 'date', 'fiscal_year_missing', 'Walkup can''t set up a year for this date. Check the date.');$p$],
  array[$p$      if v_acc_key = '' then errs := public.import_err(errs, 'category', 'category_missing', 'This row has no category.');$p$,
        $p$      if v_later then
        if v_feed is null then errs := public.import_err(errs, 'category', 'category_missing', 'This row has no category, and no bank is connected to this account, so there is nowhere to sort it later. Add a category.'); end if;$p$],
  array[$p$        v_by := jsonb_set(v_by, array[v_acct.id::text]$p$,
        $p$        if v_later then v_unsorted := v_unsorted + 1; else
        v_by := jsonb_set(v_by, array[v_acct.id::text]$p$],
  array[$p$+ abs(v_amt))::numeric(14,2)::text));$p$, $p$+ abs(v_amt))::numeric(14,2)::text));
        end if;$p$],
  array[$p$      'by_account', v_by,$p$, $p$      'left_out', v_left_out, 'unsorted', v_unsorted,
      'by_account', v_by,$p$]]);

select pg_temp.patch('public.import_commit(uuid,text)', array[
  array[$p$      select f.id into v_fy from public.import_fiscal_year(b.association_id, v_date) f;
      select * into v_acct$p$,
        $p$      -- No category yet: it waits in the bank feed, where sorting happens.
      if coalesce(btrim(m ->> 'category_key'), '') = '' or o -> 'plan_map' ->> lower(btrim(m ->> 'category_key')) = 'later' then
        insert into public.bank_transactions (association_id, bank_connection_id, plaid_transaction_id, posted_on, amount, description, pending)
        values (b.association_id, public.import_feed_connection(b.association_id, v_cash), 'import:' || r.id::text, v_date, v_amt, left(m ->> 'description', 300), false)
        returning id into v_created;
        update public.import_rows set status = 'committed', created_table = 'bank_transactions', created_id = v_created where id = r.id;
        v_n := v_n + 1;
        continue;
      end if;
      v_fy := public.ensure_fiscal_year(b.association_id, v_date);
      select * into v_acct$p$],
  array[$p$select f.id into v_fy from public.import_fiscal_year(b.association_id, v_date) f;$p$,
        $p$v_fy := public.ensure_fiscal_year(b.association_id, v_date);$p$]]);

select pg_temp.patch('public.import_undo(uuid)', array[
  array[$p$    if b.kind = 'opening_units' and exists ($p$,
        $p$    if exists (
         select 1 from public.import_rows x join public.bank_transactions t on t.id = x.created_id
          where x.batch_id = b.id and x.status = 'committed' and x.created_table = 'bank_transactions'
            and (t.journal_entry_id is not null or t.transfer_match_id is not null)) then
      raise exception 'some of these were sorted in the bank feed since; undo those postings first' using errcode = '22023', hint = 'in_use';
    end if;
    if b.kind = 'opening_units' and exists ($p$],
  array[$p$        if r.created_table = 'expenses' then delete from public.expenses where id = r.created_id;$p$,
        $p$        if r.created_table = 'expenses' then delete from public.expenses where id = r.created_id;
        elsif r.created_table = 'bank_transactions' then delete from public.bank_transactions where id = r.created_id;$p$]]);
