-- ============================================================================
-- "Utility" is a kind of work (src/lib/contractors/trades.ts). ComEd and
-- Peoples Gas are utilities: set them to it. A utility owes no paperwork, so
-- the app leaves it out of every missing-paperwork check and count.
-- trades is a text[] of slugs, not an enum, so only the data changes here.
-- ============================================================================

update public.vendors
   set trades = array['utility']
 where name ~* '^\s*(comed|commonwealth edison|peoples gas)\y'
   and not ('utility' = any(trades));
