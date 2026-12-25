/**
 * The short name a building gets from its street address: the number and the
 * street name, without the street type or anything after it. "2158 N Damen Ave"
 * becomes "2158 N Damen"; "123 Main St Apt 4" becomes "123 Main". Pure. If the
 * address has no street type (or no number), it is returned as typed, so the
 * suggestion is never a guess that drops real words. The person can edit it.
 */
const STREET_TYPES = new Set([
  "st", "street", "ave", "avenue", "av", "rd", "road", "blvd", "boulevard", "dr", "drive", "ln", "lane",
  "ct", "court", "pl", "place", "way", "ter", "terrace", "pkwy", "parkway", "cir", "circle", "hwy", "highway",
  "sq", "square", "trl", "trail", "aly", "alley", "plz", "plaza",
]);

export function shortNameFromStreet(street: string): string {
  const tokens = street.trim().replace(/,.*$/, "").split(/\s+/).filter(Boolean);
  if (tokens.length < 3 || !/^\d/.test(tokens[0])) return street.trim().replace(/,.*$/, "");
  // Search from the third word on, so "100 Court St" keeps "Court" as the street name.
  const at = tokens.findIndex((t, i) => i >= 2 && STREET_TYPES.has(t.toLowerCase().replace(/\./g, "")));
  return (at === -1 ? tokens : tokens.slice(0, at)).join(" ");
}
