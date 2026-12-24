# Field-Specific College Chances & Verifiable Backups

Static web application and unattended nightly data pipeline that evaluates an undergraduate applicant profile (in `r/collegeresults` format) across **all 330 federal undergraduate degree fields** and **1,232 U.S. four-year colleges and universities**.

## Core Capabilities

1. **All 330 Federal Undergraduate Fields, Undecided & Multi-Field Exploration + Editable Top-20 Weights**:
   - Ranks Top 20 programs and Top 21-90 Realistic Backups across Undecided / Exploratory campuses, 8 canonical merged disciplines, any of 322 4-digit federal CIP majors, or any user-selected bundle of N candidate fields.
   - Lets visitors customize the 4 Top-20 ranking pillar weights (Research & Peer Reputation, Student Caliber & Selectivity, Per-Student Resources, and 5-Year Graduate Pay) live inside the wizard and directly above the Field Landscape graph.
   - Includes a per-college **What It Takes** counterfactual simulator auditing every wizard input to identify which single or combined move unlocks admission.
2. **Primary Data Sources & Explicit Verification Tiers**:
   - **Tier 1 (Official Institutional & Federal)**: U.S. Department of Education College Scorecard Institution and Field-of-Study cohorts, university Common Data Sets (early vs regular rates, testing rules, residency caps), U.S. News 2027 verified rankings and peer reputation scores, and OpenAlex institutional and field citation metrics.
   - **Tier 2A / 2B (Proof-Backed Community Submissions)**: Profiles accompanied by decision screenshots or score report PDFs graded via SHA-256 deduplication, EXIF/PDF editing-tool checks, Error Level Analysis (ELA) pixel recompression uniformity, and Tesseract optical character recognition.
   - **Tier 3A / 3B / 3C (Confidence-Graded Crowdsourced Feeds)**: 3,892+ posts across Reddit (`r/collegeresults` and `r/IntlToUSA`), College Confidential, and DC Urban Moms Forum 47, each scored `0%-95%` for internal consistency and counterfactual completeness.
3. **Any High School Curriculum Worldwide (Zero Curriculum Lock-In)**:
   - Supports 14 grading systems natively with national-distribution concordances: U.S. 4.00 unweighted GPA, U.S. 100-point numeric transcripts, U.S. non-4.0 scales (4.33/5.0/6.0/12.0), British/Cambridge/Singapore GCE A-Levels and GCSEs, Indian CBSE/CISCE (ISC/ICSE)/State Boards (adjusting for internal Class 11 exam deflation), Canadian provincial percentages and Quebec CEGEP R-Score, International Baccalaureate (/45 and /42), French Baccalaureat (/20 Mention bands), German Abitur (1.0-4.0 inverted scale), Chinese High School and Gaokao (/750), Australian ATAR (0.00-99.95), 10-point national scales, Swiss Matura (1.0-6.0), and a Universal Custom Scale converter (normal or inverted).
4. **All-Majors Subject-Prerequisite & Portfolio/Audition Checks (All 330 Fields)**:
   - Maps every one of the 330 undergraduate fields to 18 domain-specific subject-prerequisite archetypes covering Mathematics depth (Algebra II through Advanced Calculus / Further Maths), Lab Sciences (Physics, Chemistry, Biology), 4-year English/Writing core, World Language years, and Creative Portfolio or Performing Arts Audition requirements, paired with institutional core gates (Caltech, Harvey Mudd, MIT, University of California A-G minimums, Engineering-housed Computer Science Physics rules, and Wharton/quantitative Business Calculus expectations).
5. **Explicit Backup Qualification, Statutory Class-Rank Rules & Trap Disqualification Audit**:
   - Enforces restricted direct-admit major caps (such as UW Seattle Out-of-State Computer Science ~2.5% and UIUC Grainger Computer Science ~7.2%), missing subject-prerequisite backup disqualifications, Texas statutory Top-5% resident campus auto-admission vs capped-major review, permanent Test-Blind rules (University of California campuses), and international need-aware financial aid rules so restricted reaches are never mislabeled as backups.
6. **Nightly Unattended Refresh**:
   - `.github/workflows/nightly-refresh.yml` runs every night at `02:15 UTC` to pull fresh forum outcome posts and upstream source health checks, grade every new record, and update the live site automatically.
