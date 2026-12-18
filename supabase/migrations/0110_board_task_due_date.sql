-- ============================================================================
-- 0110: an optional due date on a board task (Dashboard, Your list)
-- ============================================================================
-- A task could be named, owned and ticked, but never late. due_on is the day it should be done by, in the
-- building's calendar (a plain date, no time zone). Optional: undated tasks behave exactly as before. No existing
-- row changes; the audit trigger from 0017 already covers the new column.

alter table public.board_tasks
  add column due_on date;
