import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { createClient } from "@/lib/supabase/server";
import { DEVICE_COOKIE, VOUCHED_COOKIE } from "./trusted-device-cookies";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * "Don't ask on this device for 30 days" (docs/specs/two-step-at-bank.md). The browser holds a random token, the database
 * its hash, and the database decides: it checks the session, the 30 days, the password and the authenticator every time.
 */
const options = { path: "/", httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 30 };
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

/** Call right after a code was accepted. A failure only means the code is asked for next time. */
export async function rememberDevice(supabase: Supabase): Promise<boolean> {
  const token = randomBytes(32).toString("hex");
  const { error } = await supabase.rpc("trust_this_device", { p_token_hash: hashOf(token) });
  if (error) return false;
  (await cookies()).set(DEVICE_COOKIE, token, options);
  return true;
}

/** After the password: true when this browser was remembered for this account, so no code is needed. */
export async function useRememberedDevice(supabase: Supabase): Promise<boolean> {
  const jar = await cookies();
  const token = jar.get(DEVICE_COOKIE)?.value;
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return false;
  const { data, error } = await supabase.rpc("use_trusted_device", { p_token_hash: hashOf(token) });
  if (error || data !== true) return false;
  jar.set(VOUCHED_COOKIE, "1", options);
  return true;
}

export async function forgetDevices(supabase: Supabase): Promise<boolean> {
  const { error } = await supabase.rpc("forget_trusted_devices");
  if (error) return false;
  const jar = await cookies();
  jar.delete(DEVICE_COOKIE);
  jar.delete(VOUCHED_COOKIE);
  return true;
}
