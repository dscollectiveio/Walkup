/**
 * "Good morning, Doug." Time of day comes from the association's own clock —
 * the server computes the hour in the building's timezone (the one state on
 * record is Illinois), which keeps this a server component with no
 * hydration mismatch. A visitor in another timezone sees the building's
 * morning, which for a board member of that building is the right morning.
 */
export function Greeting({
  firstName,
  subline,
  hour,
}: {
  firstName: string;
  subline: string;
  hour: number;
}) {
  const timeOfDay = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";

  return (
    <div>
      <h1 className="text-[20px] font-bold tracking-tight text-ink">
        Good {timeOfDay}, {firstName}.
      </h1>
      <p className="mt-1 text-[13px] text-mute">{subline}</p>
    </div>
  );
}
