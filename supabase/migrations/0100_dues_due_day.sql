-- Walkup migration 0100: one due day for the whole association.
-- Every installment's due date, the reminders' "past due" test and the owner's payment instructions read this one number.
-- Default 1 keeps today's behavior (a charge is due on the first day of its period).
-- RLS: nothing new. associations_select lets members read it, associations_update is board_admin only (0002, 0033).

alter table associations
  add column dues_due_day smallint not null default 1 check (dues_due_day between 1 and 28);

comment on column associations.dues_due_day is
  'Day of the month dues are due. Monthly plans: that day of every month. Quarterly: that day of the first month of the quarter. Annual: that day of January. 1 to 28 so every month has it.';
