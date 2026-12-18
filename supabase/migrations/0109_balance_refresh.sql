-- ============================================================================
-- 0109: balances are read from what Walkup stored; refreshed on a schedule or by a button
-- ============================================================================
-- Until now a board admin opening Home or Bank Feed made Walkup ask the bank for a live balance (a billed Plaid
-- call) for every connection, on every open. From here the screens only read bank_account_balances (0063), and the
-- live ask happens in two places: a scheduled run every six hours and the admin's "Refresh balances" button.
--
--   * available_balance, account_subtype, iso_currency_code: kept next to the regular balance. "Current" stays the
--     headline (it matches the books); "available" is stored for spendable displays and falls back to current.
--   * bank_balance_refresh_claim(): one shared, database-side limit so two server instances, or the button and the
--     schedule, cannot both pay for a live check within the minimum gap.
-- No token, transaction or ledger row is read or written here.

alter table public.bank_account_balances
  add column available_balance  numeric(14, 2),
  add column account_subtype    text check (account_subtype is null or char_length(account_subtype) <= 40),
  add column iso_currency_code  text check (iso_currency_code is null or char_length(iso_currency_code) <= 8);

alter table public.bank_connections
  add column balance_refresh_at timestamptz;

create or replace function public.record_bank_balances(
  p_connection_id uuid,
  p_accounts      jsonb,
  p_source        text
)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_assoc  uuid;
  v_status text;
  v_rows   integer;
  v_prev   jsonb;
begin
  if p_source not in ('live', 'last_sync', 'sync') then
    raise exception 'unknown balance source' using errcode = '22023';
  end if;
  if p_accounts is null or jsonb_typeof(p_accounts) <> 'array' then
    raise exception 'accounts must be a list' using errcode = '22023';
  end if;

  select association_id, status into v_assoc, v_status
    from public.bank_connections where id = p_connection_id;
  if v_assoc is null then
    raise exception 'bank connection not found' using errcode = 'no_data_found';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
     and not public.has_role_in(v_assoc, array['board_admin']::public.app_role[]) then
    raise exception 'not authorized to record balances for this bank' using errcode = '42501';
  end if;
  if v_status = 'disconnected' then
    return 0;
  end if;

  -- A sync's answer carries no subtype; keep the one a live check learned, so "savings" stays known.
  select coalesce(jsonb_object_agg(plaid_account_id, account_subtype) filter (where account_subtype is not null), '{}'::jsonb)
    into v_prev
    from public.bank_account_balances where bank_connection_id = p_connection_id;

  delete from public.bank_account_balances where bank_connection_id = p_connection_id;

  insert into public.bank_account_balances
    (bank_connection_id, plaid_account_id, association_id, name, mask, account_type, current_balance, available_balance,
     account_subtype, iso_currency_code, as_of, source)
  select p_connection_id,
         a->>'account_id',
         v_assoc,
         left(coalesce(nullif(btrim(a->>'name'), ''), 'Account'), 200),
         left(nullif(a->>'mask', ''), 10),
         left(coalesce(nullif(a->>'type', ''), 'other'), 40),
         case when a->>'current' is null then null else round((a->>'current')::numeric, 2) end,
         case when a->>'available' is null then null else round((a->>'available')::numeric, 2) end,
         left(coalesce(nullif(a->>'subtype', ''), v_prev->>(a->>'account_id')), 40),
         left(nullif(a->>'currency', ''), 8),
         now(),
         p_source
    from jsonb_array_elements(p_accounts) as a
   where coalesce(a->>'account_id', '') <> '';
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;

revoke all on function public.record_bank_balances(uuid, jsonb, text) from public, anon;
grant execute on function public.record_bank_balances(uuid, jsonb, text) to authenticated, service_role;

-- Takes the right to run one live balance check on a connection. True when this caller got it. Only a board admin of
-- the building, or the service role (the scheduled run), may ask; a connection checked less than p_min_seconds ago
-- answers false.
create or replace function public.bank_balance_refresh_claim(p_connection_id uuid, p_min_seconds integer)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_assoc uuid;
  v_rows  integer;
begin
  if p_min_seconds is null or p_min_seconds < 0 or p_min_seconds > 86400 then
    raise exception 'bad gap' using errcode = '22023';
  end if;
  select association_id into v_assoc from public.bank_connections where id = p_connection_id;
  if v_assoc is null then
    raise exception 'bank connection not found' using errcode = 'no_data_found';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
     and not public.has_role_in(v_assoc, array['board_admin']::public.app_role[]) then
    raise exception 'not authorized to refresh balances for this bank' using errcode = '42501';
  end if;
  update public.bank_connections
     set balance_refresh_at = now()
   where id = p_connection_id
     and status = 'active'
     and (balance_refresh_at is null or balance_refresh_at < now() - make_interval(secs => p_min_seconds));
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end $$;

revoke all on function public.bank_balance_refresh_claim(uuid, integer) from public, anon;
grant execute on function public.bank_balance_refresh_claim(uuid, integer) to authenticated, service_role;
