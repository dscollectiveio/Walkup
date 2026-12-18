import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ACCESS_MATRIX, type Access } from "../fixtures/access-matrix";
import { APP_ROLES } from "@/lib/access/outside-roles";
import { navFor } from "@/components/sidebar/config";

const APP = path.resolve(import.meta.dirname, "../../src/app");

function pageRoutes(dir = APP, base = ""): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...pageRoutes(full, `${base}/${name}`));
    else if (name === "page.tsx") out.push(base || "/");
  }
  return out;
}

const navHrefs = (role: Parameters<typeof navFor>[0]) => {
  const n = navFor(role);
  return [...n.ungrouped, ...n.groups.flatMap((g) => g.items), ...n.trailing].map((i) => i.href.split("?")[0]);
};
const accessOf = (href: string): Access | undefined => (href === "/" ? "admin" : ACCESS_MATRIX[href]);

describe("two-role access matrix covers every page", () => {
  it("has an access decision for every page, and no entry for a page that is gone", () => {
    const routes = pageRoutes().filter((r) => r !== "/");
    expect(routes.filter((r) => !(r in ACCESS_MATRIX)).sort()).toEqual([]);
    expect(Object.keys(ACCESS_MATRIX).filter((r) => !routes.includes(r)).sort()).toEqual([]);
  });
});

describe("navigation agrees with the matrix", () => {
  it("shows an owner only pages an owner may open", () => {
    for (const href of navHrefs("owner")) expect(["public", "any", "both"], `owner nav links ${href}`).toContain(accessOf(href));
  });

  it("shows a board admin no platform-admin page", () => {
    for (const href of navHrefs("board_admin")) expect(accessOf(href), `admin nav links ${href}`).not.toBe("platform");
  });

  it("gives a board member the same sidebar as a board admin (they are being folded together)", () => {
    expect(navHrefs("board_member")).toEqual(navHrefs("board_admin"));
  });

  it("links an Admin to every Admin-and-Owner page that has a sidebar entry for Owner", () => {
    const admin = new Set(navHrefs("board_admin"));
    for (const href of navHrefs("owner")) {
      if (href === "/owner" || href.startsWith("/owner/") || accessOf(href) === "any") continue; // Admin reaches these from My unit and the account menu
      expect(admin.has(href), `Owner sidebar has ${href} but Admin's does not`).toBe(true);
    }
  });
});

describe("the role list itself", () => {
  // Flips to a pass in phase 4/5 of the plan, when the retired roles stop existing. Remove `.fails` then.
  it.fails("is just Admin and Owner", () => {
    expect(APP_ROLES.length).toBe(2);
  });
});
