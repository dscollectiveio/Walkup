import { describe, expect, it } from "vitest";
import { dedupeContacts, type DedupeContact } from "@/app/insurance/quote-helpers";
import { shortDay } from "@/lib/insurance/format";

const c = (over: Partial<DedupeContact>): DedupeContact => ({
  name: "Halsted Insurance Group", person_name: null, email: null, phone: null, website_url: null, city: null, state_code: null, notes: null, lines: [], is_current_agent: false, ...over,
});

describe("dedupeContacts", () => {
  it("merges the same name and keeps the current agent, filling in missing details", () => {
    const out = dedupeContacts([c({ email: "quotes@halstedins.example", lines: ["property"] }), c({ is_current_agent: true, lines: ["liability"] }), c({ name: "Other Agency" })]);
    expect(out).toHaveLength(2);
    const h = out.find((x) => x.name.startsWith("Halsted"))!;
    expect(h.is_current_agent).toBe(true);
    expect(h.email).toBe("quotes@halstedins.example");
    expect(h.lines.sort()).toEqual(["liability", "property"]);
  });
  it("merges by email when the names differ", () => {
    expect(dedupeContacts([c({ name: "A", email: "x@y.z" }), c({ name: "B", email: "X@y.z" })])).toHaveLength(1);
  });
});

describe("shortDay", () => {
  it("always includes the year", () => expect(shortDay("2027-01-15")).toBe("Jan 15, 2027"));
});
