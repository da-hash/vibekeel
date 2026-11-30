# Launch legal checklist (code-level)

Each item: **Trigger** (if the app doesn't do this, the item is N/A), **Risk**, **Compliant looks like**,
**Fix**. Penalty figures are approximate, change over time (many are inflation-adjusted every year) and
are given so the person understands the scale. Verify the current numbers before quoting them.

## The common traps

**L1 Age check on signup (children's privacy).**
Trigger: users can create an account or submit personal data, and children could plausibly use it (consumer
apps, games, education, social, general audience).
Risk: US **COPPA** (16 CFR 312) applies when a service is directed at children under 13 or knows it has
child users. Civil penalties are counted per violation (around $50,000+ each), and every affected child can
count. The UK Children's Code and GDPR Art. 8 (age 13-16 depending on country) set similar rules.
Compliant: signup asks for age or date of birth (neutrally, without hinting at the "right" answer); under-age
users are blocked or routed to verifiable parental consent; under-age data isn't kept. Terms state the
minimum age. B2B tools may only need terms that say "for business use by adults".
Scanner: `signup` signals present and no `Age or date-of-birth check`.

**L2 Third-party fonts (GDPR).**
Trigger: pages load fonts from `fonts.googleapis.com` / `fonts.gstatic.com` (or Adobe `use.typekit.net`), and
the site has EU/UK visitors.
Risk: the visitor's IP address goes to Google without consent. A Munich court (LG München I,
3 O 17493/20, 20 Jan 2022) awarded **€100 per visitor** in damages under GDPR Art. 82, and a wave of
demand letters followed.
Compliant: fonts are self-hosted (served from your own domain). `next/font/google` downloads at build time and
self-hosts, so it's fine.
Fix: `@fontsource/<font>` packages, `next/font`, or download the woff2 files and use `@font-face`. Remove
the `<link>` to Google Fonts and any `@import url(https://fonts.googleapis.com...)` in CSS.

**L3 Session replay and trackers before consent.**
Trigger: Hotjar, FullStory, LogRocket, Microsoft Clarity, Sentry Replay, PostHog recordings, Smartlook,
Mouseflow and similar tools, or ad pixels (Meta, TikTok, LinkedIn) and analytics.
Risk: replay tools that record what users type can count as wiretapping under US state law. California's
**CIPA** (Penal Code §631, §637.2) allows **$5,000 per violation**, and class actions over replay and chat
widgets are common. In the EU/UK, non-essential cookies and trackers need **consent first** (ePrivacy +
GDPR). Recording passwords or card numbers is a security failure on top of that.
Compliant: non-essential scripts load only after the user opts in (consent banner with a real "Reject" as
easy as "Accept"); replay masks all inputs (`maskAllInputs: true` or the tool's equivalent) and is off on
auth, payment and settings pages; the privacy policy names the tools.
Scanner: `replay` and `trackers` signals; check for `Input masking configured` and `Cookie consent`.

**L4 Marketing email (CAN-SPAM and friends).**
Trigger: the app sends launch announcements, newsletters, promos or other marketing email (transactional
email such as receipts and password resets is mostly exempt).
Risk: US **CAN-SPAM** requires a working unsubscribe link and the sender's valid **physical postal address**
in every commercial email; penalties are counted **per email** (around $50,000+ each). EU/UK (PECR/GDPR) and
Canada (CASL) require prior opt-in consent for most marketing email.
Compliant: a shared email layout with an unsubscribe link, a `List-Unsubscribe` header (Gmail and Yahoo also
require one-click unsubscribe for bulk senders), the postal address, an honest From name and subject;
unsubscribes honoured within 10 business days; a waitlist signup that says you'll email them.
Scanner: `email` provider signals present and no `Unsubscribe link or header`. If email goes through a platform
(Mailchimp, Loops, Customer.io), the footer lives there: mark Unknown and tell the person where to check.

**L5 Subscription checkout: renewal terms and cancellation.**
Trigger: anything that renews automatically (monthly or yearly plans, trials that convert).
Risk: **California's Automatic Renewal Law** (Bus. & Prof. Code §17600-17606) requires clear and conspicuous
renewal terms *next to* the purchase button, affirmative consent, an acknowledgment after purchase, and online
cancellation. Under §17603, products charged without meeting the rules count as an **unconditional gift**:
customers can claim back every renewal. Many other states and the EU have similar rules; the FTC (ROSCA) also
acts on hard-to-cancel subscriptions.
Compliant: next to the subscribe button, the price, billing period, that it renews until cancelled, and how to
cancel; a confirmation email with the same terms and cancel instructions; a self-serve cancel (e.g. Stripe
customer portal) as easy as signing up; a reminder before trials convert or before annual renewals.
Scanner: `Recurring billing` without `Renewal / cancellation disclosure text` near the checkout, or without
`Self-serve cancellation`. Hosted checkouts (Stripe Checkout, Paddle) can show terms: check their settings.

**L6 User uploads and DMCA safe harbor.**
Trigger: users can upload or post content others can see (profile pictures, posts, files, comments with images).
Risk: in the US, the **DMCA safe harbor** (17 U.S.C. §512) protects you from copyright claims over user
content only if you register a **designated agent** with the US Copyright Office (about $6, renewed every 3
years), publish the agent's contact details, and run notice-and-takedown with a repeat-infringer policy.
Without it, statutory damages can reach **$150,000 per work** for willful infringement.
Compliant: a registered agent; a `/dmca` or copyright page (or a section in the terms) with the agent's
contact and the takedown process; a way to remove content and handle repeat infringers.
Scanner: `User file uploads` without `DMCA / copyright notice`. Registration itself happens outside the code:
list it as an action for the person.

## Also commonly required at launch

**L7 Privacy policy.** Trigger: any personal data (emails, accounts, analytics, cookies). Required by GDPR,
CCPA/CPRA, CalOPPA (California, any site collecting personal data from Californians), and the app stores.
Compliant: linked in the footer and at signup; matches what the code actually collects and the third parties
it actually uses (check the scanner's tracker, email, payment and replay signals against the policy text).

**L8 Terms of service.** Trigger: accounts, payments or user content. Compliant: linked at signup/checkout;
covers acceptable use, minimum age (L1), subscriptions (L5) and user content (L6).

**L9 Cookie consent banner.** Trigger: EU/UK visitors and any non-essential cookies or trackers (L3).
Compliant: nothing non-essential runs before consent; "Reject all" as easy as "Accept all"; choice remembered
and changeable. A banner that only says "we use cookies" while scripts already run is a Fail.

**L10 Account deletion and data access.** Trigger: user accounts. GDPR/UK GDPR and CCPA give rights to access
and delete data; Apple and Google require in-app account deletion for apps that let users create accounts.
Compliant: a self-serve "Delete account" (or a clear request path) that actually deletes or anonymises the
data, including in third-party tools; a way to request a copy of the data.

**L11 "Do Not Sell or Share" (California).** Trigger: the business meets CCPA thresholds and shares personal
data for cross-context advertising (ad pixels count as "sharing"). Compliant: a "Do Not Sell or Share My
Personal Information" or "Your Privacy Choices" link, and honouring Global Privacy Control signals.
Often N/A for small apps; say why.

**L12 Accessibility.** Trigger: a consumer-facing site, especially e-commerce. ADA website lawsuits are common
in the US, and the European Accessibility Act applies to many consumer digital services in the EU from
June 2025. Compliant: images have alt text, forms have labels, keyboard navigation works, contrast is
sufficient (WCAG 2.1 AA as the target). Check with the scanner's `Images without alt text` signal, and an
automated pass with axe (`npx -y @axe-core/cli <url>`), noting that automated tools catch only part of the problems.
