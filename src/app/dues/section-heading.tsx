import type { ReactNode } from "react";

export type IconName = "lock" | "bank" | "shield" | "check" | "mail";

/** Small outline icons, drawn here so the Dues cards need no icon library. */
export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (name === "lock")
    return (
      <svg {...common}>
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
    );
  if (name === "bank")
    return (
      <svg {...common}>
        <path d="M3 10 12 4l9 6" />
        <path d="M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18" />
      </svg>
    );
  if (name === "shield")
    return (
      <svg {...common}>
        <path d="M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6l-7-3Z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  if (name === "mail")
    return (
      <svg {...common}>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 4.5-5" />
    </svg>
  );
}

/** The title row of a payment section on HOA Dues: icon, big bold title, then anything beside it. */
export function SectionHeading({ id, icon, title, children }: { id: string; icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <h3 id={id} className="flex items-center gap-2 text-[20px] font-bold leading-tight tracking-tight text-ink">
        <span className="text-good-text">
          <Icon name={icon} size={22} />
        </span>
        {title}
      </h3>
      {children}
    </div>
  );
}
