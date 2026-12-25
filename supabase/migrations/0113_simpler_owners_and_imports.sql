-- ============================================================================
-- Walkup — migration 0113: simpler owners, ownership shares and imports
-- ============================================================================
-- 1. Two ownership-share changes may share a date: the newer one counts and the
--    earlier one stays in the history. (Only the unique rule goes; no data does.)
-- 2. Spreadsheet imports:
--    * no "took ownership on" question. A new owner gets the stand-in start date
--      1900-01-01, shown as "Owner before Walkup" (src/lib/building/owner-since.ts).
--      A real date is used only when the unit changes hands.
--    * a partly filled percentage column is left out and the preview says so,
--      instead of blocking the import.
--    * a sixth unfinished import cancels the oldest draft instead of being refused.
-- Each function is patched from its current definition, like 0082, and a patch that
-- finds nothing (or two places) fails. Who may call them, and every check they make
-- on the caller, is unchanged.
-- ============================================================================

alter table public.ownership_amendments
  drop constraint if exists ownership_amendments_association_id_effective_from_key;
create index if not exists ownership_amendments_association_effective_idx
  on public.ownership_amendments (association_id, effective_from desc, created_at desc);

comment on column public.unit_owners.effective_from is
  'First day of ownership. 1900-01-01 is a stand-in meaning the date was not asked: they owned the unit before Walkup.';

create function pg_temp.patch_function(p_fn regprocedure, p_edits text[]) returns void language plpgsql as $f$
declare v_def text := pg_get_functiondef(p_fn); i integer;
begin
  for i in 1 .. array_length(p_edits, 1) loop
    if (length(v_def) - length(replace(v_def, p_edits[i][1], ''))) <> length(p_edits[i][1]) then
      raise exception '%: edit % must match exactly once', p_fn, i;
    end if;
    v_def := replace(v_def, p_edits[i][1], p_edits[i][2]);
  end loop;
  execute v_def;
end $f$;

select pg_temp.patch_function('public.import_start(uuid, text, text, text, uuid, integer)'::regprocedure, array[
  [$a$  if (select count(*) from public.import_batches b
       where b.association_id = p_association_id and b.status in ('uploaded', 'validated')) >= 5 then
    raise exception 'finish or cancel an earlier import first' using errcode = '53400', hint = 'too_many_open';
  end if;
$a$,
   $b$  -- Starting a new one never makes the person tidy up first: the oldest drafts beyond the newest four are cancelled.
  for v_old in
    select b.id from public.import_batches b
     where b.association_id = p_association_id and b.status in ('uploaded', 'validated')
     order by b.created_at desc, b.id offset 4
  loop
    perform public.import_cancel(v_old);
  end loop;
$b$],
  [$a$declare v_id uuid; v_prev uuid;$a$,
   $b$declare v_id uuid; v_prev uuid; v_old uuid;$b$]
]);

select pg_temp.patch_function('public.import_validate(uuid)'::regprocedure, array[
  [$a$    if public.import_date(o ->> 'effective_from') is null then
      v_batch_errors := public.import_err(v_batch_errors, 'effective_from', 'date_missing', 'Enter the date these owners took ownership (use the earliest date you are sure of).');
    end if;
$a$,
   $b$$b$],
  [$a$  v_live boolean;
begin$a$,
   $b$  v_live boolean;
  v_pct_left_out boolean := false;
begin$b$],
  [$a$if v_unit_pct ? v_label and (v_unit_pct ->> v_label)::numeric <> v_pct then$a$,
   $b$if v_unit_pct ? v_label and (v_unit_pct ->> v_label)::numeric <> v_pct and not coalesce((o ->> 'skip_percentages')::boolean, false) then$b$],
  [$a$      v_batch_errors := public.import_err(v_batch_errors, 'ownership_percent', 'percent_incomplete', 'Give an ownership percentage for every unit, or for none. Percentages must cover all units.');
$a$,
   $b$      -- Partly filled in: the percentages are left out and the preview says so. Nothing is guessed, and nothing else waits.
      v_pct_left_out := true;
$b$],
  [$a$      'percent_total', case when v_unit_pct <> '{}'::jsonb then v_pct_total::text end)$a$,
   $b$      'percent_total', case when v_unit_pct <> '{}'::jsonb and not v_pct_left_out then v_pct_total::text end,
      'percent_left_out', v_pct_left_out)$b$]
]);

select pg_temp.patch_function('public.import_commit(uuid, text)'::regprocedure, array[
  [$a$  v_start date;
$a$,
   $b$  v_start date;
  v_from date;
$b$],
  [$a$    v_start := (o ->> 'effective_from')::date;
$a$,
   $b$    -- Only asked when a unit changes hands; today when it was left blank.
    v_start := coalesce(public.import_date(o ->> 'effective_from'), public.email_today());
$b$],
  [$a$          insert into public.unit_owners (association_id, unit_id, person_id, effective_from)
          values (b.association_id, v_unit, v_person, v_start) returning id into v_created;$a$,
   $b$          -- A unit that had an earlier owner has changed hands, so the date is real. Otherwise nobody was asked: the
          -- stand-in date is saved, which the app shows as "Owner before Walkup".
          v_from := case when exists (select 1 from public.unit_owners uo where uo.unit_id = v_unit and uo.effective_to is not null)
                         then v_start else date '1900-01-01' end;
          insert into public.unit_owners (association_id, unit_id, person_id, effective_from)
          values (b.association_id, v_unit, v_person, v_from) returning id into v_created;$b$],
  [$a$if v_pct is not null and not coalesce((o ->> 'skip_percentages')::boolean, false) then$a$,
   $b$if v_pct is not null and not coalesce((o ->> 'skip_percentages')::boolean, false)
       and not coalesce((s ->> 'percent_left_out')::boolean, false) then$b$]
]);

drop function pg_temp.patch_function(regprocedure, text[]);
