import { describe, expect, it } from "vitest";
import { APP_ROLES, GRANTABLE_ROLES, ROLE_LABEL, ROLE_OPTIONS, isGrantableRole, roleOptionsFor } from "@/lib/access/outside-roles";
import { PREVIEW_ROLES } from "@/lib/access/preview";

describe("roles that can still be given (DECISIONS #59)", () => {
  it("are Admin, the accountant's expiring login and Owner, and nothing else", () => {
    expect([...GRANTABLE_ROLES]).toEqual(["board_admin", "accountant", "owner"]);
    for (const r of ["board_member", "property_manager", "attorney", "observer"]) expect(isGrantableRole(r)).toBe(false);
    for (const r of GRANTABLE_ROLES) expect(APP_ROLES).toContain(r);
  });

  it("offer only those in the people pickers, plus any retired role the person already holds", () => {
    expect(ROLE_OPTIONS.map((o) => o.value)).toEqual(["board_admin", "accountant", "owner"]);
    expect(roleOptionsFor(["owner"]).map((o) => o.value)).toEqual(["board_admin", "accountant", "owner"]);
    expect(roleOptionsFor(["board_member", "owner"]).map((o) => o.value)).toEqual(["board_admin", "accountant", "owner", "board_member"]);
  });

  it("show one word, Admin, to a board, and name the retired roles as retired", () => {
    expect(ROLE_LABEL.board_admin).toBe("Admin");
    expect(ROLE_LABEL.accountant).toBe("Admin (read-only, expires)");
    for (const r of ["board_member", "property_manager", "attorney", "observer"] as const) expect(ROLE_LABEL[r]).toMatch(/retired/);
  });

  it("limit the see-what-they-see preview to the roles that can be given", () => {
    expect([...PREVIEW_ROLES]).toEqual(["board_admin", "accountant", "owner"]);
  });
});
