import { describe, expect, it } from "vitest";
import { isReadOnlyRefusal, staysOpen } from "@/lib/billing/read-only-paths";

describe("pages that keep working while a building is read-only", () => {
  it("keeps the plan, people, safety and owner pages open", () => {
    for (const p of ["/account", "/building", "/building/import", "/owner/pay", "/repairs/emergency-info"]) expect(staysOpen(p), p).toBe(true);
  });
  it("pauses the rest, including a page that only starts with the same letters", () => {
    for (const p of ["/", "/dues", "/bank-feed", "/repairs", "/budget", "/accounts"]) expect(staysOpen(p), p).toBe(false);
  });
});

describe("isReadOnlyRefusal", () => {
  it("knows the read-only refusal from any other error, or no error at all", () => {
    expect(isReadOnlyRefusal('{"code":"22023","hint":"read_only","message":"x"}')).toBe(true);
    for (const b of ['{"code":"42501","hint":null}', "null", "", "<html>"]) expect(isReadOnlyRefusal(b), b).toBe(false);
  });
});
