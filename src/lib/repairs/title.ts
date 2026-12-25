// The title of a reported problem, written from what the person typed, so nobody has to compose one. Pure.

const MAX = 80;

/** The first sentence, cut at a word. Only a photo: say so, and where. */
export function titleFromReport(description: string | null | undefined, inUnit: boolean): string {
  const text = (description ?? "").replace(/\s+/g, " ").trim();
  if (text.length < 4) return inUnit ? "Photo of a problem in a unit" : "Photo of a problem in a shared area";
  const sentence = text.split(/(?<=[.!?])\s/)[0].replace(/[.!]+$/, "").trim();
  const base = sentence.length >= 4 ? sentence : text;
  const capped = base.charAt(0).toUpperCase() + base.slice(1);
  if (capped.length <= MAX) return capped;
  const cut = capped.slice(0, MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 40 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, "")}…`;
}
