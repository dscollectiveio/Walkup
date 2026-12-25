"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { pullBankHistory } from "./actions";

const WAIT_MS = 6_000;
const MAX_TRIES = 25;

/** Asks the bank for its history until all of it has arrived, then lets the page show the totals. */
export function HistoryWait() {
  const router = useRouter();
  const [gaveUp, setGaveUp] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const attempt = async (n: number) => {
      let waiting = true;
      try {
        const result = await pullBankHistory();
        waiting = result.waiting;
        if (!stopped) setError(result.error ?? null);
      } catch {
        if (!stopped) setError("Your bank couldn't be checked. Trying again.");
      }
      if (stopped) return;
      if (!waiting) router.refresh();
      else if (n >= MAX_TRIES) setGaveUp(true);
      else timer = setTimeout(() => void attempt(n + 1), WAIT_MS);
    };
    void attempt(1);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [router]);

  return (
    <div role="status" className="rounded-lg border border-line p-4">
      <p className="text-[15px] font-semibold text-ink">
        {gaveUp ? "Your bank is taking longer than usual" : "Getting your transactions…"}
      </p>
      <p className="mt-1 text-[14px] leading-relaxed text-mute">
        {gaveUp
          ? "They will keep coming in on their own. Check Bank later today."
          : "This usually takes a minute or two. Money in and money out show here once your bank has sent everything. You can leave this page."}
      </p>
      {error ? <p className="mt-2 text-[13px] text-bad-text">{error}</p> : null}
    </div>
  );
}
