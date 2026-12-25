import { describe, expect, it } from "vitest";
import { newPeople, readOwnerNames } from "@/lib/setup/owner-names";
import { ownerSince, OWNER_BEFORE_WALKUP } from "@/lib/building/owner-since";
import { sameUnitLabels } from "@/lib/setup/units";
import { contactErrorField } from "@/lib/owner/board-contact";

const people = [
  { id: "p1", full_name: "Ada Okonkwo" },
  { id: "p2", full_name: "Sam Lee" },
  { id: "p3", full_name: "sam lee" },
];

describe("owner names", () => {
  it("skips blanks, uses the one person on file, and adds the rest once each", () => {
    const r = readOwnerNames(
      [{ unitId: "u1", name: " ada  okonkwo " }, { unitId: "u2", name: "" }, { unitId: "u3", name: "Bo Park" }, { unitId: "u4", name: "bo park" }],
      people,
    );
    if ("error" in r) throw new Error(r.error);
    expect(r.named.map((n) => [n.unitId, n.personId])).toEqual([["u1", "p1"], ["u3", null], ["u4", null]]);
    expect(newPeople(r.named)).toEqual(["Bo Park"]);
  });

  it("never guesses between two people with one name, and never takes an email or nothing", () => {
    expect(readOwnerNames([{ unitId: "u1", name: "Sam Lee" }], people)).toHaveProperty("error");
    // Except the person signed in: their own name is them.
    expect(readOwnerNames([{ unitId: "u1", name: "Sam Lee" }], people, "p3")).toMatchObject({ named: [{ personId: "p3" }] });
    expect(readOwnerNames([{ unitId: "u1", name: "a@b.co" }], people)).toHaveProperty("error");
    expect(readOwnerNames([{ unitId: "u1", name: " " }], people)).toHaveProperty("error");
  });
});

describe("the stand-in start date", () => {
  it("is never shown as a date", () => {
    expect(ownerSince(OWNER_BEFORE_WALKUP)).toBe("Owner before Walkup");
    expect(ownerSince("2026-02-01")).toBe("Owner since 2026-02-01");
  });
});

describe("the same unit written two ways in a spreadsheet", () => {
  it("takes the building's label, or the file's first spelling, and leaves a real tie alone", () => {
    const f = sameUnitLabels(["Unit 1", "Unit 2", "2"]);
    expect(f("#1")).toBe("Unit 1");
    expect(f("unit 2")).toBe("unit 2");
    expect(f("apt 2")).toBe("apt 2");
    expect(f("Unit 9")).toBe("Unit 9");
    expect(f("9")).toBe("Unit 9");
  });
});

describe("contactErrorField", () => {
  it("names the box to fix", () => {
    expect(contactErrorField({ name: null, email: "nope", phone: null })).toBe("board_contact_email");
    expect(contactErrorField({ name: "x".repeat(121), email: null, phone: null })).toBe("board_contact_name");
    expect(contactErrorField({ name: null, email: "a@b.co", phone: "1".repeat(41) })).toBe("board_contact_phone");
  });
});
