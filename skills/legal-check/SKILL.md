---
name: legal-check
description: Pre-launch legal and privacy risk check of a web app's code - age checks on signup (COPPA), third-party fonts and trackers before consent (GDPR), session replay recording inputs (wiretap laws), marketing email without unsubscribe or postal address (CAN-SPAM), subscription checkout renewal terms and cancellation (auto-renewal laws), user uploads without a DMCA agent, privacy policy, account deletion, accessibility. Finds the code that triggers each risk and gives a scorecard with concrete fixes. Use when asked about legal risk, compliance, GDPR, privacy, cookies, "can my app get sued", or launch readiness.
argument-hint: "[optional: folder to check; add 'fix' to fix code issues afterwards; add the countries/states you serve]"
---

# Legal check

Most legal trouble for a new app comes from ordinary features shipped with a default setting: a font
loaded from Google, a replay tool recording keystrokes, a launch email with no unsubscribe link. Those are
visible in the code, so check them like bugs.

Scope: `$ARGUMENTS`, or the project root.

## Ground rules

- **This is a risk check, not legal advice.** Say so once at the top of the report. Laws, penalty amounts and
  thresholds change and depend on where users are; give the law's name so the person can verify, and
  recommend a lawyer for anything marked High.
- **Evidence or Unknown.** Every verdict cites `path:line`, a scanner signal, or a page you read. Many of these
  features live outside the repo (email platform, hosted checkout, CMS); then the status is **Unknown -
  check in <tool>**, never Pass.
- **Who the users are matters.** Ask once, if it isn't clear from the code or README: which countries/states,
  whether children could use it, B2B or consumers. EU/UK visitors bring GDPR; California brings CCPA,
  CIPA and the auto-renewal law; anything kids might use brings COPPA.
- Don't change code during the check.

## Steps

1. **Map the product** (briefly): what users can do (sign up, pay, upload, get email), where the frontend
   templates and layout live, which third-party scripts load, which providers handle email and payments.

2. **Run the scanner** for hard evidence:
   ```bash
   node "<this skill's folder>/scripts/scan-compliance.js" .        # add --json for machine-readable output
   ```
   It lists file:line signals per category. Treat them as leads: read each hit in context. "None found"
   for a feature the app clearly has means it is configured elsewhere, so mark it Unknown, not Pass.

3. **Check each item** in [references/checklist.md](references/checklist.md): the trigger (does the app
   do this?), the risk, what compliant looks like, and the fix. Skip items whose trigger doesn't apply and
   mark them N/A with the reason.

4. **Look at the real flows where you can**: the signup form, the checkout page next to the pay button,
   the footer, an email template. `/vibekeel:ui-check` screenshots help for checkout and consent banners.

## Report

```
# Legal check: <app>  ·  <date>
Not legal advice: a code-level risk check. Verify with a lawyer before relying on it.
Users: <countries / ages / B2B-B2C, or "assumed: ...">  ·  Scope: <...>

## Fix before launch
1. <item>: what the code does (path:line), the law and why it matters in one sentence, the fix.

## Scorecard
| #  | Area                     | Status  | Evidence            | Risk   | Fix |
| L1 | Age check on signup      | Fail    | app/signup.tsx:40   | High   | ... |
...

## Outside the code (the person must check)
<email platform footer settings, Stripe checkout text, DMCA agent registration, policy pages hosted elsewhere>
```

Status: **Pass** · **Partial** · **Fail** · **Unknown** (say where to check) · **N/A** (say why).
Risk: **High** (per-user or per-message penalties, or children's data), **Medium**, **Low**.

## Fixing (only if asked)

On a new branch, one commit per item, high risk first. Prefer fixes that remove the risk over ones that
paper over it:

- Self-host fonts (`@fontsource/*`, `next/font`, or download the files) instead of adding a consent prompt for them.
- Load analytics, ads and replay **only after consent**; turn on input masking for any replay tool (`maskAllInputs`) and exclude auth and payment pages.
- Add the unsubscribe link, `List-Unsubscribe` header and postal address to the **shared** email layout, not one template.
- Put renewal terms (price, period, that it renews until cancelled, how to cancel) right next to the subscribe button, and link a self-serve cancel.
- Add an age question or gate before collecting data on signup, and a path for under-age users.

Never write or edit legal documents (privacy policy, terms) as if final: draft them only if asked, clearly
marked **DRAFT - have a lawyer review**. Registering a DMCA agent, picking a postal address, and choosing
which countries to serve are the person's decisions; list them as actions for them.
