-- Walkup, migration 0121: a record can only link to records in its own building (security review, DECISIONS #71).
-- Money functions checked the caller's role in the building they named, but not that the unit, charge, account, fund or
-- bank connection they were given belonged to it. No data changes: the live database had no such rows.

-- 1. One check for every link. Arguments come in threes: this table's column, the table it points at, that table's column.
create function public.tg_same_building()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_new    jsonb := to_jsonb(new);
  v_old    jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_parent uuid;
  i        integer := 0;
begin
  while i < tg_nargs loop
    if v_new ->> tg_argv[i] is not null
       and (v_old is null or v_new -> tg_argv[i] is distinct from v_old -> tg_argv[i]
            or v_new -> 'association_id' is distinct from v_old -> 'association_id') then
      execute format('select association_id from public.%I where %I = $1', tg_argv[i + 1], tg_argv[i + 2])
        into v_parent using (v_new ->> tg_argv[i])::uuid;
      -- A missing parent is the foreign key's own error.
      if v_parent is not null and v_parent is distinct from (v_new ->> 'association_id')::uuid then
        raise exception 'That belongs to another building. Nothing was saved.' using errcode = '22023', hint = 'other_building';
      end if;
    end if;
    i := i + 3;
  end loop;
  return new;
end $$;
revoke all on function public.tg_same_building() from public, anon, authenticated;

do $do$
declare r record;
begin
  for r in
    select t.relname as child, string_agg(format('%L, %L, %L', a.attname, p.relname, pa.attname), ', ' order by a.attname) as args,
           string_agg(distinct quote_ident(a.attname), ', ') as cols
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_class p on p.oid = c.confrelid
      join pg_attribute a on a.attrelid = t.oid and a.attnum = c.conkey[1]
      join pg_attribute pa on pa.attrelid = p.oid and pa.attnum = c.confkey[1]
     where c.contype = 'f' and cardinality(c.conkey) = 1 and c.connamespace = 'public'::regnamespace
       and exists (select 1 from pg_attribute x where x.attrelid = t.oid and x.attname = 'association_id' and not x.attisdropped)
       and exists (select 1 from pg_attribute x where x.attrelid = p.oid and x.attname = 'association_id' and not x.attisdropped)
     group by t.relname
  loop
    -- The name sorts last, so a table's own, more specific message still comes first.
    execute format('create trigger zz_same_building before insert or update of association_id, %s on public.%I for each row execute function public.tg_same_building(%s)', r.cols, r.child, r.args);
  end loop;
end $do$;

-- 2. Which login a person record belongs to is set by accepting an invite or creating a building, never directly.
create or replace function public.tg_persons_insert_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and new.auth_user_id is not null then
    raise exception 'a login is added by accepting an invite' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if position(p_from in v) = 0 then raise exception '% has changed; update 0121', p_fn; end if;
  execute replace(v, p_from, p_to);
end $$;
select pg_temp.patch('public.tg_persons_self_edit_guard()', 'if (new.auth_user_id is distinct from old.auth_user_id',
$$if new.auth_user_id is distinct from old.auth_user_id and new.auth_user_id is not null then
      raise exception 'a login is added by accepting an invite' using errcode = '42501';
    end if;
    if (new.auth_user_id is distinct from old.auth_user_id$$);
