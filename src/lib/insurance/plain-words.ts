// One plain line for the coverage-check rules whose wording a first-time board member would not know.
// Presentation only: the rules and their findings are unchanged. Pure.

const PLAIN: Record<string, string> = {
  "IL-PROP-02": "Ask whether the building policy covers all causes of loss, not only a short list.",
  "IL-PROP-04": "Ask whether the policy pays to rebuild to current building code after a loss.",
  "IL-SUB-01": "Ask whether the insurer promises not to sue owners or the board to recover what it paid.",
  "IL-GL-02": "Ask whether owners are covered for claims about shared parts of the building.",
};

/** What a finding means in plain words, or null when it needs no translation. */
export function plainMeaning(ruleId: string): string | null {
  return PLAIN[ruleId] ?? null;
}
