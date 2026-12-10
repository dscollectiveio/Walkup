-- Walkup migration 0099: "Not dues" on the HOA Dues tab.
-- A deposit the board says is not dues (once, or always for a payer) stops appearing in Needs you.
-- It stays on the bank feed, uncategorized, so interest and refunds are still booked there.
-- RLS: board can read; board_admin can add and remove. Same shape as bank_categorization_rules (0035).

create table public.dues_deposit_ignores (
  id                  uuid primary key default gen_random_uuid(),
  association_id      uuid not null references public.associations(id) on delete restrict,
  -- Exactly one of the two: this one deposit, or every deposit whose payee key contains the pattern.
  bank_transaction_id uuid references public.bank_transactions(id) on delete cascade,
  pattern             text check (pattern is null or length(trim(pattern)) >= 3),
  created_at          timestamptz not null default now(),
  created_by          uuid references auth.users(id),
  check ((bank_transaction_id is null) <> (pattern is null)),
  unique (association_id, bank_transaction_id),
  unique (association_id, pattern)
);

alter table public.dues_deposit_ignores enable row level security;

create policy dues_deposit_ignores_select on public.dues_deposit_ignores
  for select to authenticated
  using (public.can_read_financials(association_id));

create policy dues_deposit_ignores_insert on public.dues_deposit_ignores
  for insert to authenticated
  with check (public.has_role_in(association_id, array['board_admin']::public.app_role[]));

create policy dues_deposit_ignores_delete on public.dues_deposit_ignores
  for delete to authenticated
  using (public.has_role_in(association_id, array['board_admin']::public.app_role[]));

create trigger audit_dues_deposit_ignores
  after insert or update or delete on public.dues_deposit_ignores
  for each row execute function public.tg_audit();
