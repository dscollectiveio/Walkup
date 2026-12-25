import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { freshDb } from "./harness";

const MIGRATIONS = path.resolve(import.meta.dirname, "../../supabase/migrations");

describe("migrations", () => {
  it("apply cleanly from empty", async () => {
    const db = await freshDb();
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_tables where schemaname = 'public'`,
    );
    expect(rows[0].n).toBeGreaterThan(0);
    await db.close();
  });

  it("declare money columns as numeric(14,2) and never floating point", async () => {
    const db = await freshDb();

    const { rows: floats } = await db.query<{ table_name: string; column_name: string; data_type: string }>(
      `select table_name, column_name, data_type
         from information_schema.columns
        where table_schema = 'public'
          and data_type in ('real', 'double precision')`,
    );
    expect(floats).toEqual([]);

    // Every numeric column is either money (14,2) or a percentage/rate.
    const { rows: numerics } = await db.query<{
      table_name: string;
      column_name: string;
      numeric_precision: number;
      numeric_scale: number;
    }>(
      // Base tables only. A view's sum() reports null precision, which says
      // nothing about how the underlying money is stored.
      `select c.table_name, c.column_name, c.numeric_precision, c.numeric_scale
         from information_schema.columns c
         join information_schema.tables t
           on t.table_schema = c.table_schema and t.table_name = c.table_name
        where c.table_schema = 'public'
          and t.table_type = 'BASE TABLE'
          and c.data_type = 'numeric'
        order by 1, 2`,
    );

    const allowed = new Set(["14,2", "9,6", "6,4", "14,6"]);
    const offenders = numerics.filter(
      (c) => !allowed.has(`${c.numeric_precision},${c.numeric_scale}`),
    );
    expect(offenders).toEqual([]);

    await db.close();
  });

  it("scope every association-owned table with association_id", async () => {
    const db = await freshDb();

    // Global reference data and the append-only log are the documented
    // exceptions: tax_parameters is not association-scoped, and audit_log
    // carries association_id without a foreign key so it outlives its subject.
    // platform_admins, insurance_partners (0041), tax_form_templates (0042)
    // and tax_form_links (0048) are global by design and writable only by a
    // platform admin. billing_webhook_events (0062) is Stripe's event-id log:
    // mfa_recovery_codes and mfa_recovery_lockouts (0078) belong to a login, not an association; so do trusted_devices,
    // trusted_sessions, terms_acceptances and trial_emails (0118).
    // read_only_switch (0120) is one row for the whole of Walkup.
    // global because an event can arrive before its association is known; it
    // carries a nullable association_id, so it passes without an entry here.
    const { rows } = await db.query<{ table_name: string }>(
      `select t.table_name
         from information_schema.tables t
        where t.table_schema = 'public'
          and t.table_type = 'BASE TABLE'
          and t.table_name not in ('associations', 'tax_parameters', 'platform_admins', 'insurance_partners', 'tax_form_templates', 'tax_form_links', 'state_waitlist', 'mfa_recovery_codes', 'mfa_recovery_lockouts', 'trusted_devices', 'trusted_sessions', 'terms_acceptances', 'trial_emails', 'read_only_switch')
          and not exists (
            select 1 from information_schema.columns c
             where c.table_schema = 'public'
               and c.table_name = t.table_name
               and c.column_name = 'association_id')
        order by 1`,
    );
    expect(rows.map((r) => r.table_name)).toEqual([]);

    await db.close();
  });

  it("let authenticated execute every function a deferred trigger calls", async () => {
    // Regression for 0007/0012. Postgres does not check EXECUTE privilege when
    // a trigger FIRES, but a trigger body calling another function makes an
    // ordinary, privilege-checked call — as the current user, which at commit
    // time is `authenticated`. Revoking check_entry_balanced therefore
    // disabled every ledger write in production while the local suite stayed
    // green, because PGlite resolves deferred-trigger privileges differently.
    //
    // This is a static assertion precisely because the runtime behaviour is
    // the part PGlite cannot be trusted to reproduce.
    const db = await freshDb();
    const required = [
      "public.check_entry_balanced(uuid)",
      "public.tg_lines_balanced()",
      "public.tg_entry_balanced()",
      "public.tg_ownership_sums_to_100()",
      "public.tg_allocation_within_payment()",
    ];

    for (const fn of required) {
      const { rows } = await db.query<{ ok: boolean }>(
        `select has_function_privilege('authenticated', $1, 'execute') as ok`,
        [fn],
      );
      expect(rows[0].ok, `authenticated must be able to execute ${fn}`).toBe(true);
    }

    // anon must NOT be able to reach them.
    const { rows: anon } = await db.query<{ ok: boolean }>(
      `select has_function_privilege('anon', 'public.check_entry_balanced(uuid)', 'execute') as ok`,
    );
    expect(anon[0].ok).toBe(false);

    await db.close();
  });

  it("let authenticated execute every function a 0053 INVOKER RPC or trigger calls as the caller", async () => {
    // DECISIONS #21: an INVOKER function's inner calls are privilege-checked
    // as the caller (repairs-spec §17.2). Static, for the same reason as above.
    const db = await freshDb();
    const required = [
      "public.bill_next_due(date, public.bill_frequency, smallint)",
      "public.upkeep_next_due(date, integer, integer)",
      "public.is_board(uuid)",
      "public.current_person_id(uuid)",
      "public.ticket_visible_to_caller(uuid, uuid)",
      "public.ticket_association_id(uuid)",
      "public.mark_upkeep_done(uuid, date, numeric, uuid, text, uuid)",
      "public.insurance_premium_bill_advance(uuid, date)",
    ];
    for (const fn of required) {
      const { rows } = await db.query<{ ok: boolean }>(
        `select has_function_privilege('authenticated', $1, 'execute') as ok`,
        [fn],
      );
      expect(rows[0].ok, `authenticated must be able to execute ${fn}`).toBe(true);
    }
    await db.close();
  });

  it("let anon execute none of the functions 0053 creates", async () => {
    const sql = await readFile(path.join(MIGRATIONS, "0053_repairs_v2.sql"), "utf8");
    const names = [...new Set([...sql.matchAll(/create or replace function public\.([a-z0-9_]+)\(/g)].map((m) => m[1]))];
    expect(names.length).toBeGreaterThan(40);

    const db = await freshDb();
    const { rows } = await db.query<{ fn: string; anon: boolean; auth: boolean }>(
      `select p.oid::regprocedure::text as fn,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as auth
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = any($1::text[])`,
      [names],
    );
    expect(rows.length).toBeGreaterThanOrEqual(names.length);
    expect(rows.filter((r) => r.anon).map((r) => r.fn)).toEqual([]);
    expect(rows.filter((r) => !r.auth).map((r) => r.fn)).toEqual([]);
    await db.close();
  });

  it("never let the anon role execute a SECURITY DEFINER function", async () => {
    // Postgres grants EXECUTE to PUBLIC on every new function, so a SECURITY
    // DEFINER function is callable over /rest/v1/rpc without signing in unless
    // someone remembers to revoke it (0023, 0043). This catches the forgetting.
    const db = await freshDb();
    const { rows } = await db.query<{ fn: string }>(
      `select p.oid::regprocedure::text as fn
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.prosecdef
          and has_function_privilege('anon', p.oid, 'execute')
        order by 1`,
    );
    // The only signed-out functions: 0055 (DECISIONS #36) added the signed-out
    // unsubscribe page, behind a 48-byte token: email_preference_for_token and
    // email_unsubscribe. The landing waitlist function (0049, DECISIONS #34)
    // was dropped by 0111 (DECISIONS #59). Anything else here is a forgotten revoke.
    expect(rows.map((r) => r.fn)).toEqual([
      "email_preference_for_token(text)",
      "email_unsubscribe(text,text,boolean)",
    ]);
    await db.close();
  });

  it("never let anon execute ANY public function except the two signed-out ones", async () => {
    // Widened from SECURITY DEFINER only (REVIEW-1 #12): a pure helper or a
    // trigger function that nobody revoked is still callable at /rest/v1/rpc.
    const db = await freshDb();
    const { rows } = await db.query<{ fn: string }>(
      `select p.oid::regprocedure::text as fn
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.prokind = 'f'
          and has_function_privilege('anon', p.oid, 'execute')
        order by 1`,
    );
    expect(rows.map((r) => r.fn)).toEqual([
      "email_preference_for_token(text)",
      "email_unsubscribe(text,text,boolean)",
    ]);
    await db.close();
  });

  it("pin search_path on every public function", async () => {
    const db = await freshDb();
    const { rows } = await db.query<{ fn: string }>(
      `select p.oid::regprocedure::text as fn
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.prokind = 'f'
          and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
        order by 1`,
    );
    expect(rows.map((r) => r.fn)).toEqual([]);
    await db.close();
  });

  it("never cascade a delete from associations into financial history", async () => {
    const db = await freshDb();
    const { rows } = await db.query<{ table_name: string; constraint_name: string }>(
      `select tc.table_name, tc.constraint_name
         from information_schema.table_constraints tc
         join information_schema.referential_constraints rc
           on rc.constraint_name = tc.constraint_name
         join information_schema.constraint_column_usage ccu
           on ccu.constraint_name = tc.constraint_name
        where tc.constraint_type = 'FOREIGN KEY'
          and ccu.table_name = 'associations'
          and rc.delete_rule <> 'RESTRICT'
        order by 1`,
    );
    expect(rows).toEqual([]);
    await db.close();
  });
});
