-- ============================================================================
-- Walkup — migration 0111: close the other-states waitlist
--
-- WHY. Walkup now opens to every state (requirements sheet, step 1, rows 2 to 4;
-- DECISIONS #59). Nobody needs to leave an email to be told "when it reaches
-- your state", so the landing form is gone. The one signed-out write path it
-- used, join_state_waitlist(), goes with it: one less function the public key
-- can call (DECISIONS #34 allowed it only as the single exception).
--
-- WHAT.
--   * Drops public.join_state_waitlist(text, text, text).
--   * KEEPS public.state_waitlist and its rows: they are real people who asked
--     to be told, and Doug may want to email them that their state is open. The
--     table keeps RLS on with no policies, so nobody can reach it through the
--     API; a platform admin reads it by SQL, as before.
-- ============================================================================

drop function if exists public.join_state_waitlist(text, text, text);

comment on table public.state_waitlist is
  'People from outside Illinois who asked to be told when Walkup reached their state. Closed by 0111 (no new rows; Walkup opened to every state). Kept for a one-time "we are open" email. Global, no API access.';
