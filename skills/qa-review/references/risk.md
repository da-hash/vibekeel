# Risk, priority and confidence

Risk is a way to decide what to test first. It is not a probability forecast, so use labels with a reason,
not made-up numbers.

## Impact (what happens if it goes wrong)

- **Critical**: data loss or corruption, security breach, broad outage, core flow unusable.
- **High**: a main workflow fails, many users affected, material data-integrity problem, key feature regresses.
- **Medium**: a feature is impaired but has a workaround, or wrong behaviour in limited cases.
- **Low**: cosmetic or minor usability.

## Likelihood (how strong the evidence is)

- **High**: direct evidence of failure, a risky path with no visible safeguard, a repeat of a past bug.
- **Medium**: a plausible mechanism with partial evidence, or incomplete requirements.
- **Low**: theoretical, little evidence.

## Exposure (raise attention when the code shows any of these)

Shared components or libraries · authentication and permissions · migrations and schema changes · public
API or contract changes · background jobs and queues · caching · feature flags · routing and session
handling · many callers · cross-service flows · large diffs · areas with repeated bug fixes.

Judge exposure from the code, not from how a ticket is worded.

## Priority

- **P0 - release blocker**: critical impact with credible evidence. Say exactly what must be fixed or verified.
- **P1 - high**: high impact, or a likely regression in a core flow. Test before release.
- **P2 - normal**: real but bounded risk. Include in regression.
- **P3 - low**: test when practical.

## Confidence

- **High**: direct, consistent evidence from the code, tests or authoritative docs.
- **Medium**: partial evidence plus reasonable inference.
- **Low**: missing access, ambiguity, or an unvalidated hypothesis.

## Release recommendation

- **Ready**: the relevant scope was reviewed and no blocking risk is known.
- **Ready with risks**: no blocker, but named risks remain, each with a mitigation or owner.
- **Not ready**: a credible blocker exists or a required check fails.
- **Insufficient evidence**: scope, test results or deployment state could not be verified.
