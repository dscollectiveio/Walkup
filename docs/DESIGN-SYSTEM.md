# Walkup brand and design guidelines

Version 2, updated 2026-11-14 (first approved by Doug, 2026-10-19). This is the single
reference for how Walkup looks, reads and behaves, in the app and on the marketing
site. The visual version is `docs/design-system.html` (open it in a browser; it has a
light/dark switch). The values here are copied from the app's own files:

- Tokens and global CSS: `src/app/globals.css`
- Shared components: `src/components/ui.tsx`, `src/components/collapsible-card.tsx`,
  `src/components/section-header.ts`, `src/components/repairs/styles.ts`
- The mark and lockup: `src/components/mark.tsx`
- Contrast ratios for every derived color: `docs/reference/signal-theme.md`

If the app and this document disagree, fix the one that is wrong and say so in the
commit. Settled product decisions live in `docs/DECISIONS.md` and win over this file
where they overlap.

## Contents

1. Brand and voice
2. The mark, wordmark and lockup
3. Color (tokens, light and dark)
4. Typography
5. Layout, spacing and shape
6. Responsive rules
7. Headers (four levels)
8. Buttons
9. Forms and inputs
10. Status and feedback
11. Data display
12. Patterns
13. Motion
14. Dark mode
15. Copy and content
16. Honesty and trust rules
17. Accessibility
18. Marketing site
19. Decisions recorded
20. Checklist for any new page or change

## 1. Brand and voice

Walkup is a calm, honest assistant for a volunteer HOA board. The reader is a neighbor
who was voted onto the board, has no finance, accounting, insurance or building
background, and is doing this in the evening, often on a phone. A page works when that
person can finish the job correctly without help, and loses nothing the board needs.

- **Plain English first, number second.** A sentence says what is true ("You're all
  paid up"); the figure supports it.
- **Calm and warm.** Cream ground, white cards, navy structure, gold as the one
  accent. No card shadows, no gradients, nothing decorative that carries no meaning.
- **Show your work.** Every number can be traced to the records it came from. Status
  is never carried by color alone; it always has words.
- **Never clever with money.** Walkup prepares and reminds; the board decides. Copy
  and controls never imply Walkup moves money, holds money or sends email unapproved.
- **Simple, but complete.** Simplify by moving, merging or defaulting. Never by
  dropping a fact or feature the board needs.
- **Everyone can use it.** Contrast 4.5:1 or better, a visible gold focus ring on
  everything, 44px touch targets, motion that respects "reduce motion".

Personality in one line: a patient, precise treasurer who explains things without
talking down.

## 2. The mark, wordmark and lockup

From the Brand Logo Package v1.0 (Oct 2026), implemented in `src/components/mark.tsx`.
Use the component; never redraw it.

- **The mark ("Coin on top"):** a gold coin with a keyhole on top of a cream circle and
  a brick circle. Three owners, one building. The navy strokes are the separators and
  always take the color of whatever sits behind the mark.
- **Brand colors in the mark:** navy `#1B2A41`, gold `#D9A441`, cream `#F5EFE3`, brick
  `#A3432F`.
- **Tile variant:** the app icon. Navy square, corner radius 22% (14 on a 64 grid).
  Used for the favicon, app icons (`public/icon-192.png`, `icon-512.png`) and the
  light-theme lockup.
- **Bare variant:** the mark with no tile, on any background; pass that background
  color so the separators and keyhole match it. Used in the dark-theme lockup.
- **Wordmark:** "Walkup", Outfit Medium (500), -3% tracking, line height 1, Title
  case, the same everywhere and in every theme (class `.wordmark`).
- **Lockup:** tile plus navy wordmark on light; bare mark plus cream wordmark on dark
  (`.brand-on-light` and `.brand-on-dark` swap automatically; inside a light island
  such as the landing page the light lockup stays).
- **Entrance animation** (sign-in and splash only, `animate`): the two circles pop in,
  the coin drops on top, the keyhole fades in, about 1.3 seconds total, once. Skipped
  under reduced motion.
- **Please don't:** recolor the mark, stretch it, add effects or shadows, change the
  keyhole, set the wordmark in another weight or typeface, or build new variants.

## 3. Color

Always use the token (a Tailwind utility such as `bg-ink`, `text-mute`), never a hex
value, so dark mode works. Never write `#D9A441`; write `bg-brass`.

### 3.1 Core palette

| Token | Light | Dark | Use |
|---|---|---|---|
| `ink` | #1B2A41 navy | #F5EFE3 cream (inverts) | text, primary buttons, header bands |
| `ink-mid` | #283B5A | #E6DFD0 | hover on navy |
| `ink-deep` | #111B2C | #FFFFFF | deepest navy |
| `slate` | #2D4A7C | #8C9BB7 | blue for charts and links on neutral |
| `brass` | #D9A441 gold | #D9A441 | the one accent: header edges, focus ring, open or current things, bars |
| `on-brass` | #1B2A41 | #1B2A41 | text on a gold fill (always navy, 7.4:1) |
| `eyebrow` | #8A5F12 | #D9A441 | gold labels on cream (gold itself fails contrast as text on cream) |
| `moss` | #2F7A5C | #86B2A0 | brand green |
| `rust` | #A3432F brick | #D0897E | brand red |

### 3.2 Ground and neutrals

| Token | Light | Dark | Use |
|---|---|---|---|
| `bone` | #F5EFE3 cream | #111B2C | the page |
| `paper` | #FFFFFF | #1B2A41 | cards |
| `fill` | #ECE5D6 | #2A3A54 | nested panels, bar tracks, hover |
| `line` | #E3DED3 | #36465F | hairlines and dividers |
| `line-strong` | #CDC6B6 | #566680 | input borders, secondary buttons |
| `mute` | #5B6475 | #A3ACBD | secondary text (6.1:1 on white) |
| `mute-soft` | #8E93A3 | #8A93A4 | optional or disabled hints only |
| `ondark-mute` | #A9B3C7 | #4B5878 | muted text on a navy band (on the cream band in dark) |
| `section-label` | #5E6C8C | #9FB0D4 | small section labels |

### 3.3 Navigation tokens

The sidebar has its own tokens so the band's dark inversion never touches it.

| Token | Light | Dark |
|---|---|---|
| `nav` | #FFFFFF | #1B2A41 |
| `nav-hover` | #F5EFE3 | #2A3A54 |
| `nav-text` | #1B2A41 | #F5EFE3 |
| `nav-muted` | #5B6475 | #A3ACBD |
| `nav-divider` / `sidebar-divider` | #E3DED3 | #36465F |
| `nav-rule` (the heavy rule above the collapse button and account row) | #1B2A41 | #4F6A99 |
| `nav-active` (selected tab fill) | #1B2A41 | #F5EFE3 |
| `nav-active-text` | #FFFFFF | #1B2A41 |

### 3.4 Status families

Five families: `good`, `warning`, `bad`, `info`, `neutral`. Each has a base color, a
`-tint` (fill), a `-line` (border or rule) and a `-text`. Always pair a tint with its
own text color; never mix a tint from one family with text from another.

| Family | Base | Tint | Line | Text |
|---|---|---|---|---|
| good (green) | #2F7A5C | #E8F1EC | #C3DDD0 | #1E5540 |
| warning (gold) | #D9A441 | #F8EFDB | #E4CEA6 | #8A5F22 |
| bad (brick) | #A3432F | #F7EBE6 | #E4C4BC | #7A2519 |
| info (blue) | #2D4A7C | #EAEFF7 | #C6D3E8 | #1D3560 |
| neutral (slate) | #5B6475 | #ECE5D6 | #E3DED3 | #1B2A41 |

Dark values lighten each family until it passes contrast (for example good text
#C1D7CE on tint #193143, bad text #EACAC5 on #31273A, warning tint is warmer #3A3427 so
gold callouts read as gold, not grey).

### 3.5 Data series, in order

Light: navy blue #2D4A7C, gold #D9A441, green #2F7A5C, brick #A3432F, slate #5B6475,
light blue #8FA3C4, violet #7A5C99, teal #3F8FA3 (`series-1` to `series-8`). Dark swaps
to lighter equivalents (#96A5BE, #D9A441, #86B2A0, #D0897E, #A3ACBD, #B7C3DA, #B9A3D6,
#8FC0CC). Use them in order; never use a series color for status.

### 3.6 Table and list row states

Used on the Transactions table and any sort-this-list screen.

| Token | Light | Meaning |
|---|---|---|
| `--w-head-bg` / `--w-head-line` / `--w-head-text` | #F3EEE3 / #DDD5C4 / #5B6272 | table header |
| `--w-row-ready` (+ `-bar`, `-hover`, `-sel`) | #F4F8F5, bar #3F7D58 | has a category, not posted yet |
| `--w-row-attn` (+ `-bar`, `-hover`, `-sel`) | #FCF8EE, bar #C9A24D | no category yet, needs a person |
| `--w-total-col` | #FAF8F3 | the Total column on the side-by-side statement |
| `--w-gold-tint` | #F5ECD8 | a faint gold wash |

A 3px colored bar on the row's left edge carries the state; the row also says it in
words.

### 3.7 Rules for gold

Gold marks things that are current or chosen: the left edge of a header, the open unit,
the current quarter, the focus ring, the Additional Agreed Assessments bar. It is never
body text on cream (use `eyebrow` for gold-looking text), and text on a gold fill is
always navy. Paid-progress bars are green; gold bars are for the assessment only.

## 4. Typography

One typeface: **Outfit**, loaded through `next/font` as `--font-outfit` in weights 400,
500, 600, 700 and 900, `display: swap`. No serif and no monospace; the serif and mono
font variables both point to Outfit. System sans is the fallback.

| Role | Style |
|---|---|
| Page title (`h1`) | 20px, bold, `tracking-tight`, `text-ink`; subtitle `mt-1 text-mute` |
| Section title (eyebrow) | `.eyebrow`: 13px, weight 900, uppercase, +7% tracking, line height 1.25 |
| Headline answer | 18px bold, in the status text color |
| Body | 14px (13px in dense cards) |
| Secondary | 12 to 13px, `text-mute` |
| Small label | 11px, uppercase, +6% tracking, `text-mute` |
| Figures (money, counts) | `.figures`: weight 600, tabular lining numerals, -1% tracking |
| Stat value | `.figures` at 26px (`Stat`); the Total bank balance is 22px |
| Wordmark | Outfit Medium 500, -3% tracking |

- Headings (`h1` to `h3`) have -0.01em tracking and stay bold.
- `.tabular` gives tabular numerals to anything that must line up in a column.
- Form inputs are 16px on phones (no iOS zoom) and 14px from the `sm` breakpoint up.
- Sentence case everywhere except eyebrow labels.
- iOS text inflation is off (`text-size-adjust: 100%`).

## 5. Layout, spacing and shape

- **Page shell:** `<main>` is centered, `max-w-[1100px]`, `px-6 py-8`, `px-8` from 900px.
  Forms and account pages are narrower (up to 860px). The footer uses the same width.
- **Sidebar:** 288px open, 72px rail, set by `--sidebar-width` and `html[data-sidebar]`
  (cookie `walkup.sidebar`). White; the selected tab is navy with white text (cream with
  navy text in dark). The collapse button is full width with a heavy `nav-rule` above it.
- **Top bar:** 56px navy band, sticky. Help and Sign out are underlined text links; the
  gold initials circle opens Your account.
- **Card:** white `paper`, 1px `line` border, 8px radius (12px for unit cards), no
  shadow; body padding `px-5 py-4`.
- **Shape scale:** cards 8px (`rounded-xl`), buttons 6px (`rounded-md`), inputs 6 to 8px
  (`rounded-lg`), nested panels 6px, pills fully round. Small radius 4px.
- **Depth:** only floating things (menus, dialogs, toasts) get the one soft shadow
  (`0 8px 24px` at 12% black light, 50% dark). An opened unit card gets a medium shadow
  to show it is active.
- **Spacing:** steps of 4, 8, 12, 16, 20, 24. Sections of a page 24px apart; cards
  inside a card 16px apart.
- **Dividers:** a thin `line` between sections of one card; a summary row and the list
  under it are separated by a divider with 20px above and below.
- **Anchored links** land below sticky headers (`scroll-padding-top: 76px` on the
  marketing site).

## 6. Responsive rules

- **Breakpoints:** 1024px (sidebar forced to the 72px rail below it), 900px (page
  gutters grow), 768px (sidebar becomes a drawer and takes no width), 640px (`sm`:
  inputs go from 16px to 14px, dense layouts go from stacked to inline).
- **Phones:** nothing may scroll sideways (`overflow-x: clip` on body; wide tables sit
  in their own scrolling strip). Tab strips scroll sideways inside their own strip.
- **Touch targets:** at least 44px high on phones for every button, link in a row,
  summary toggle and form control. Dense 28 to 32px controls grow to 44px under `sm`
  (`min-h-[44px] sm:min-h-0`).
- **Stack, don't shrink:** rows that carry label, text and actions wrap on phones with
  actions under the text and indented to line up with the text.
- **Drawer open:** the page scroll locks (`html[data-drawer="open"]`).
- **Check every change at 380px wide.**

## 7. Headers (four levels)

The rule: the page-level card gets the strong navy band; anything inside a card gets a
soft tint with a gold edge.

1. **Page card header:** `<Card navy title="..." hint="..." action={...}>` or
   `<CollapsibleCard>`. Navy band (`band bg-ink`, `px-5 py-3`), eyebrow title, muted
   hint (`ondark-mute`), light buttons on it (`HEADER_BUTTON`). Stays navy in dark mode
   (a lighter, bluer navy #263C62). A non-navy `Card` uses a plain `border-b` header.
2. **Section header:** `SECTION_HEADER`: 7% navy tint, 3px gold left edge, 12px bold
   uppercase. For sections inside a card (The unit, People in this unit, Association,
   Location, Building).
3. **Summary card header:** `CARD_HEADER`: the same bar at 11px, for small summary
   cards (Building details, Insurance policy, Owner).
4. **Item header:** the same bar at a 14% tint, used when the header carries content and
   controls (each unit on the Dues tab).

**Collapsible card** (`CollapsibleCard`): a navy-header card whose body collapses from a
light button in the header (Collapse or Expand, with a chevron that turns 90 degrees).
The body stays mounted when collapsed so searches and forms keep their state.
`defaultOpen={false}` for reference material (lists of figures, rules and sources);
`collapsedSummary` shows a one-line summary and a primary Expand button while closed.

## 8. Buttons

Shared classes live in `src/components/repairs/styles.ts` and `ui.tsx`. Use them; do not
write a new long class string for an existing role.

| Role | Class | Look |
|---|---|---|
| Primary | `btnPrimary` | navy, white text, 13px medium, 44px, 6px radius |
| Secondary | `btnSecondary` | white, strong border, navy text, 44px |
| Danger (the confirm step) | `btnDanger` | white, brick border and text, 44px |
| Link | `btnLink` | underlined text, 44px tap height |
| On a navy band | `HEADER_BUTTON` | light button, navy text, 44px on phones |
| Dense (inside cards) | same colors at 28 to 32px | only where the surrounding row is itself clickable; 44px on phones |
| Panel toggle | navy dense button; the open one gets `ring-2 ring-brass` | one panel open at a time |
| Expand / Collapse | light button on the band with a chevron | |
| Inline text action | 12px underlined text button, 44px tall on phones | "Why", "Show", "Change" |

- One primary action per area. Labels are sentence-case verbs a person would say
  ("Record a payment", "Take them off this unit"), never a bare "Submit" or "OK".
- **Destructive actions are two steps, inline:** a small red text link, then a
  plain-words warning plus a Confirm button and Cancel. Never a pop-up for routine
  removals. A reversible dismissal ("Not relevant to us") lives inside the opened item.
- Disabled is 60% opacity. The gold focus ring is never removed.
- Links open in a new tab only for outside sites, with `rel="noopener noreferrer"` and an
  arrow after the label ("Source ↗").

## 9. Forms and inputs

- Label above the box (`labelClass`: 13px medium); help text 12px `text-mute` below
  (`hintClass`); errors 13px `text-bad-text` next to the box (`errorClass`), focus moves
  to the first problem. Optional fields say "optional" in soft text.
- Inputs: `inputClass` (44px, 1px strong border, 8px radius, white fill, 16px on phones).
  `textareaClass` matches.
- **Dollar boxes** use `MoneyInput`: format as you type ($5,400, cents allowed); the form
  saves the plain number. **Whole numbers** use `IntegerInput` (1,250). **Bathrooms** use
  `BathroomsInput` (always one decimal: 1.0, 2.5). **Phone numbers** use `PhoneInput`.
  **Addresses** use `AddressInput` (suggestions, a Unit / Apt box, a USPS check, always
  overridable). Money and numbers are right-aligned in their boxes.
- Two to four options that switch a mode are a pill-shaped segmented control (selected =
  navy), a `radiogroup`. Radios and checkboxes use a full 44px row (`choiceRow`; the
  checked row gets an ink border).
- Selects are 16px on phones, 13 to 14px from `sm`, 44px tall.
- Uploads use the shared upload component; show the file name and a way to remove it.

## 10. Status and feedback

- **Answer banner** (`<Answer status headline detail>`): sentence first, a 3px
  status-colored left rule, square corners, tinted fill, optional action buttons below.
  Statuses: good, attention (warning), bad, neutral.
- **Provisional notice** (`<Provisional>`): a warning-tinted bar, "Have an accountant
  check this before you file", used wherever a figure is a draft.
- **Pills:** standing pills use the status tint and text pairs; "Required" is a navy
  pill, "Voluntary" is neutral; a share or percentage is a translucent gold bubble
  (`bg-brass/20`, `border-brass/40`).
- **Dots:** a 10px round dot (`bg-bad` for needs-action, `bg-warning` for worth-asking)
  leads each row of an attention list; the sentence beside it says the same in words.
- **Errors** are a bad-tinted bar with a left rule and a sentence that says how to fix
  it. A failed data read says so ("We couldn't load..."); it never shows $0.
- **Empty states** are one calm sentence and one next step (`Empty`).
- **Toast:** a short navy pill at the bottom center, `role="status"`, gone after 5
  seconds, the one place a shadow appears outside menus and dialogs.
- **No-access screens** (`Restricted`, `BoardOnly`): a dashed card that says who can see
  it and where an owner can go instead.
- **Loading:** `route-loading` skeletons and the shared `Spinner`; never a blank screen.

## 11. Data display

- **Stat card** (`Stat`): 11px label, 26px `.figures` value, 13px note; tone is neutral,
  good or bad text color.
- **Dues year bar:** four quarters (green `bg-good`); money paid fills Q1 first; the
  current quarter has a gold ring; "behind" counts only fully passed quarters. Collapsed
  version: the same four segments, thin (6px), with tiny Q labels.
- **Additional Agreed Assessments:** one gold bar, always a different color from the dues
  bar and never part of it.
- **Coverage-style grids** (Insurance): a header row of 11px uppercase labels, one row per
  item, a status dot or pill, limits in `.figures`; on phones the columns stack.
- **Tables:** money right-aligned with `.figures`; a zero in a table cell is a dash
  (`MoneyOrDash`), not $0.00; column headers 11px uppercase `text-mute`.
- **Charts:** series colors in order, a text label or legend always present, no
  gradients, gridlines in `line`.
- **Money format:** dollars with commas, cents only when they matter (`money`,
  `moneyRounded`). **Percentages** shown whole (60%) in sentences, one decimal at most in
  tables.

## 12. Patterns

- **Page anatomy:** title (20px) and one-line subtitle; any urgent notices as Answer
  banners; then the cards, each with a navy band. Page title and subtitle in the standard
  style on every page.
- **Tab strip:** a pill-shaped segmented nav of links (`aria-current="page"`), each tab
  its own URL, 44px tall, scrolls sideways inside its own strip on phones. Selected = navy
  with cream text. Examples: Insurance (Your coverage, Get quotes), Dues, Budget.
- **Needs-attention list:** one line per item: a dot, a bold sentence, muted detail, then
  actions ("Why", then the one or two buttons that do it). "Why" opens the explanation in
  place; "Not relevant to us" lives inside it. Related questions merge into one row with
  one email button.
- **Collapsible unit card (Dues):** one per row, full width, item header, condensed strip
  when closed; open shows details left, panel buttons right, bars below.
- **Accordion:** only one item open at a time (units on Building & Owners); the open one
  is lit on the building graphic with a soft gold wash.
- **Edit in place:** Edit opens the form in the card (the card grows taller). Save is
  navy, Cancel is plain text. Nothing saves until Save.
- **Draft emails:** Walkup opens a draft in the person's own email app; nothing is sent
  by Walkup unless a board admin approves it. The draft is shown first.
- **Step strips:** a numbered or arrow-linked strip shows where a person is in a task
  (Check the figures, Send to your accountant, Confirm each line, Export, Mark as filed).
- **Where things live:** setting up and changing live on a tab's own page; Your account
  (the gold circle) holds profile, plan, security and data. Walkup's own billing is never
  in the sidebar.
- **Tab names (sidebar order):** Dashboard, Announcements; Finances & Dues: HOA Dues, Bank
  Feed & Transactions, Financial Statements, Budget & Spending; Taxes & Insurance: Taxes,
  Insurance; Maintenance: Find a Contractor, Repairs & Upkeep; Building: Building &
  Owners, People & Access, Documents.
- **Disclaimer footer:** one short sentence in the page footer ("Walkup isn't an
  accountant or lawyer. Have one review these before you rely on them for filings.").
  A page with its own fuller disclaimer (Insurance) hides the footer sentence so it
  appears once.

## 13. Motion

Color and border changes 300ms; bars grow over 500ms; the sidebar slides 160ms; landing
sections fade and rise over 800ms; the dashboard money card slides each view in over
1.75s with a progress bar; the next announcement slides in over 380ms; an urgent item's
button gives a small slow nudge to the right every 2.4s (paused on hover); the sign-in
tip fades in and its loading bar fills to the next tip; the mark's entrance is 1.3s.
Animation shows what changed, never decorates, and every animation drops to none under
"reduce motion" (`prefers-reduced-motion`).

## 14. Dark mode

Cream and navy swap roles: the page is deep navy (#111B2C), cards are the navy itself
(#1B2A41), nested panels one step lighter, text is cream. Navy bands stay navy (`.band`
re-scopes the tokens to #263C62 with cream text). The sidebar's selected tab inverts to
cream. Status colors lighten until they pass contrast (`docs/reference/signal-theme.md`).
The theme is chosen from a saved setting or the system preference before first paint, so
it never flashes light. Never write a color value in a component; use a token and both
themes work. `data-theme="light"` on an element keeps a subtree light (the landing page).

## 15. Copy and content

- **No em dashes** in anything a person reads. Use a period, comma or colon.
- Plain words, short sentences, say what happens next; say who ("a board admin can...",
  "only the board sees...").
- **Lead with the answer** in a sentence; the number supports it.
- **Explain jargon once, in place:** plain words first, the technical term in brackets
  (`Jargon`), or a one-line "What this means" under the item. Examples: EIN ("the
  association's tax ID"), W-9 ("tax ID form"), 1120-H ("the short federal tax return"),
  cash basis ("counts money when received or paid, not when billed").
- **Verbs for buttons**, sentence case: "Ask your agent", "Mark as filed", "Get quotes".
- Walkup never says it moves, holds or sends money. Email is "sent only after a board
  admin approves it"; everything else is a draft in your own mail app.
- Money in dollars with commas ($5,400), cents only when they matter. Dates written out
  (June 1, 2026), Chicago time. Whole-number percentages in sentences.
- Never show internal names (table, column or function names, raw URLs inside a
  sentence). Show "the IRS rate table", not `tax_parameters`.
- Same fact, same words everywhere; a fact appears once on a page.
- Estimates are labeled "estimated"; unchecked sources are labeled (see section 16).

## 16. Honesty and trust rules

- **Never fabricate data.** Show nothing, or an honest "not on file", rather than a
  guessed value. Only text a person wrote or a rule a person checked is stated as fact.
- **A failed or missing read is never shown as zero.** Say it could not load.
- **Label what has not been checked:** dates and links read "retrieved Oct 11, 2026, not
  yet checked by a person" until a person verifies them; estimates say "estimated".
- **"All set" must be true.** It shows only when nothing is overdue, unconfirmed or
  failed to load.
- **Advice limits:** Walkup is not an accountant, lawyer, insurance broker or financial
  advisor. Where a decision has legal or tax weight, the page says to ask a CPA, attorney
  or agent, and gives the plain reason.
- **Owner visibility:** an owner sees their own unit; financial and board pages say who
  can see them. Accountants see only what their role grants.

## 17. Accessibility

Visible 2px gold focus ring everywhere (`:focus-visible`, offset 2px, never removed);
contrast 4.5:1 for text and 3:1 for large text and control edges (ratios in
`docs/reference/signal-theme.md`); 44px targets on forms, primary actions and anything a
thumb taps; every control labeled; toggles use `aria-expanded`; segmented controls are a
`radiogroup`; tab strips use `aria-current`; toasts use `role="status"`; icons that carry
meaning have text beside them or an accessible name; nothing important by color alone;
tables keep real header cells; links to outside sites say so.

## 18. Marketing site

Landing bands rotate (blue, taupe, white; `.land-blue`, `.land-taupe`, `.land-white`),
and the page is always light (`data-force-light`). Blue bands re-scope the tokens to their
dark-surface values so cards, headings and lines inside just work; white bands swap the
card color to taupe. Gold buttons have navy text. The header is sticky with a dividing
line, in-page links glide (off for reduced motion), sections fade and rise in on scroll,
the hero is a slideshow with a progress bar under the active tab, and "How it works" has
small looping pictures that only run when on screen and motion is welcome. Same typeface,
same tokens, same plain voice as the app.

## 19. Decisions recorded

2026-10-19:
1. Two header strengths: sections 7%, items 14%.
2. Two button heights: 44px on forms, 28 to 32px inside dense cards (44px on phones).
3. Expand/Collapse buttons are light on the band; Your account keeps its pill tab strip.
4. Buttons on a navy band are light with navy text.
5. Gold is the only accent; paid-progress bars are green.
6. Older pages are brought in line with this document.

2026-11-14 (added in version 2):
7. Pages that show the same fact twice show it once (Insurance simplification).
8. Tab strips are two to four pill tabs; one page, one disclaimer.
9. Reference material (lists of figures, rules, sources) starts collapsed.
10. A failed read is never $0; "All set" is shown only when true (Taxes).
11. Plain meaning sits next to every rule or term a novice would not know.

## 20. Checklist for any new page or change

- Top-level cards are `Card navy` or `CollapsibleCard`; inside a card use `SECTION_HEADER`
  or `CARD_HEADER`.
- Buttons use the shared classes; no new long button class strings.
- No hex colors, no em dashes, no removed focus rings, money in `.figures`.
- Page title and subtitle in the standard style; copy in plain English; jargon explained.
- Each fact appears once; the answer comes before the number.
- Every state exists: empty, loading, error, partial, done.
- 380px wide: no sideways scroll, 44px targets, stacked rows.
- Light and dark both checked; status never by color alone.
- Honesty rules in section 16 hold; nothing invented, unchecked things labeled.
