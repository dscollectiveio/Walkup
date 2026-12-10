-- ============================================================================
-- Web contractor searches: 25 a day per building (was 12).
-- Mirrors AI_DAILY_LIMITS in src/lib/ai/kinds.ts; a unit test compares the two.
-- Only the contractor_search arm changes.
-- ============================================================================

create or replace function public.ai_daily_limit(p_kind text)
returns integer
language plpgsql immutable set search_path = '' as $$
begin
  return case p_kind
    when 'insurance_read'    then 20
    when 'insurance_summary' then 20
    when 'insurance_market'  then 6
    when 'insurance_draft'   then 40
    when 'ticket_triage'     then 60
    when 'contractor_search' then 25
    when 'contractor_draft'  then 40
    when 'bid_read'          then 25
    when 'coi_read'          then 25
    when 'document_classify' then 200
    else null
  end;
end $$;
