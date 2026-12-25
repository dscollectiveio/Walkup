/**
 * The sample building (1.022). Everything here is made up. It is plain data in the code: it never touches the database, so
 * it can't show a real building or save anything. Totals are always added up from the rows, never typed.
 */
export const SAMPLE_NAME = "Sample Building (made up)";

export interface SampleLine { date: string; what: string; category: string; amount: number }

export const SAMPLE_START = 14200;

export const SAMPLE_BANK: SampleLine[] = [
  { date: "June 1", what: "Dues, Unit 1", category: "Dues", amount: 325 },
  { date: "June 1", what: "Dues, Unit 2", category: "Dues", amount: 325 },
  { date: "June 2", what: "Dues, Unit 4", category: "Dues", amount: 325 },
  { date: "June 3", what: "Dues, Unit 5", category: "Dues", amount: 325 },
  { date: "June 5", what: "Dues, Unit 6", category: "Dues", amount: 325 },
  { date: "June 8", what: "Example Power Co.", category: "Utilities", amount: -142.6 },
  { date: "June 10", what: "Example Insurance Co.", category: "Insurance", amount: -410 },
  { date: "June 15", what: "Pretend Plumbing", category: "Repairs", amount: -285 },
  { date: "June 20", what: "Made-Up Cleaning", category: "Cleaning", amount: -160 },
];

export interface SampleUnit { unit: string; owner: string; charged: number; paid: number; late?: string }

export const SAMPLE_UNITS: SampleUnit[] = [
  { unit: "Unit 1", owner: "Alex Example", charged: 325, paid: 325 },
  { unit: "Unit 2", owner: "Sam Sample", charged: 325, paid: 325 },
  { unit: "Unit 3", owner: "Pat Pretend", charged: 325, paid: 0, late: "22 days late" },
  { unit: "Unit 4", owner: "Jo Madeup", charged: 325, paid: 325 },
  { unit: "Unit 5", owner: "Chris Fiction", charged: 325, paid: 325 },
  { unit: "Unit 6", owner: "Lee Placeholder", charged: 325, paid: 325 },
];

export const SAMPLE_REST = [
  { area: "Documents", line: "Declaration, insurance policy and last year's budget, in one place." },
  { area: "Taxes", line: "Shows the next deadline and what is still missing." },
  { area: "Maintenance", line: "Next job: clean the gutters, in October." },
  { area: "Insurance", line: "The policy renews in 74 days." },
];

const cents = (n: number) => Math.round(n * 100);
const sum = (ns: number[]) => ns.reduce((t, n) => t + cents(n), 0) / 100;

export function sampleTotals() {
  const moneyIn = sum(SAMPLE_BANK.filter((l) => l.amount > 0).map((l) => l.amount));
  const moneyOut = -sum(SAMPLE_BANK.filter((l) => l.amount < 0).map((l) => l.amount));
  return { moneyIn, moneyOut, balance: sum([SAMPLE_START, moneyIn, -moneyOut]), owed: sum(SAMPLE_UNITS.map((u) => u.charged - u.paid)) };
}
