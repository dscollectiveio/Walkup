-- ============================================================================
-- Walkup: migration 0112: the legal name can be added later
--
-- WHY. Building setup asks only for the address and the units (requirements
-- sheet v9, rows 1.024 and 0.001). The legal name is asked on the first Taxes
-- screen, where it matters. The short name must never be copied into it: a
-- made-up legal name could end up on a tax form.
--
-- WHAT. associations.legal_name may be null, meaning "not added yet". Existing
-- names are untouched. create_association_and_owner() needs no change: it
-- passes the value through. A blank string is still refused, so there is one
-- way to say "missing".
-- ============================================================================

alter table public.associations alter column legal_name drop not null;

alter table public.associations
  add constraint associations_legal_name_not_blank
  check (legal_name is null or btrim(legal_name) <> '') not valid;

comment on column public.associations.legal_name is
  'The name on the declaration. Null until the board adds it (0112). Never filled from display_name.';
