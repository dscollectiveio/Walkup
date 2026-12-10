import Link from "next/link";
import { vendorNames } from "@/lib/contractors/vendor-names";
import { Pill } from "@/components/repairs/pills";
import { tradeLabel } from "@/lib/contractors/trades";
import { humanDate } from "@/lib/repairs/format";
import type { RepairsViewer } from "@/lib/repairs/page-data";
import type { Supabase } from "@/lib/repairs/server";
import { cadenceWords } from "@/lib/upkeep/schedule";
import { whenLabel } from "@/lib/upkeep/view";

const COLUMNS = "xl:grid xl:grid-cols-[minmax(0,1.6fr)_9rem_10rem_minmax(0,1fr)_8rem_6.5rem] xl:items-center xl:gap-x-4";

/**
 * "Upkeep Schedule" on the Problems tab, under All tickets (board and property manager): every active upkeep job,
 * soonest first, with its due date, where it stands and who usually does it. It replaces the Overdue card's upkeep rows;
 * overdue tickets are marked in the All tickets table itself.
 */
export async function UpkeepScheduleCard({ supabase, viewer }: { supabase: Supabase; viewer: RepairsViewer }) {
  const today = viewer.todayIso;
  const [tasksRes, ticketsRes] = await Promise.all([
    supabase
      .from("upkeep_tasks")
      .select("id, name, interval_months, due_month, last_done_on, next_due_on, trade, vendor_id")
      .eq("is_active", true)
      .order("next_due_on"),
    supabase.from("tickets").select("id, reference, upkeep_task_id").not("upkeep_task_id", "is", null).not("status", "in", '("resolved","closed")'),
  ]);
  const tasks = tasksRes.data ?? [];
  const names = await vendorNames(supabase, tasks.map((t) => t.vendor_id as string | null), viewer.canReadFinancials);
  const ticketByTask = new Map((ticketsRes.data ?? []).map((t) => [t.upkeep_task_id as string, { id: t.id as string, reference: t.reference as number }]));
  const overdueCount = tasks.filter((t) => (t.next_due_on as string) < today).length;

  return (
    <section aria-labelledby="upkeep-schedule-title" className="rounded-xl border border-line bg-paper">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-t-[11px] band bg-ink px-5 py-3">
        <div className="min-w-0">
          <h2 id="upkeep-schedule-title" className="eyebrow text-paper">
            Upkeep Schedule{tasks.length > 0 ? ` · ${tasks.length}` : ""}
          </h2>
          <p className="mt-0.5 text-[12px] text-ondark-mute">
            {overdueCount > 0 ? `${overdueCount} ${overdueCount === 1 ? "job is" : "jobs are"} past due. ` : ""}Regular jobs, soonest first.
          </p>
        </div>
        <Link href="/repairs?view=upkeep" className="inline-flex min-h-[44px] items-center text-[13px] font-medium text-paper underline underline-offset-2 sm:min-h-0">
          Add or edit upkeep
        </Link>
      </header>

      {tasks.length === 0 ? (
        <p className="px-5 py-4 text-[13px] text-mute">
          Nothing on the calendar yet.{" "}
          <Link href="/repairs?view=upkeep" className="text-ink underline underline-offset-2">
            Set up upkeep
          </Link>
        </p>
      ) : (
        <>
          <div aria-hidden="true" className={`${COLUMNS} hidden border-b border-line px-5 py-2 text-[12px] text-mute xl:grid`}>
            <span>Job</span>
            <span>Due</span>
            <span>Status</span>
            <span>Usual contractor</span>
            <span>Last done</span>
            <span />
          </div>
          <ul className="divide-y divide-line">
            {tasks.map((t) => {
              const id = t.id as string;
              const due = t.next_due_on as string;
              const w = whenLabel(due, (t.due_month as number | null) ?? null, today);
              const ticket = ticketByTask.get(id);
              const who = names.get((t.vendor_id as string | null) ?? "") ?? null;
              const sub = [cadenceWords(t.interval_months as number, (t.due_month as number | null) ?? null), t.trade ? tradeLabel(t.trade as string) : null].filter(Boolean).join(" · ");
              return (
                <li key={id} className={`flex flex-col gap-1.5 px-5 py-3 text-[13px] ${COLUMNS}`}>
                  <div className="min-w-0">
                    <Link href={`/repairs/upkeep/${id}`} className="text-[14px] font-medium text-ink underline-offset-2 hover:underline">
                      {t.name as string}
                    </Link>
                    <p className="text-[12px] text-mute">{sub}</p>
                  </div>
                  <div className="text-ink">{humanDate(due, today)}</div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Pill tone={w.tone === "bad" ? "bad" : w.tone === "warning" ? "warning" : "outline"}>
                      {w.status === "overdue" ? w.text : w.status === "due_soon" ? "Due soon" : "Scheduled"}
                    </Pill>
                    {ticket ? (
                      <Link href={`/maintenance/${ticket.id}`} className="text-[12px] text-ink underline underline-offset-2">
                        Ticket #{ticket.reference}
                      </Link>
                    ) : null}
                  </div>
                  <div className="min-w-0 truncate text-mute">{who ?? "No usual contractor"}</div>
                  <div className="text-mute">{t.last_done_on ? humanDate(t.last_done_on as string, today) : "Not done yet"}</div>
                  <div className="xl:text-right">
                    <Link href={`/repairs/upkeep/${id}`} className="inline-flex min-h-[44px] items-center font-medium text-ink underline underline-offset-2 xl:min-h-0">
                      {w.status === "overdue" || w.status === "due_soon" ? "Mark done" : "Open"}
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
