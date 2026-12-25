import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed, type Fixture } from "./fixtures";

/** Migration 0111: the other-states waitlist is closed; its rows are kept and still unreachable through the API. */
describe("state waitlist after 0111", () => {
  let db: PGlite;
  let f: Fixture;

  beforeEach(async () => {
    db = await freshDb();
    f = await seed(db);
  });
  afterEach(async () => {
    await db.close();
  });

  it("no longer has the signed-out join function", async () => {
    const { rows } = await db.query(`select 1 from pg_proc where proname = 'join_state_waitlist'`);
    expect(rows).toEqual([]);
  });

  it("keeps the table, with nobody able to read or write it through the API", async () => {
    await db.exec(`insert into public.state_waitlist (email, state_code) values ('pat@example.com', 'WI')`);
    await db.exec(`set role anon;`);
    const anonRows = await db.query(`select * from public.state_waitlist`);
    await expect(db.query(`insert into public.state_waitlist (email, state_code) values ('x@example.com', 'WI')`)).rejects.toThrow();
    await db.exec(`reset role;`);
    expect(anonRows.rows).toEqual([]);
    const boardRows = await asUser(db, f.cyUser, () => db.query(`select * from public.state_waitlist`));
    expect(boardRows.rows).toEqual([]);
  });
});
