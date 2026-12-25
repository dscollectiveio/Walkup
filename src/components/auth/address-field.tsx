"use client";

import { useEffect, useId, useRef, useState } from "react";
import { authInput, authLabel } from "@/components/auth/auth-shell";

interface Parts {
  street: string;
  city: string;
  state: string;
  postalCode: string;
  county: string | null;
}
interface Suggestion {
  label: string;
  placeId: string | null;
  parts: Parts | null;
}

export type AddressValue = Parts;

/**
 * Street address with suggestions. Pick a match with the mouse or arrow keys + Enter and the city, state and ZIP show as one
 * line with a Change link. Type an address without picking and the boxes open, because no address source is perfect. All
 * five values (street_address, city, state_code, postal_code, county) are submitted with the form either way.
 */
export function AddressField({
  required = true,
  onPick,
  defaultValue,
}: {
  required?: boolean;
  /** Called when a suggestion fills the boxes — the form uses it to pre-fill the short name. */
  onPick?: (a: AddressValue) => void;
  defaultValue?: Partial<AddressValue>;
}) {
  const listId = useId();
  const [query, setQuery] = useState(defaultValue?.street ?? "");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [unavailable, setUnavailable] = useState(false);
  // Until an address is picked nothing shows below the street; then one line to check; or the boxes, to type or correct it.
  const [detail, setDetail] = useState<"none" | "line" | "boxes">(
    !defaultValue?.street ? "none" : defaultValue.city && defaultValue.state && defaultValue.postalCode ? "line" : "boxes",
  );
  const [addr, setAddr] = useState<AddressValue>({
    street: defaultValue?.street ?? "",
    city: defaultValue?.city ?? "",
    state: defaultValue?.state ?? "",
    postalCode: defaultValue?.postalCode ?? "",
    county: defaultValue?.county ?? null,
  });
  // The street the city, state and ZIP belong to. Typing a different one means they need another look.
  const matched = useRef((defaultValue?.street ?? "").trim());
  const unmatched = () => query.trim().length >= 4 && query.trim() !== matched.current;
  const box = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  // Debounced lookup; only the latest request is allowed to update the list.
  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 4) return;
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const res = await fetch(`/api/address?q=${encodeURIComponent(q)}`, { cache: "no-store" });
        const data = (await res.json()) as { suggestions?: Suggestion[]; unavailable?: boolean };
        if (mine !== seq.current) return;
        setItems(data.suggestions ?? []);
        setUnavailable(data.unavailable === true || !res.ok);
        setActive(-1);
      } catch {
        if (mine === seq.current) setUnavailable(true);
      } finally {
        if (mine === seq.current) setBusy(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query, open]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const apply = (a: AddressValue) => {
    matched.current = a.street.trim();
    setAddr(a);
    setQuery(a.street);
    setDetail(a.city && a.state && a.postalCode ? "line" : "boxes");
    setOpen(false);
    setItems([]);
    onPick?.(a);
  };

  const pick = async (s: Suggestion) => {
    if (s.parts) return apply(s.parts);
    if (!s.placeId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/address?id=${encodeURIComponent(s.placeId)}`, { cache: "no-store" });
      const data = (await res.json()) as { parts?: Parts };
      if (data.parts) apply(data.parts);
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    // Typed by hand: open the boxes rather than sending a street with no city, or with the last street's city.
    if (e.key === "Enter" && active < 0 && detail !== "boxes" && (detail === "none" || unmatched())) {
      e.preventDefault();
      if (query.trim()) setDetail("boxes");
      return;
    }
    if (!open || items.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i <= 0 ? items.length - 1 : i - 1));
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      void pick(items[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const visible = open && query.trim().length >= 4;
  const set = (k: keyof AddressValue, v: string) => setAddr((a) => ({ ...a, [k]: v }));

  return (
    <div ref={box} className="space-y-3">
      <div className="relative">
        <label htmlFor="street_address" className={authLabel}>
          Building address
          <span className="ml-1 font-normal text-mute-soft">start typing, then pick yours</span>
        </label>
        <input
          id="street_address"
          name="street_address"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            set("street", e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          onBlur={() => {
            setOpen(false);
            if (unmatched()) setDetail("boxes");
          }}
          required={required}
          autoComplete="off"
          role="combobox"
          aria-expanded={visible && items.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          placeholder="2158 N. Damen Ave"
          className={authInput}
        />
        {visible && (items.length > 0 || busy) ? (
          <ul
            id={listId}
            role="listbox"
            className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-auto rounded-lg border border-line bg-paper py-1 shadow-lg"
          >
            {items.map((s, i) => (
              <li
                key={s.placeId ?? s.label}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  void pick(s);
                }}
                className={`cursor-pointer px-3.5 py-2.5 text-[14px] text-ink ${i === active ? "bg-fill" : ""}`}
              >
                {s.label}
              </li>
            ))}
            {busy && items.length === 0 ? <li className="px-3.5 py-2.5 text-[13px] text-mute">Looking…</li> : null}
          </ul>
        ) : null}
        {unavailable && visible ? (
          <p className="mt-1.5 text-[12px] text-mute">Suggestions aren&rsquo;t available right now. Type the street, then press Enter to add the city, state and ZIP.</p>
        ) : null}
      </div>

      {detail === "boxes" ? (
        <div className="grid grid-cols-6 gap-3">
          <div className="col-span-6 sm:col-span-3">
            <label htmlFor="city" className="block text-[12px] font-medium text-ink">City</label>
            <input id="city" name="city" value={addr.city} onChange={(e) => set("city", e.target.value)} required={required} autoComplete="address-level2" className={authInput} />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label htmlFor="state_code" className="block text-[12px] font-medium text-ink">State</label>
            <input id="state_code" name="state_code" value={addr.state} onChange={(e) => set("state", e.target.value.toUpperCase().slice(0, 2))} required={required} maxLength={2} autoComplete="address-level1" className={`${authInput} px-2.5 uppercase`} />
          </div>
          <div className="col-span-4 sm:col-span-2">
            <label htmlFor="postal_code" className="block text-[12px] font-medium text-ink">ZIP</label>
            <input id="postal_code" name="postal_code" value={addr.postalCode} onChange={(e) => set("postalCode", e.target.value)} required={required} inputMode="numeric" autoComplete="postal-code" className={authInput} />
          </div>
          <div className="col-span-6">
            <label htmlFor="county" className="block text-[12px] font-medium text-ink">
              County <span className="font-normal text-mute">if you know it</span>
            </label>
            <input id="county" name="county" value={addr.county ?? ""} onChange={(e) => set("county", e.target.value)} autoComplete="off" className={authInput} />
          </div>
        </div>
      ) : (
        <>
          <input type="hidden" name="city" value={addr.city} />
          <input type="hidden" name="state_code" value={addr.state} />
          <input type="hidden" name="postal_code" value={addr.postalCode} />
          <input type="hidden" name="county" value={addr.county ?? ""} />
          {detail === "line" ? (
            <p className="flex items-center gap-3 text-[15px] text-ink">
              <span>{addr.city}, {addr.state} {addr.postalCode}</span>
              <button type="button" onClick={() => setDetail("boxes")} className="inline-flex min-h-[44px] items-center text-[14px] font-semibold underline underline-offset-4 hover:no-underline">
                Change
              </button>
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
