/** An EIN as people type it ("36 1234567", "361234567") in the IRS's own form, "36-1234567". Null unless it is nine digits. */
export function formatEin(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, "");
  return /^\d{9}$/.test(digits) ? `${digits.slice(0, 2)}-${digits.slice(2)}` : null;
}

export const EIN_HELP = "An EIN has 9 digits, like 12-3456789. Check the number on your IRS letter.";
