/**
 * The marketing site's facts, in one place. The landing page, its metadata,
 * the structured data for search engines, the footer, policy pages and error
 * messages all read from here, so a change is made once.
 *
 * Values marked TODO(doug) are placeholders until Doug supplies the real
 * thing. Where a placeholder would show up on the live site as nonsense,
 * the page falls back to something true instead (see the helpers below).
 */

export const SITE_URL = "https://www.walkuphoa.com";

// Mail to walkuphoa.com is forwarded by ImprovMX (set up Oct 2026) to Doug's inbox.
// The catch-all (*) means any address works; these are the ones the app uses,
// each for one purpose so mail can be sorted and, later, split between people.
/** General questions: the landing page, footer, privacy and the public listing. */
export const CONTACT_EMAIL = "hello@walkuphoa.com";
/** Help with an account or a problem using Walkup. */
export const SUPPORT_EMAIL = "support@walkuphoa.com";
/** Pricing, fit, walkthrough requests and associations over 20 units. */
export const SALES_EMAIL = "sales@walkuphoa.com";
/** Vulnerability reports (security.txt and the Security page). */
export const SECURITY_EMAIL = "security@walkuphoa.com";

/** The booking page for the 15-minute walkthrough. */
export const BOOKING_URL = "https://calendly.com/dscollective/walkup-app-walkthrough";

/** The legal entity that operates Walkup: the footer copyright, the Terms and the Privacy Policy. */
export const LEGAL_ENTITY = "DS Collective LLC";

/**
 * DS Collective LLC's postal address. Every email Walkup sends on behalf of an
 * association carries it in the footer (CAN-SPAM, DECISIONS #36), so sending
 * refuses to start while this is a placeholder. Do not invent one.
 */
export const LEGAL_ADDRESS = "2158 N Damen Ave #4, Chicago, Illinois 60647";

// TODO(doug): a real quote from a real board member. Null renders nothing; never write a placeholder quote.
export const TESTIMONIAL: { quote: string; name: string; role: string } | null = null;

/**
 * Whether owner dues payments run through Walkup. False today: Walkup reads
 * the bank and never touches money. Flip only when online owner payments ship.
 */
export const DUES_PAYMENTS_ENABLED = false;

/** security.txt must be renewed before this date (RFC 9116). Bump it each year. */
export const SECURITY_TXT_EXPIRES = "2027-10-14T00:00:00.000Z";

const isPlaceholder = (v: string) => v.startsWith("TODO");

/** True once LEGAL_ADDRESS is a real address. Outbound email stays "not set up" until then. */
export const legalAddressIsSet = !isPlaceholder(LEGAL_ADDRESS);

/** Where "Book a walkthrough" goes: the booking page once set, an email until then. */
export const bookingHref = isPlaceholder(BOOKING_URL)
  ? `mailto:${SALES_EMAIL}?subject=${encodeURIComponent("Walkup walkthrough")}`
  : BOOKING_URL;

/** The copyright holder in the footer: the legal entity once set, the product name until then. */
export const copyrightHolder = isPlaceholder(LEGAL_ENTITY) ? "Walkup" : LEGAL_ENTITY;

/** Who runs Walkup, as the Terms name it: the legal entity once set, the founder until then. */
export const operatorName = isPlaceholder(LEGAL_ENTITY) ? "Walkup, operated by Doug Smart" : `${LEGAL_ENTITY}, which operates Walkup`;

// ---- Pricing (Doug's pricing one-pager, Oct 2026) ------------------------------

export const PLANS: { name: string; units: string; month: number; year: number; featured?: boolean }[] = [
  { name: "Starter", units: "2 to 6 units", month: 19, year: 190 },
  { name: "Building", units: "7 to 12 units", month: 39, year: 390, featured: true },
  { name: "Association", units: "13 to 20 units", month: 59, year: 590 },
];

/** Annual plans: two months free (each `year` above is 10 × `month`). */
export const ANNUAL_NOTE = "2 months free";

/** The founding offer (DECISIONS #44): free for the first year, for the first 25 associations. */
export const FOUNDING = { associations: 25, months: 12 } as const;

// ---- FAQ: the page and the FAQPage structured data both render this -------------
// Written the way treasurers search. Each answer stands alone so search and AI
// tools can quote it whole. The Form 1120-H answers are worth an accountant's read.

export type FaqGroup = "For treasurers" | "About Walkup" | "Data and security";

export type FaqLink = { label: string; href: string };

/** `links` are the "learn more" links shown under an answer on the page; the search-engine data keeps only q and a. */
export const FAQ: { group: FaqGroup; q: string; a: string; links?: FaqLink[] }[] = [
  {
    group: "For treasurers",
    q: "What should a small self-managed condo association look for in software?",
    a: "Look for software built for small, volunteer-run buildings rather than large managed communities. Walkup is built for Illinois condo associations of 2 to 20 units and covers bookkeeping, dues, budgets, financial statements and Form 1120-H prep for a flat $19 to $59 a month.",
    links: [{ label: "See All Features", href: "/features" }, { label: "See Pricing", href: "/#pricing" }],
  },
  {
    group: "For treasurers",
    q: "How do I keep track of HOA dues without a spreadsheet?",
    a: "Connect the association's bank account to software that matches each deposit to a unit. Walkup does this automatically, shows who's paid and who's behind, and prepares reminders for a board admin to approve and send.",
    links: [{ label: "HOA dues and reminders", href: "/features#cat-dues" }, { label: "Financial management", href: "/features#cat-finance" }],
  },
  {
    group: "For treasurers",
    q: "What does an HOA treasurer need to do each month?",
    a: "Record income and expenses, confirm who paid dues, follow up on late payments, and compare spending to the budget. With Walkup, that routine takes about 15 minutes.",
    links: [{ label: "How it works", href: "/#how-it-works" }, { label: "Financial management", href: "/features#cat-finance" }],
  },
  {
    group: "For treasurers",
    q: "Does a condo association have to file a tax return?",
    a: "Yes. Most condo associations file a federal return every year, usually Form 1120-H or Form 1120, even if they owe little or no tax. Walkup prepares the figures from your books so your board or accountant can file.",
    links: [{ label: "Tax prep support", href: "/features#cat-tax" }],
  },
  {
    group: "For treasurers",
    q: "What is Form 1120-H?",
    a: "Form 1120-H is a simplified federal tax return for homeowners and condo associations. Qualifying associations pay tax only on non-dues income, such as interest, and do not pay tax on member dues. It is due on the 15th day of the fourth month after the association's tax year ends.",
    links: [{ label: "IRS: About Form 1120-H", href: "https://www.irs.gov/forms-pubs/about-form-1120-h" }, { label: "Tax prep support", href: "/features#cat-tax" }],
  },
  {
    group: "For treasurers",
    q: "Does our association qualify for Form 1120-H?",
    a: "Generally, at least 60% of gross income must come from owner dues and assessments, and at least 90% of spending must go to the building and common areas. Walkup runs these checks from your books all year, so you know before tax season. Confirm the final decision with your accountant.",
    links: [{ label: "See the Form 1120-H check", href: "/features#cat-tax" }, { label: "IRS: About Form 1120-H", href: "https://www.irs.gov/forms-pubs/about-form-1120-h" }],
  },
  {
    group: "For treasurers",
    q: "How do we hand off the books when the treasurer changes?",
    a: "Keep everything in a shared system instead of one person's files. In Walkup, the full history, documents and budget stay with the association, and the new treasurer gets their own login in minutes.",
    links: [{ label: "Roles and invites", href: "/features#cat-building" }, { label: "Documents", href: "/features#cat-documents" }],
  },
  {
    group: "About Walkup",
    q: "Does Walkup move or hold our money?",
    a: DUES_PAYMENTS_ENABLED
      ? "No. Owner payments go straight to the association's bank account, and Walkup never holds funds. Walkup reads your bank through Plaid with read-only access, and you pay bills from your own bank."
      : "No. Walkup reads your bank through Plaid with read-only access. Owners pay the association the way they do today, and Walkup records and matches the payments.",
    links: [{ label: "How Walkup protects your data", href: "/security" }, { label: "Security and trust", href: "/features#cat-security" }],
  },
  {
    group: "About Walkup",
    q: "Does Walkup file our taxes?",
    a: "No. Walkup fills the official IRS forms from your books, with every number traced to its transactions. Your board, ideally with an accountant, reviews and files.",
    links: [{ label: "Tax prep support", href: "/features#cat-tax" }],
  },
  {
    group: "About Walkup",
    q: "Has a CPA reviewed Walkup's tax calculations?",
    a: "Not yet. Walkup's tax figures, including the 60% and 90% checks, are provisional and have not been reviewed by a CPA. Every figure shows the numbers behind it so your accountant can check it before anything is filed.",
    links: [{ label: "Tax prep support", href: "/features#cat-tax" }],
  },
  {
    group: "About Walkup",
    q: "Does Walkup send emails and reports for us?",
    a: "Walkup prepares them and your board approves them. Dues reminders, late fee notices and owner statements follow rules you switch on, and each batch goes out only after a board admin approves it. The financial report for owners, quote requests to insurance agents and contractors, and notes to your accountant are drafted for you and open in your own email app to send.",
    links: [{ label: "Dues reminders and statements", href: "/features#cat-dues" }, { label: "How Walkup protects your data", href: "/security" }],
  },
  {
    group: "About Walkup",
    q: "Do owners need an account?",
    a: "Only if you want them to have one. Owners can sign in to see what they owe and report a repair. They never see the association's books.",
    links: [{ label: "The owner portal", href: "/features#cat-owners" }],
  },
  {
    group: "About Walkup",
    q: "Can our accountant use Walkup?",
    a: "Yes. Walkup drafts an email with the year-end figures and files attached, and you can give your accountant time-limited, read-only access.",
    links: [{ label: "Accountant handoff", href: "/features#cat-tax" }],
  },
  {
    group: "About Walkup",
    q: "We have more than 20 units. Can we use Walkup?",
    a: "Yes. Walkup is designed around small, self-managed buildings, but any size can use it. The Association plan covers up to 20 units for $59 a month, then it's $2.50 a month for each unit above 20. A building with 25 units pays $71.50 a month.",
    links: [{ label: "See Pricing", href: "/#pricing" }],
  },
  {
    group: "Data and security",
    q: "Is Walkup secure?",
    a: "Every account uses two-step sign-in. Each association's data is walled off at the database level, and every change is logged.",
    links: [{ label: "Read the security page", href: "/security" }, { label: "Privacy Policy", href: "/privacy" }],
  },
  {
    group: "Data and security",
    q: "What happens to our data if we leave?",
    a: "It's yours. Download your financial statements, budget, tax forms and documents any time, and email us for a copy of the rest. There's no contract.",
    links: [{ label: "Your records stay yours", href: "/features#cat-security" }, { label: "Privacy Policy", href: "/privacy" }],
  },
];

// ---- Metadata --------------------------------------------------------------------
// The title carries the search keyword; the share title carries the hook,
// because link previews are read by people, not crawlers.

export const SITE_TITLE = "Walkup: Software for Self-Managed Condo Associations in Illinois";
export const SITE_DESCRIPTION =
  "Bookkeeping, dues, budgets and Form 1120-H prep for Illinois condo associations of 2 to 20 units. Free during early access.";
export const SHARE_TITLE = "Run your condo association in 15 minutes a month";
export const SHARE_DESCRIPTION =
  "Walkup is software for self-managed Illinois condo associations. Dues, books, budget and taxes in one place. Free during early access.";
export const SITE_TAGLINE = "Run your condo association in 15 minutes a month.";

/** US states and DC other than Illinois (Illinois is the home market). Used by the insurance market check. */
export const OTHER_STATES: { code: string; name: string }[] = [
  ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"], ["CO", "Colorado"],
  ["CT", "Connecticut"], ["DE", "Delaware"], ["DC", "District of Columbia"], ["FL", "Florida"], ["GA", "Georgia"],
  ["HI", "Hawaii"], ["ID", "Idaho"], ["IN", "Indiana"], ["IA", "Iowa"], ["KS", "Kansas"], ["KY", "Kentucky"],
  ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"],
  ["MN", "Minnesota"], ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"],
  ["NV", "Nevada"], ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"], ["NY", "New York"],
  ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"], ["OR", "Oregon"],
  ["PA", "Pennsylvania"], ["RI", "Rhode Island"], ["SC", "South Carolina"], ["SD", "South Dakota"],
  ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"],
  ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"],
].map(([code, name]) => ({ code, name }));
