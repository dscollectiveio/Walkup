import { describe, expect, it } from "vitest";
import { areasDone, setupAreas, suggestedArea, type AreaInputs } from "@/lib/setup/areas";
import { labelProblem, resizeLabels, unitKey } from "@/lib/setup/units";
import { readBuildingAddress } from "@/lib/address/building-address";

const fresh: AreaInputs = {
  isAdmin: true, unitCount: 0, unitsWithoutOwner: 0, bank: [], duesSchedules: 0, duesPaymentInfo: false, documentCount: 0,
  legalName: null, ein: null, policyStatuses: [], upkeepTasks: 0, emergencyFilled: 0,
};
const synced = { status: "active", last_synced_at: "2026-12-01T00:00:00Z", history_complete_at: "2026-12-01T00:00:00Z" };
const get = (i: Partial<AreaInputs>, key: string) => setupAreas({ ...fresh, ...i }).find((a) => a.key === key)!;

describe("setup areas", () => {
  it("lists the money before everything but the building", () => {
    expect(setupAreas(fresh).map((a) => a.key)).toEqual(["building", "bank", "dues", "documents", "taxes", "maintenance", "insurance"]);
  });

  it("points to Building, then Bank, then Dues, then nothing", () => {
    const next = (i: Partial<AreaInputs>) => suggestedArea(setupAreas({ ...fresh, ...i }));
    expect(next({})).toBe("building");
    expect(next({ unitCount: 4 })).toBe("bank");
    expect(next({ unitCount: 4, bank: [synced] })).toBe("dues");
    expect(next({ unitCount: 4, bank: [synced], duesSchedules: 1, duesPaymentInfo: true })).toBeNull();
  });

  it("finishes Building when units exist, with missing owners only a note", () => {
    const b = get({ unitCount: 6, unitsWithoutOwner: 2 }, "building");
    expect(b.status).toBe("done");
    expect(b.line).toBe("6 units, 2 owners not added yet");
  });

  it("does not call the bank done until something has synced", () => {
    expect(get({ bank: [{ status: "active", last_synced_at: null, history_complete_at: null }] }, "bank").status).toBe("in_progress");
    expect(get({ bank: [{ status: "error", last_synced_at: "2026-12-01", history_complete_at: "2026-12-01" }] }, "bank").status).toBe("in_progress");
    expect(get({ bank: [synced] }, "bank").status).toBe("done");
    // Synced once, but the bank is still sending older transactions: totals would be too low to call done.
    const partial = get({ bank: [{ ...synced, history_complete_at: null }] }, "bank");
    expect(partial.status).toBe("in_progress");
    expect(partial.href).toBe("/setup/bank");
    expect(get({ bank: [{ ...synced, status: "disconnected" }] }, "bank").status).toBe("not_started");
    expect(get({}, "bank").href).toBe("/setup/bank");
    expect(get({ isAdmin: false }, "bank").href).toBe("/bank-feed");
  });

  it("asks for units before dues, and needs both the amount and a way to pay", () => {
    expect(get({}, "dues").needs?.href).toBe("/setup/building");
    expect(get({ unitCount: 2 }, "dues").needs).toBeNull();
    expect(get({ unitCount: 2, duesSchedules: 1 }, "dues").status).toBe("in_progress");
    expect(get({ unitCount: 2, duesSchedules: 1, duesPaymentInfo: true }, "dues").status).toBe("done");
  });

  it("does not count an expired policy, and wants both tax facts", () => {
    expect(get({ policyStatuses: ["expired"] }, "insurance").status).toBe("in_progress");
    expect(get({ policyStatuses: ["expired", "active"] }, "insurance").status).toBe("done");
    expect(get({ ein: "x" }, "taxes").status).toBe("in_progress");
    expect(get({ ein: "x", legalName: "Oak" }, "taxes").status).toBe("done");
  });

  it("sends only admins into the wizard", () => {
    expect(get({ isAdmin: false }, "building").href).toBe("/building");
  });

  it("is finished only when every area is", () => {
    const all = { ...fresh, unitCount: 1, bank: [synced], duesSchedules: 1, duesPaymentInfo: true, documentCount: 1, legalName: "Oak", ein: "x", policyStatuses: ["active"], upkeepTasks: 1 };
    expect(areasDone(setupAreas(all))).toBe(true);
    expect(areasDone(setupAreas({ ...all, documentCount: 0 }))).toBe(false);
  });
});

describe("unit names", () => {
  it("fills in names and keeps typed ones", () => {
    expect(resizeLabels([], 3)).toEqual(["Unit 1", "Unit 2", "Unit 3"]);
    expect(resizeLabels(["Garden"], 2)).toEqual(["Garden", "Unit 2"]);
    expect(resizeLabels(["Garden", "2"], 1)).toEqual(["Garden"]);
  });
  it("treats different spellings of one unit as the same", () => {
    expect(unitKey("Unit 2")).toBe(unitKey(" #2 "));
    expect(unitKey("UNIT 2")).toBe(unitKey("2"));
    expect(unitKey("Unity")).toBe("unity");
    expect(unitKey("Unit")).toBe("unit");
  });
  it("explains the first problem", () => {
    expect(labelProblem([])).toMatch(/how many/);
    expect(labelProblem(["1", " "])).toMatch(/needs a name/);
    expect(labelProblem(["Unit 1", "unit 1"])).toMatch(/same unit/);
    expect(labelProblem(["1", "2", "Garden"])).toBeNull();
  });
});

describe("building address", () => {
  const form = (o: Record<string, string>) => {
    const f = new FormData();
    Object.entries(o).forEach(([k, v]) => f.set(k, v));
    return f;
  };
  const ok = { street_address: "12 Elm St", city: "Austin", state_code: "tx", postal_code: "78701" };
  it("accepts any state, with county optional", () => {
    expect(readBuildingAddress(form(ok))).toEqual({ address: { ...ok, state_code: "TX", county: null } });
  });
  it("says what to do when no city came with the address", () => {
    expect(readBuildingAddress(form({ street_address: "12 Elm St" }))).toEqual({ error: "Pick your address from the list, or fill in the city, state and ZIP." });
  });
});
