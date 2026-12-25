import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb } from "./harness";
import { seed } from "./fixtures";

/** Migration 0112: a building can start without its legal name, and nothing makes one up. */
describe("legal name after 0112", () => {
  let db: PGlite;
  const user = "99990000-0000-0000-0000-000000000009";
  beforeEach(async () => {
    db = await freshDb();
    await seed(db);
    await db.query(`insert into auth.users (id, email) values ($1::uuid, 'wizard@example.test')`, [user]);
  });
  afterEach(async () => {
    await db.close();
  });

  const create = (legal: string | null) =>
    asUser(db, user, async () => {
      const { rows } = await db.query<{ id: string }>(`select public.create_association_and_owner($1, '12 Elm', 'TX', 'Pat Lee', 'wizard@example.test') as id`, [legal]);
      return rows[0].id;
    });

  it("creates the building with the legal name empty, then lets its admin add address and units", async () => {
    const id = await create(null);
    await asUser(db, user, async () => {
      const { rows } = await db.query(`select legal_name, display_name from public.associations where id = $1::uuid`, [id]);
      expect(rows).toEqual([{ legal_name: null, display_name: "12 Elm" }]);
      const saved = await db.query(`update public.associations set street_address = '12 Elm St' where id = $1::uuid returning id`, [id]);
      expect(saved.rows).toHaveLength(1);
      await db.query(`insert into public.units (association_id, label, sort_order) values ($1::uuid, 'Unit 1', 1), ($1::uuid, 'Unit 2', 2)`, [id]);
    });
  });

  it("refuses a blank legal name", async () => {
    await expect(create("  ")).rejects.toThrow(/legal_name_not_blank/);
  });
});
