import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const lapsedRow = { subscription_status: "canceled", current_period_end: daysAgo(90), unit_count: 4, has_subscription: true };
const noticeSent = { id: "n1", kind: "read_only", effective_on: daysAgo(1).slice(0, 10), emailed_at: daysAgo(30) };

function answer(status: unknown, notices: unknown[]) {
  rpc.mockImplementation(async (fn: string) => {
    if (fn === "billing_status") return { data: status, error: null };
    if (fn === "billing_notices_for") return { data: notices, error: null };
    return { data: null, error: null };
  });
}

async function load() {
  vi.resetModules();
  return import("@/lib/billing/entitlement");
}

describe("guardWrite", () => {
  beforeEach(() => rpc.mockReset());
  afterEach(() => vi.unstubAllEnvs());

  it("lets every write through while enforcement is off, without asking the database", async () => {
    vi.stubEnv("BILLING_ENABLED", "1");
    vi.stubEnv("BILLING_ENFORCE", "");
    const { guardWrite } = await load();
    expect(await guardWrite("a1")).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("blocks a lapsed building that was told, with the standard message", async () => {
    vi.stubEnv("BILLING_ENABLED", "1");
    vi.stubEnv("BILLING_ENFORCE", "1");
    answer(lapsedRow, [noticeSent]);
    const { guardWrite, READ_ONLY_MESSAGE } = await load();
    expect(await guardWrite("a1")).toEqual({ error: READ_ONLY_MESSAGE });
  });

  it("does not block a lapsed building that was never told", async () => {
    vi.stubEnv("BILLING_ENABLED", "1");
    vi.stubEnv("BILLING_ENFORCE", "1");
    answer(lapsedRow, []);
    const { guardWrite } = await load();
    expect(await guardWrite("a1")).toBeNull();
  });

  it("does not block when billing cannot be read", async () => {
    vi.stubEnv("BILLING_ENABLED", "1");
    vi.stubEnv("BILLING_ENFORCE", "1");
    rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    const { guardWrite } = await load();
    expect(await guardWrite("a1")).toBeNull();
  });
});
