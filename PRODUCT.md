# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

High school students, parents, and independent counselors worldwide comparing undergraduate United States university admission chances and identifying verifiable backup programs within a specific academic discipline. Users work across 14 national and international secondary school curricula and often test scenario changes across grades, standardized testing, application rounds, and subject coursework.

## Product Purpose

Evaluates a full applicant profile across all 330 federal undergraduate degree fields and 1,232 four-year United States colleges to separate genuine Top-20 field opportunities from statistically reliable, major-adjusted backups. Success means an applicant sees immediately which programs fit their exact curriculum and subject preparation without mistaking capped direct-admit majors or test-blind campuses for safe backups.

## Positioning

Combines primary federal Integrated Postsecondary Education Data System and College Scorecard graduation and earnings filings, Common Data Set policies, OpenAlex field research bibliometrics, 18 discipline-specific subject-prerequisite gates, and 3,901 forensically confidence-graded student and parent outcome records refreshed nightly.

## Operating Context

Used during active school-list construction alongside Common Application drafts, school counselor scattergrams, standardized score reports, and Reddit `r/collegeresults` or `r/IntlToUSA` outcome posts. Sessions involve rapid "what-if" parameter toggling on desktop laptops (`1280px+`) and quick lookup checks on mobile phones (`390px`).

## Capabilities and Constraints

- Static client-side HTML, CSS, and JavaScript hosted on GitHub Pages with nightly unattended GitHub Actions data refresh and automated proof-submission forensic grading.
- Covers 330 undergraduate fields (8 split-adjusted canonical discipline groups plus 322 individual 4-digit Classification of Instructional Programs codes).
- Supports 14 secondary grading systems natively plus a universal normal-or-inverted custom scale converter.
- Enforces 18 subject-prerequisite, portfolio, and audition gates plus institutional STEM and University of California minimum subject rules.
- Every estimate displays an explicit 80% uncertainty interval and documented judgment sensitivity rather than single false-precision point numbers.

## Evidence on Hand

- `data/catalog.json`: Verified federal, Common Data Set, U.S. News 2027, OpenAlex, curriculum, and subject-prerequisite catalog.
- `data/crowdsourced.json`: 3,901 confidence-graded peer records and empirical holistic trait calibration weights.
- `data/meta.json` and `data/verified_submissions.json`: Nightly refresh provenance and proof-verified community outcomes.

## Product Principles

1. **Guided intake, minimal rail.** Walk new visitors through five focused questions (`Residency, Round & Aid`, `Undergraduate Field`, `Academics & Testing`, `Subject Prerequisites`, `Distinctive Activity & Hooks`), then collapse inputs into a calm five-row summary rail beside the visual field landscape.
2. **Major-level honesty.** Never allow high campus-wide acceptance rates to disguise restricted direct-admit caps or missing subject prerequisites.
3. **Visible uncertainty.** Pair every point estimate with its 80% interval, primary data anchor, and nearest graded peer evidence.
4. **Curriculum neutrality.** Treat every global secondary school transcript in its own native scale without defaulting to any single diploma.

## Accessibility & Inclusion

WCAG AA contrast (`4.5:1` minimum on body copy and inputs), full keyboard navigation and Escape-dismissible drawers/popovers, `@media (prefers-reduced-motion: reduce)` compliance, and non-color semantic labels on every readiness and probability tier.
