import type { FlagSeverity } from "@/lib/admin/attention";
import { STATUS_LABEL, type StatusKey } from "@/lib/admin/buildings";

const TONE: Record<StatusKey, string> = {
  active: "border-good-line bg-good-tint text-good-text",
  comped: "border-good-line bg-good-tint text-good-text",
  trialing: "border-info-line bg-info-tint text-info-text",
  past_due: "border-warning-line bg-warning-tint text-warning-text",
  grace: "border-warning-line bg-warning-tint text-warning-text",
  read_only: "border-bad-line bg-bad-tint text-bad-text",
  none: "border-line bg-fill text-mute",
  deleted: "border-line bg-fill text-mute",
};

export function StatusPill({ status }: { status: StatusKey }) {
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TONE[status]}`}>{STATUS_LABEL[status]}</span>;
}

const FLAG_TONE: Record<FlagSeverity, string> = {
  bad: "border-bad-line bg-bad-tint text-bad-text",
  warn: "border-warning-line bg-warning-tint text-warning-text",
  info: "border-line bg-fill text-mute",
};

export function FlagPill({ label, severity }: { label: string; severity: FlagSeverity }) {
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${FLAG_TONE[severity]}`}>{label}</span>;
}
