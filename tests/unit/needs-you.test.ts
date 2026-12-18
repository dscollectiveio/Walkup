import { describe, expect, it } from "vitest";
import { needsYou, needsYouSubline, usd, type NeedsYouInput } from "@/lib/home/needs-you";

const quiet: NeedsYouInput = {
  uncategorized: 0, gapCents: null, unitsOverdue: 0, overdueCents: 0, w9Missing: 0, upkeepOverdue: 0,
  datesHref: "#coming-up", insuranceSummaryUnpublished: false,
};
const keys = (o: Partial<NeedsYouInput>) => needsYou({ ...quiet, ...o }).map((i) => i.key);

describe("needsYou", () => {
  it("is empty when nothing is true", () => expect(needsYou(quiet)).toEqual([]));
  it("ranks sort, dues, W-9s, dates, insurance, and only includes true conditions", () => {
    expect(keys({ uncategorized: 3, unitsOverdue: 2, overdueCents: 5000, w9Missing: 1, upkeepOverdue: 1, insuranceSummaryUnpublished: true })).toEqual(["sort", "dues", "w9", "dates", "insurance"]);
    expect(keys({ w9Missing: 2, insuranceSummaryUnpublished: true })).toEqual(["w9", "insurance"]);
  });
  it("words the sort row with the gap, behind or ahead, and omits the line when there is none", () => {
    const behind = needsYou({ ...quiet, uncategorized: 3, gapCents: -781406 })[0];
    expect(behind.title).toBe("Sort 3 bank transactions");
    expect(behind.line).toBe("Your records are $7,814.06 behind the bank until these are sorted.");
    expect(needsYou({ ...quiet, uncategorized: 1, gapCents: 500 })[0].line).toBe("Your records are $5.00 ahead of the bank until these are sorted.");
    expect(needsYou({ ...quiet, uncategorized: 1, gapCents: 0 })[0].line).toBeNull();
    expect(needsYou({ ...quiet, uncategorized: 1, gapCents: null })[0].line).toBeNull();
    expect(needsYou({ ...quiet, uncategorized: 1 })[0].title).toBe("Sort 1 bank transaction");
  });
  it("words the other rows", () => {
    const [dues] = needsYou({ ...quiet, unitsOverdue: 1, overdueCents: 123456 });
    expect(dues.title).toBe("1 unit owes $1,234.56");
    expect(needsYou({ ...quiet, unitsOverdue: 4, overdueCents: 100 })[0].title).toBe("4 units owe $1.00");
    expect(needsYou({ ...quiet, w9Missing: 2 })[0].title).toBe("2 contractor W-9s missing");
    expect(needsYou({ ...quiet, w9Missing: 1 })[0].title).toBe("1 contractor W-9 missing");
    expect(needsYou({ ...quiet, upkeepOverdue: 3 })[0].title).toBe("3 upkeep items past their date");
    expect(needsYou({ ...quiet, upkeepOverdue: 1 })[0].title).toBe("1 upkeep item past its date");
  });
  it("sends Review to the Dates card, or the upkeep list when it is not shown", () => {
    expect(needsYou({ ...quiet, upkeepOverdue: 1 })[0].href).toBe("#coming-up");
    expect(needsYou({ ...quiet, upkeepOverdue: 1, datesHref: "/repairs?view=upkeep&show=overdue" })[0].href).toBe("/repairs?view=upkeep&show=overdue");
  });
  it("uses no em dash", () => {
    const all = needsYou({ uncategorized: 2, gapCents: -1, unitsOverdue: 1, overdueCents: 1, w9Missing: 1, upkeepOverdue: 1, datesHref: "#", insuranceSummaryUnpublished: true });
    expect(JSON.stringify(all) + needsYouSubline(0) + needsYouSubline(1) + needsYouSubline(5)).not.toContain("—");
  });
});

describe("needsYouSubline and usd", () => {
  it("covers none, one and many", () => {
    expect(needsYouSubline(0)).toBe("You’re all caught up.");
    expect(needsYouSubline(1)).toBe("1 thing needs you.");
    expect(needsYouSubline(5)).toBe("5 things need you. Here’s the one to do first.");
  });
  it("formats whole dollars with cents and drops the sign", () => {
    expect(usd(-781406)).toBe("$7,814.06");
    expect(usd(100)).toBe("$1.00");
  });
});
