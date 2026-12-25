# Walkup requirements

A living document. Started 2026-12-18. Built one step of the journey at a time.

## What a requirement is

A **requirement** is anything the app makes a person do before they can get what they came for: a field they must fill in, a step they must finish, a rule they must follow, or a question they must answer.

Examples: entering the EIN before taxes, picking a category for every bank transaction, two-step sign-in before signing in, filling every field on a new policy form.

## The three questions

Ask these of every requirement:

1. **Who says we need it?** A real person or rule (a law, the IRS, a bank, a vendor, Doug), not "we always did it this way".
2. **What breaks if we remove it?** If the answer is "nothing much", it goes.
3. **Can the app figure it out instead?** If it can, the person should not have to.

If no one can be named, it is probably a requirement nobody really asked for.

## Outcomes

Every challenged requirement ends in one of three results. None of them is "quietly vanish":

- **Delete.** Nobody needs it.
- **Derive.** The app already has the data, so it fills it in or does it for the person.
- **Defer.** It is real but not needed yet, so it moves behind a link or to the moment the feature needs it.

Walkup's guardrail still applies: never remove something a board needs to run the association.

## How to read the lists

Each requirement is one row:

- **Requirement**: what the person has to do, in plain words.
- **Kind**: field, step, rule, question or gate.
- **Enforced**: hard (the app blocks you) or soft (recommended only).
- **Why it exists**: the named source, or UNKNOWN.
- **Verdict**: left blank until we decide (Keep, Delete, Derive, Defer).

## The journey

1. Discover and sign up
2. Set up a building
3. Collect dues and pay
4. Day-to-day books
5. Repairs and upkeep
6. Manage and update
7. Insurance and taxes through the year
8. The owner's side
9. Account and billing

(The lists below are filled in as each step is reviewed.)

## Working copy

The full list (289 requirements across the 9 steps) lives in the Excel sheet "Walkup Requirements v9.xlsx", where each one can be flagged, given a verdict (Keep, Delete, Derive, Defer) and a note. This file holds the definition only; the sheet is the working copy. (The earlier editable page is retired.)
