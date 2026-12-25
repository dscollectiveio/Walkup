import { beforeEach, describe, expect, it, vi } from "vitest";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("the building a tab was opened for", () => {
  let m: typeof import("@/lib/tab-building");
  beforeEach(async () => {
    vi.resetModules();
    delete (globalThis as { walkupTabBuilding?: string | null }).walkupTabBuilding;
    vi.stubGlobal("document", { documentElement: { dataset: {} } });
    m = await import("@/lib/tab-building");
  });

  it("keeps the first building until sign-out, even when the page is redrawn for another", () => {
    m.holdTabBuilding(A);
    m.holdTabBuilding(B);
    expect(m.tabBuilding()).toBe(A);
    m.holdTabBuilding(null);
    m.holdTabBuilding(B);
    expect(m.tabBuilding()).toBe(B);
  });

  it("goes back to the building a bank trip began in", () => {
    m.holdTabBuilding(B);
    m.resumeTabBuilding(null);
    expect(m.tabBuilding()).toBe(B);
    m.resumeTabBuilding(A);
    expect(m.tabBuilding()).toBe(A);
  });

  it("agrees with a second copy of itself", async () => {
    m.holdTabBuilding(A);
    vi.resetModules();
    const copy = await import("@/lib/tab-building");
    copy.holdTabBuilding(B);
    expect([m.tabBuilding(), copy.tabBuilding()]).toEqual([A, A]);
  });

  it("marks saves and nothing else", () => {
    const save = m.withTabBuilding({ method: "POST", headers: { "Next-Action": "x" } }, A);
    expect(new Headers(save?.headers).get(m.BUILDING_HEADER)).toBe(A);
    expect(new Headers(save?.headers).get("next-action")).toBe("x");
    const read = { headers: { rsc: "1" } };
    expect(m.withTabBuilding(read, A)).toBe(read);
  });

  it("passes on only a real id, and spots the refusal", () => {
    expect(m.buildingClaim(A)).toBe(A);
    expect(m.buildingClaim(`${A}.1798236463723123`)).toBe(`${A}.1798236463723123`);
    for (const bad of [null, "", "x", `${A}, ${B}`, `${A}.`, `${A}.x`]) expect(m.buildingClaim(bad)).toBe("none");
    expect(m.isSwitchedRefusal('{"hint":"switched_building"}')).toBe(true);
    expect(m.isSwitchedRefusal('{"hint":"read_only"}')).toBe(false);
    expect(m.isSwitchedRefusal("<html>")).toBe(false);
  });
});
