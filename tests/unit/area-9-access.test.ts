import { beforeEach, describe, expect, it, vi } from "vitest";

const ASSOC = "11111111-1111-4111-8111-111111111111";
const PERSON = "22222222-2222-4222-8222-222222222222";
const UNIT = "33333333-3333-4333-8333-333333333333";
const INVITE = "44444444-4444-4444-8444-444444444444";

const state = vi.hoisted(() => ({
  fresh: true,
  person: null as null | Record<string, unknown>,
  invite: null as null | Record<string, unknown>,
  fail: {} as Record<string, { code: string; message: string }>,
  canDelete: true,
  writes: [] as { table: string; kind: string; row?: Record<string, unknown> }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/google/places", () => ({ geocode: vi.fn() }));
vi.mock("@/app/insurance/facts-actions", () => ({ saveBuildingFacts: vi.fn() }));
vi.mock("@/lib/security/fresh-signin", () => ({
  freshSignInError: async () => (state.fresh ? null : "Confirm your sign-in first"),
}));
vi.mock("@/lib/supabase/server", () => {
  function from(table: string) {
    let kind = "select";
    const result = () => {
      const error = state.fail[`${table}:${kind}`] ?? null;
      if (error) return { data: null, error };
      if (table === "associations") return { data: [{ id: "11111111-1111-4111-8111-111111111111" }], error: null };
      if (table === "persons" && kind === "select") return { data: state.person ? [state.person] : [], error: null };
      if (table === "persons" && kind === "insert") return { data: { id: "22222222-2222-4222-8222-222222222222" }, error: null };
      if (table === "invites" && kind === "select") return { data: state.invite ? [state.invite] : [], error: null };
      if (table === "invites" && kind === "delete") return { data: state.canDelete ? [{ id: "x" }] : [], error: null };
      if (table === "invites" && kind === "insert") return { data: [{ token: "new-token" }], error: null };
      return { data: [{ id: "x" }], error: null };
    };
    const q: Record<string, unknown> = {};
    for (const m of ["eq", "is", "order", "limit", "in", "or", "select"]) q[m] = () => q;
    for (const m of ["insert", "update", "delete"]) {
      q[m] = (row?: Record<string, unknown>) => {
        kind = m;
        state.writes.push({ table, kind: m, row });
        return q;
      };
    }
    q.single = async () => result();
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok);
    return q;
  }
  return { createClient: async () => ({ from, rpc: vi.fn() }), getUser: async () => ({ id: "user-1" }) };
});

import { createInvite, renewInvite } from "@/app/building/actions";

const form = (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
};
const wrote = (table: string, kind: string) => state.writes.filter((w) => w.table === table && w.kind === kind);

beforeEach(() => {
  Object.assign(state, { fresh: true, person: null, invite: null, fail: {}, canDelete: true, writes: [] });
});

describe("inviting someone", () => {
  it("saves a new owner's name and unit first, then points the link at that person", async () => {
    const r = await createInvite(null, form({ role: "owner", full_name: "Sam Lee", email: "sam@example.com", unit_id: UNIT }));
    expect(r).toEqual({ ok: true });
    expect(wrote("persons", "insert")[0].row).toMatchObject({ full_name: "Sam Lee", email: "sam@example.com" });
    expect(wrote("unit_owners", "insert")[0].row).toMatchObject({ unit_id: UNIT, person_id: PERSON });
    expect(wrote("invites", "insert")[0].row).toMatchObject({ role: "owner", person_id: PERSON, email: "sam@example.com" });
  });

  it("makes no link when the unit could not be saved, and says what did save", async () => {
    state.fail["unit_owners:insert"] = { code: "42501", message: "no" };
    const r = await createInvite(null, form({ role: "owner", full_name: "Sam Lee", email: "sam@example.com", unit_id: UNIT }));
    expect(r?.error).toMatch(/^Sam Lee was added/);
    expect(wrote("invites", "insert")).toHaveLength(0);
  });

  it("only ever invites someone on file as an owner, whatever role the form sends", async () => {
    state.person = { id: PERSON, email: "pat@example.com", auth_user_id: null };
    await createInvite(null, form({ role: "board_admin", person_id: PERSON, email: "pat@example.com" }));
    expect(wrote("invites", "insert")[0].row).toMatchObject({ role: "owner", person_id: PERSON });
    expect(wrote("persons", "update")).toHaveLength(0);
  });

  it("refuses someone who already signs in, a missing email and a stale code, before writing anything", async () => {
    state.person = { id: PERSON, email: "pat@example.com", auth_user_id: "u" };
    expect((await createInvite(null, form({ person_id: PERSON, email: "pat@example.com" })))?.error).toMatch(/already has a login/);
    expect((await createInvite(null, form({ role: "observer", email: "" })))?.error).toMatch(/email/);
    state.fresh = false;
    const stale = await createInvite(null, form({ role: "owner", full_name: "Sam", email: "s@example.com" }));
    expect(stale?.error).toMatch(/Confirm your sign-in/);
    expect(state.writes).toHaveLength(0);
  });
});

describe("a new link for an old invite", () => {
  const old = { id: INVITE, association_id: ASSOC, role: "observer", email: "o@example.com", person_id: null };

  it("removes the old link before making the new one, for the same person and role", async () => {
    state.invite = old;
    expect(await renewInvite(INVITE)).toEqual({ ok: true, token: "new-token" });
    expect(state.writes.map((w) => w.kind)).toEqual(["delete", "insert"]);
    expect(wrote("invites", "insert")[0].row).toMatchObject({ role: "observer", email: "o@example.com" });
  });

  it("makes nothing when the old one could not be removed, was used, or the code is stale", async () => {
    state.invite = old;
    state.canDelete = false;
    expect(await renewInvite(INVITE)).toEqual({ error: "Only a board admin can make a new link." });
    state.invite = null;
    expect(await renewInvite(INVITE)).toHaveProperty("error");
    state.fresh = false;
    expect(await renewInvite(INVITE)).toHaveProperty("error");
    expect(wrote("invites", "insert")).toHaveLength(0);
  });
});
