/** Reads and checks the address boxes. Shared by signup and the Building wizard. */
export interface BuildingAddress {
  street_address: string;
  city: string;
  state_code: string;
  postal_code: string;
  county: string | null;
}

export function readBuildingAddress(formData: FormData): { address: BuildingAddress } | { error: string } {
  const text = (k: string) => String(formData.get(k) ?? "").trim();
  const address = {
    street_address: text("street_address"),
    city: text("city"),
    state_code: text("state_code").toUpperCase(),
    postal_code: text("postal_code"),
    county: text("county") || null,
  };
  if (!address.street_address) return { error: "Enter the building's street address." };
  if (!address.city) return { error: "Pick your address from the list, or fill in the city, state and ZIP." };
  if (!/^[A-Z]{2}$/.test(address.state_code)) return { error: "Enter the state as two letters, like IL." };
  if (!/^\d{5}(-\d{4})?$/.test(address.postal_code)) return { error: "Enter a 5-digit ZIP code, like 60647." };
  return { address };
}
