import { describe, expect, it } from "vitest";
import { navFor, withMyUnit, type NavGroupConfig } from "@/components/sidebar/config";

describe("My unit sits at the top of the Building section", () => {
  it("is the first item of Building for a board admin who owns a unit, and is not added twice", () => {
    const nav = withMyUnit(navFor("board_admin"));
    const building = nav.groups.find((g) => g.label === "Building");
    expect(building?.items[0].label).toBe("My unit");
    expect(building?.items.slice(1).map((i) => i.href)).toEqual(navFor("board_admin").groups.find((g) => g.label === "Building")?.items.map((i) => i.href));
    expect(nav.ungrouped.some((i) => i.label === "My unit")).toBe(false);
  });

  it("gives a navigation with no Building section one of its own", () => {
    const nav = withMyUnit<{ groups: NavGroupConfig[] }>({ groups: [{ label: "Other", items: [] }] });
    expect(nav.groups.map((g) => g.label)).toEqual(["Other", "Building"]);
    expect(nav.groups[1].items[0].label).toBe("My unit");
  });
});
