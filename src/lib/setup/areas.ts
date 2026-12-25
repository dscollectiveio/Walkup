/**
 * The setup cards on Home: one per area, each set up alone. Every status is worked out from real rows, never from a tick
 * box, and a missing extra detail never makes an area unfinished. Order follows what Walkup is for: the money first.
 */
export type AreaKey = "building" | "bank" | "dues" | "documents" | "taxes" | "maintenance" | "insurance";
export type AreaStatus = "not_started" | "in_progress" | "done";

export interface SetupArea {
  key: AreaKey;
  title: string;
  /** What the board gets from it, or what is on file once it is under way. */
  line: string;
  status: AreaStatus;
  href: string;
  action: string;
  /** Another area this one has to wait for; the card says so and links there. */
  needs: { text: string; href: string } | null;
}

export interface AreaInputs {
  /** Board admins get the wizard; other board members the page itself. */
  isAdmin: boolean;
  unitCount: number;
  unitsWithoutOwner: number;
  bank: { status: string; last_synced_at: string | null; history_complete_at: string | null }[];
  duesSchedules: number;
  duesPaymentInfo: boolean;
  documentCount: number;
  legalName: string | null;
  ein: string | null;
  policyStatuses: string[];
  upkeepTasks: number;
  emergencyFilled: number;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function setupAreas(i: AreaInputs): SetupArea[] {
  const status = (done: boolean, started: boolean): AreaStatus => (done ? "done" : started ? "in_progress" : "not_started");
  const verb = (s: AreaStatus) => (s === "done" ? "Open" : s === "in_progress" ? "Continue" : "Set up");

  const hasUnits = i.unitCount > 0;
  const building = status(hasUnits, true);
  // A bank the board disconnected is not a setup in progress.
  const connected = i.bank.filter((c) => c.status !== "disconnected");
  const live = connected.filter((c) => c.status === "active");
  const bank = status(live.some((c) => c.last_synced_at && c.history_complete_at), connected.length > 0);
  const dues = status(hasUnits && i.duesSchedules > 0 && i.duesPaymentInfo, i.duesSchedules > 0 || i.duesPaymentInfo);
  const documents = status(i.documentCount > 0, false);
  const taxes = status(Boolean(i.legalName?.trim() && i.ein), Boolean(i.legalName?.trim() || i.ein));
  const maintenance = status(i.upkeepTasks > 0, i.emergencyFilled > 0);
  const insurance = status(i.policyStatuses.includes("active"), i.policyStatuses.length > 0);

  const buildingHref = i.isAdmin && !hasUnits ? "/setup/building" : "/building";
  return [
    {
      key: "building",
      title: "Building",
      status: building,
      line: !hasUnits
        ? "Your address is saved. Add the units next."
        : `${count(i.unitCount, "unit")}${i.unitsWithoutOwner > 0 ? `, ${count(i.unitsWithoutOwner, "owner")} not added yet` : ""}`,
      href: buildingHref,
      action: hasUnits ? "Open" : "Add units",
      needs: null,
    },
    {
      key: "bank",
      title: "Bank",
      status: bank,
      line:
        bank === "done"
          ? "Connected"
          : bank === "not_started"
            ? "See what came in and what went out."
            : live.length > 0
              ? "Connected. Your bank is still sending transactions."
              : "Your bank needs to be reconnected.",
      // The wizard picks up where it stopped; a bank that needs a new sign-in is fixed on the Bank page.
      href: i.isAdmin && (bank === "not_started" || (bank === "in_progress" && live.length > 0)) ? "/setup/bank" : "/bank-feed",
      action: bank === "in_progress" && live.length === 0 ? "Reconnect" : verb(bank),
      needs: null,
    },
    {
      key: "dues",
      title: "Dues",
      status: dues,
      line:
        dues === "done"
          ? "Amount and way to pay are saved"
          : dues === "not_started"
            ? "See who has paid and who owes."
            : i.duesSchedules > 0
              ? "Next: how owners pay."
              : "Next: how much each unit pays.",
      href: i.isAdmin && dues !== "done" ? "/setup/dues" : "/dues",
      action: verb(dues),
      needs: hasUnits ? null : { text: "Add your units first", href: buildingHref },
    },
    {
      key: "documents",
      title: "Documents",
      status: documents,
      line: documents === "done" ? `${count(i.documentCount, "file")} saved` : "Keep the building's papers in one place.",
      href: i.isAdmin && documents !== "done" ? "/setup/documents" : "/documents",
      action: verb(documents),
      needs: null,
    },
    {
      key: "taxes",
      title: "Taxes",
      status: taxes,
      line:
        taxes === "done"
          ? "Legal name and EIN saved"
          : taxes === "in_progress"
            ? i.ein
              ? "Next: the association's legal name."
              : "Next: the EIN."
            : "Be ready before tax deadlines.",
      href: i.isAdmin && taxes !== "done" ? "/setup/taxes" : "/tax",
      action: verb(taxes),
      needs: null,
    },
    {
      key: "maintenance",
      title: "Maintenance",
      status: maintenance,
      line: maintenance === "done" ? `${count(i.upkeepTasks, "upkeep job")} on the calendar` : "Know which upkeep job is due next.",
      href: i.isAdmin && maintenance !== "done" ? "/setup/maintenance" : "/repairs?view=upkeep",
      action: verb(maintenance),
      needs: null,
    },
    {
      key: "insurance",
      title: "Insurance",
      status: insurance,
      line:
        insurance === "done"
          ? "Policy on file"
          : insurance === "in_progress"
            ? "No policy is active today. Check the dates."
            : "Never miss a renewal.",
      href: i.isAdmin && insurance !== "done" ? "/setup/insurance" : "/insurance",
      action: verb(insurance),
      needs: null,
    },
  ];
}

/** The one area to point at next: Building, then the money. After that nothing is pushed. */
export function suggestedArea(areas: SetupArea[]): AreaKey | null {
  return (["building", "bank", "dues"] as const).find((k) => areas.find((a) => a.key === k)?.status !== "done") ?? null;
}

export const areasDone = (areas: SetupArea[]) => areas.every((a) => a.status === "done");
