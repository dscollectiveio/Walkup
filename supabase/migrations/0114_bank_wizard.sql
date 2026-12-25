-- 0114: the Bank wizard (requirements 2.004, 2.044, 2.049).
--
-- * associations.books_start_on: the date the board picked for the books to begin. Empty until a bank is connected or a
--   date is chosen.
-- * bank_connections.history_complete_at: when the bank finished sending its history. Plaid sends the last month first and
--   the rest later, so "money in since January" is only true after this.
-- * set_books_year_end(): changes the last month of the books year AND moves the year row to match, before anything is in the
--   books. Refuses afterwards.
-- * bank_money_summary(): settled money in and out of the connected cash accounts since a date. Reads only, as the caller.

alter table public.associations add column if not exists books_start_on date;
comment on column public.associations.books_start_on is 'First day the board wants bank activity from. Null until chosen or a bank is connected.';

alter table public.bank_connections add column if not exists history_complete_at timestamptz;
comment on column public.bank_connections.history_complete_at is 'When Plaid reported the full transaction history was available and Walkup had read all of it.';
-- Banks synced before this column existed have long had their history.
update public.bank_connections set history_complete_at = last_synced_at
 where history_complete_at is null and last_synced_at is not null;

create or replace function public.set_books_year_end(p_association_id uuid, p_end_month integer)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_now integer;
  v_start date;
  v_end date;
begin
  if not public.has_role_in(p_association_id, array['board_admin']::public.app_role[]) then
    raise exception 'only a board admin can change the books year' using errcode = '42501';
  end if;
  if p_end_month is null or p_end_month not between 1 and 12 then
    raise exception 'choose a month from January to December' using errcode = '22023';
  end if;
  select a.fiscal_year_end_month into v_now from public.associations a where a.id = p_association_id for update;
  if v_now = p_end_month then return; end if;

  -- Moving a year under entries, or under a second or closed year, would change reports already relied on.
  if exists (select 1 from public.journal_entries e where e.association_id = p_association_id)
     or exists (select 1 from public.fiscal_years y where y.association_id = p_association_id and y.status = 'closed')
     or (select count(*) from public.fiscal_years y where y.association_id = p_association_id) > 1 then
    raise exception 'the books have already started, so the year cannot be moved' using errcode = '22023', hint = 'books_started';
  end if;

  v_end := (make_date(extract(year from current_date)::int, p_end_month, 1) + interval '1 month' - interval '1 day')::date;
  if v_end < current_date then
    v_end := (make_date(extract(year from current_date)::int + 1, p_end_month, 1) + interval '1 month' - interval '1 day')::date;
  end if;
  v_start := (date_trunc('month', v_end) - interval '11 months')::date;

  update public.associations set fiscal_year_end_month = p_end_month where id = p_association_id;
  update public.fiscal_years
     set starts_on = v_start,
         ends_on = v_end,
         label = case when p_end_month = 12 then extract(year from v_end)::text
                      else extract(year from v_start)::text || '–' || extract(year from v_end)::text end
   where association_id = p_association_id;
end $$;
revoke all on function public.set_books_year_end(uuid, integer) from public, anon;
grant execute on function public.set_books_year_end(uuid, integer) to authenticated;

create or replace function public.bank_money_summary(p_association_id uuid, p_from date)
returns table (money_in numeric, money_out numeric, transactions bigint, first_on date, last_on date)
language sql stable security invoker set search_path = ''
as $$
  select coalesce(sum(t.amount) filter (where t.amount > 0), 0),
         coalesce(-sum(t.amount) filter (where t.amount < 0), 0),
         count(*), min(t.posted_on), max(t.posted_on)
    from public.bank_transactions t
    join public.bank_connections c on c.id = t.bank_connection_id and c.status <> 'disconnected'
   where t.association_id = p_association_id
     and t.posted_on >= p_from
     and not t.pending
     and t.removed_at is null
     -- Cash accounts only: card purchases and loan entries are not money in or out of the bank.
     and not exists (
       select 1 from public.bank_account_balances b
        where b.bank_connection_id = t.bank_connection_id
          and b.plaid_account_id = t.plaid_account_id
          and b.account_type <> 'depository')
$$;
revoke all on function public.bank_money_summary(uuid, date) from public, anon;
grant execute on function public.bank_money_summary(uuid, date) to authenticated;
