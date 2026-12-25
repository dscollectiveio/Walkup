import { DuesTabs } from "@/components/dues-tabs";
import { createClient } from "@/lib/supabase/server";
import { Answer, Card } from "@/components/ui";
import { BoardOnly } from "@/components/board-only";
import { getViewer } from "@/lib/owner/viewer";
import { buildingTodayIso } from "@/lib/dates";
import { isAnnual, parsePeriod, periodLabel, statementPeriods } from "@/lib/statements/period";
import { totalsOf } from "@/lib/statements/summary";
import type { StatementLine } from "@/lib/owner/statement";
import { StatementsForm, type StatementRow } from "./statements-form";
import { PeriodPicker } from "./period-picker";

export const dynamic = "force-dynamic";

const MAX_UNITS = 40;

export default async function StatementsPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const viewer = await getViewer();
  if (!viewer || !viewer.isStaff) {
    return (
      <BoardOnly
        what="Owner statements"
        why="It is where the board prepares a statement for every unit."
        alternative={{ label: "See your own statement", href: "/owner/statement" }}
      />
    );
  }

  const sp = await searchParams;
  const today = buildingTodayIso();
  const presets = statementPeriods(today);
  const custom = parsePeriod(sp.from, sp.to);
  const preset = presets.find((p) => p.key === sp.period) ?? presets.find((p) => p.key === "year_to_date") ?? presets[0];
  const chosen = custom ?? preset;
  const from = chosen.from;
  const to = chosen.to;
  const activeKey = custom ? "custom" : preset.key;

  const supabase = await createClient();
  const [{ data: units }, { data: owners }] = await Promise.all([
    supabase.from("units").select("id, label, sort_order").order("sort_order").limit(MAX_UNITS),
    supabase.from("unit_owners").select("unit_id, effective_to, persons(full_name, email)").or(`effective_to.is.null,effective_to.gte.${today}`),
  ]);

  const unitList = units ?? [];
  const heading = (
    <div>
      <h1 className="text-[20px] font-bold tracking-tight text-ink">Owner statements</h1>
      <p className="mt-1 text-mute">A statement for each unit. Download a PDF or email it to the owner.</p>
      <DuesTabs current="statements" />
    </div>
  );
  if (unitList.length === 0) {
    return (
      <div className="space-y-6">
        {heading}
        <Answer status="neutral" headline="Add units on Building & Owners first." detail="Statements are made for each unit once it exists." />
      </div>
    );
  }

  const lines = await Promise.all(
    unitList.map(async (u) => {
      const { data } = await supabase.rpc("unit_statement", { p_unit_id: u.id, p_from: from, p_to: to });
      return [u.id as string, (data ?? []) as unknown as StatementLine[]] as const;
    }),
  );
  const byUnit = new Map(lines);

  const rows: StatementRow[] = unitList.map((u) => {
    const own = (owners ?? []).filter((o) => o.unit_id === u.id).flatMap((o) => {
      const p = o.persons as unknown as { full_name: string; email: string | null } | null;
      return p ? [p] : [];
    });
    const unitLines = byUnit.get(u.id as string) ?? [];
    const t = totalsOf(unitLines);
    const active = unitLines.some((l) => l.kind !== "opening") || t.opening !== "0.00" || t.closing !== "0.00";
    return {
      unitId: u.id as string,
      label: u.label as string,
      owners: own.map((p) => p.full_name),
      hasEmail: own.some((p) => (p.email ?? "").trim() !== ""),
      opening: t.opening,
      charges: t.charges,
      payments: t.payments,
      closing: t.closing,
      active,
    };
  });

  const noEmail = rows.every((r) => !r.hasEmail);
  return (
    <div className="space-y-6">
      {heading}

      <PeriodPicker
        options={presets.map((p) => ({ key: p.key, label: periodLabel(p.from, p.to), hint: p.label }))}
        activeKey={activeKey}
        from={from}
        to={to}
        invalidCustom={Boolean(sp.from && !custom)}
      />

      <Card navy title={`Statements for ${periodLabel(from, to)}`} hint={isAnnual(from, to) ? "This is a full calendar year, so the emails go out as annual statements." : undefined}>
        {noEmail ? <p className="mb-4 text-[13px] text-mute">No owner has an email address yet. You can still download each statement.</p> : null}
        <StatementsForm key={`${from}:${to}`} rows={rows} from={from} to={to} canPrepare={viewer.isBoard} annual={isAnnual(from, to)} />
      </Card>
    </div>
  );
}
