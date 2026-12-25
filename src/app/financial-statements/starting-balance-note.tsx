import Link from "next/link";

/** Shown until a board admin confirms what the bank account held when the books began. */
export function StartingBalanceNote() {
  return (
    <p className="border-l-[3px] border-warning bg-warning-tint px-3 py-2 text-[13px] text-warning-text">
      Starting balance not confirmed. Income and expenses below are not affected, but the cash in your books may not match your
      bank.{" "}
      <Link href="/bank-feed#starting-balance" className="underline underline-offset-2">
        Check it on the Bank page →
      </Link>
    </p>
  );
}
