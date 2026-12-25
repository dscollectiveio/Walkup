-- 0116: the Dues wizard (requirement 2.069). Saves what every unit pays in one go, or nothing at all.
--
-- Each unit gets its own plan (assessment_schedules.unit_id, 0044), which is what charging, statements and "who owes" already
-- read. Nothing is charged here. A plan whose amount and schedule are unchanged is left exactly as it is, and a running plan
-- keeps its start. SECURITY INVOKER: the caller's own row-level security still applies to every row.
create or replace function public.set_unit_dues(p_association_id uuid, p_plans jsonb)
returns integer language plpgsql set search_path = ''
as $$
declare
  p         jsonb;
  v_unit    record;
  v_plan    record;
  v_fund    uuid;
  v_amount  numeric(14,2);
  v_freq    text;
  v_start   date;
  v_step    integer;
  v_changed integer := 0;
begin
  if not public.has_role_in(p_association_id, array['board_admin']::public.app_role[]) then
    raise exception 'only a board admin can set up dues' using errcode = '42501';
  end if;
  if p_plans is null or jsonb_typeof(p_plans) <> 'array' or jsonb_array_length(p_plans) not between 1 and 500 then
    raise exception 'enter what each unit pays' using errcode = '22023', hint = 'no_amounts';
  end if;
  -- Two saves at once would each see a unit without a plan and add one.
  perform 1 from public.associations where id = p_association_id for update;
  -- A building-wide schedule charges every unit already; plans on top of it would charge them twice.
  if exists (select 1 from public.assessment_schedules s
              where s.association_id = p_association_id and s.unit_id is null and not s.is_special
                and (s.ends_on is null or s.ends_on >= current_date)) then
    raise exception 'this building already charges dues with one schedule for everyone' using errcode = '22023', hint = 'building_schedule';
  end if;
  select f.id into v_fund from public.funds f where f.association_id = p_association_id and f.kind = 'operating' order by f.id limit 1;
  if v_fund is null then
    raise exception 'no operating fund' using errcode = '22023', hint = 'no_fund';
  end if;

  for p in select value from jsonb_array_elements(p_plans) loop
    select u.id, u.label into v_unit from public.units u where u.id = (p ->> 'unit_id')::uuid and u.association_id = p_association_id;
    if not found then
      raise exception 'that unit is not in this building' using errcode = '42501';
    end if;
    v_freq := p ->> 'frequency';
    v_step := case v_freq when 'monthly' then 1 when 'quarterly' then 3 when 'annual' then 12 end;
    if v_step is null or coalesce(p ->> 'amount', '') !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$' or (p ->> 'amount')::numeric <= 0 then
      raise exception 'enter an amount above zero' using errcode = '22023', hint = 'amount_bad';
    end if;
    v_amount := (p ->> 'amount')::numeric;
    v_start := (p ->> 'starts_on')::date;
    if v_start is null or extract(day from v_start) <> 1 or (extract(month from v_start)::int - 1) % v_step <> 0
       or v_start < date_trunc('year', current_date - 1)::date or v_start > current_date + interval '2 years' then
      raise exception 'choose when dues start' using errcode = '22023', hint = 'start_bad';
    end if;

    select s.id, s.total_amount, s.frequency, s.starts_on into v_plan
      from public.assessment_schedules s
     where s.association_id = p_association_id and s.unit_id = v_unit.id and not s.is_special and s.ends_on is null
     order by s.starts_on desc limit 1;
    if not found then
      insert into public.assessment_schedules
        (association_id, unit_id, name, frequency, fund_id, allocation_method, starts_on, is_special, total_amount, annual_amount)
      values (p_association_id, v_unit.id, v_unit.label || ' dues', v_freq, v_fund, 'fixed_per_unit', v_start, false, v_amount, v_amount * (12 / v_step));
      v_changed := v_changed + 1;
    elsif v_plan.total_amount is distinct from v_amount or v_plan.frequency <> v_freq then
      update public.assessment_schedules
         set total_amount = v_amount, annual_amount = v_amount * (12 / v_step), frequency = v_freq, starts_on = least(starts_on, v_start)
       where id = v_plan.id;
      v_changed := v_changed + 1;
    end if;
  end loop;
  return v_changed;
end $$;
revoke all on function public.set_unit_dues(uuid, jsonb) from public, anon;
grant execute on function public.set_unit_dues(uuid, jsonb) to authenticated;
