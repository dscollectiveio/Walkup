// Validation for the owner's own profile (owner-portal-spec 5.1). Pure.
// Email is how a person signs in, so it is the board's to change and not editable here.

import { z } from "zod";

export const NAME_MAX = 120;
export const PHONE_MAX = 40;
export const ADDRESS_MAX = 300;

/** Control characters except the line break an address uses. */
export function stripControls(s: string): string {
  return s.replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

export const profileInput = z.object({
  name: z
    .string()
    .transform((v) => v.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1, "Enter your name.").max(NAME_MAX, "Keep your name under 120 characters.").regex(/^[^<>@\u0000-\u001f\u007f]*$/, "Use letters only, without < > or @.")),
  phone: z
    .string()
    .transform((v) => stripControls(v).trim())
    .pipe(
      z
        .string()
        .max(PHONE_MAX, "Use digits, spaces and + ( ) - only.")
        .regex(/^[0-9+().\-x\s]*$/i, "Use digits, spaces and + ( ) - only."),
    ),
  mailingAddress: z
    .string()
    .transform((v) => stripControls(v).trim())
    .pipe(z.string().max(ADDRESS_MAX, "Keep the address under 300 characters.")),
});

export interface ProfileFieldErrors {
  name?: string;
  phone?: string;
  mailingAddress?: string;
}

export function parseProfile(raw: { name: unknown; phone: unknown; mailingAddress: unknown }):
  | { ok: true; name: string; phone: string; mailingAddress: string }
  | { ok: false; fieldErrors: ProfileFieldErrors } {
  const parsed = profileInput.safeParse({
    name: typeof raw.name === "string" ? raw.name : "",
    phone: typeof raw.phone === "string" ? raw.phone : "",
    mailingAddress: typeof raw.mailingAddress === "string" ? raw.mailingAddress : "",
  });
  if (parsed.success) return { ok: true, ...parsed.data };
  const fieldErrors: ProfileFieldErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (key === "name" && !fieldErrors.name) fieldErrors.name = issue.message;
    if (key === "phone" && !fieldErrors.phone) fieldErrors.phone = issue.message;
    if (key === "mailingAddress" && !fieldErrors.mailingAddress) fieldErrors.mailingAddress = issue.message;
  }
  return { ok: false, fieldErrors };
}
