-- ============================================================================
-- Change the category of a transaction that is already posted, without the
-- board having to Undo the posting and post it again by hand.
--
-- In one transaction: reverse the old journal entry (the books keep both the
-- original and its reversal, as with any correction), file the row under the
-- new account, and post it again. If any step fails, none of it happens.
--
-- Only expense and income postings: those are a pure change of account. Dues,
-- transfers and "not for the books" involve other records (units, payments,
-- the other cash account), so those still go through Undo posting.
-- ============================================================================

create or replace function public.recategorize_bank_transaction(p_transaction_id uuid, p_account_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  t public.bank_transactions%rowtype;
  v_entry uuid;
begin
  select * into t from public.bank_transactions where id = p_transaction_id for update;
  if not found then
    raise exception 'bank transaction not found';
  end if;
  if not public.has_role_in(t.association_id, array['board_admin']::public.app_role[]) then
    raise exception 'not authorized to change bank transactions for this association'
      using errcode = '42501';
  end if;
  if t.journal_entry_id is null then
    raise exception 'this transaction isn''t posted; categorize it instead' using errcode = '22023';
  end if;
  if t.removed_at is not null then
    raise exception 'the bank retracted this transaction, so it can''t be changed here' using errcode = '22023';
  end if;
  if t.posting_kind not in ('expense', 'income') then
    raise exception 'only an expense or other-income posting can change category in place; undo the posting instead'
      using errcode = '22023';
  end if;
  if t.account_id is not distinct from p_account_id then
    return t.journal_entry_id;
  end if;
  if not exists (select 1 from public.accounts a where a.id = p_account_id and a.association_id = t.association_id and a.is_active) then
    raise exception 'that category is not available' using errcode = '22023';
  end if;

  perform public.unpost_bank_transaction(t.id);
  update public.bank_transactions set account_id = p_account_id, rule_id = null where id = t.id;
  v_entry := public.post_bank_transaction(t.id);
  return v_entry;
end $$;

revoke all on function public.recategorize_bank_transaction(uuid, uuid) from public, anon;
grant execute on function public.recategorize_bank_transaction(uuid, uuid) to authenticated;
