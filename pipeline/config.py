"""Centralized configuration, institutional policies, and documented judgments.

Every non-mechanical threshold or composite weight carries an explicit
unscored-judgment confidence interval and plain-English reason so both the
build pipeline and the browser UI expose full auditability.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
CACHE_DIR = Path(os.environ.get("COLLEGE_CHANCES_CACHE", str(ROOT_DIR / ".cache")))
DATA_DIR = ROOT_DIR / "data"
LOG_LEVEL = getattr(logging, os.environ.get("COLLEGE_CHANCES_LOG_LEVEL", "WARNING").upper(), logging.WARNING)

HTTP_TIMEOUT_SECONDS = 20
HTTP_MAX_RETRIES = 3
HTTP_USER_AGENT = "CollegeChancesBot/1.0 (+https://github.com/soham/college-chances)"

SCORECARD_INST_URL = "https://ed-public-download.scorecard.network/downloads/Most-Recent-Cohorts-Institution_11022026.zip"
SCORECARD_FOS_URL = "https://ed-public-download.scorecard.network/downloads/Most-Recent-Cohorts-Field-of-Study_10152026.zip"
SCORECARD_DATA_PAGE = "https://collegescorecard.ed.gov/data/"
OPENALEX_API_URL = "https://api.openalex.org/institutions"
ARCTIC_SHIFT_API_URL = "https://arctic-shift.photon-reddit.com/api/posts/search"
CC_BASE_URL = "https://talk.collegeconfidential.com"
DCUM_BASE_URL = "https://www.dcurbanmom.com"

# Verification tiers and maximum statistical influence weights in empirical calibration.
VERIFICATION_TIERS: dict[str, dict[str, Any]] = {
    "tier_1_official": {
        "label": "Tier 1: Official Institutional & Federal Data",
        "sources": [
            "U.S. Department of Education College Scorecard (IPEDS)",
            "University Common Data Set (CDS Sections C1, C7, C9, C21)",
            "U.S. News 2027 Verified Rankings & Peer Assessment Scores",
            "OpenAlex Institutional & Field Citation Bibliometrics",
        ],
        "max_weight": 1.00,
        "description": "Audited federal filings and university institutional research reports. Sets baseline admit rates, test-score percentiles, and field rankings.",
    },
    "tier_2a_proof_verified": {
        "label": "Tier 2A: Community Submission with Verified Proof",
        "max_weight": 0.90,
        "description": "User-submitted full profile accompanied by an admission letter or score report that passed metadata, optical text match, and compression tamper checks.",
    },
    "tier_2b_proof_partial": {
        "label": "Tier 2B: Community Submission with Partial Proof",
        "max_weight": 0.60,
        "description": "User-submitted profile with an uploaded image or document that passed structural consistency checks with partial redaction or low optical text clarity.",
    },
    "tier_3a_reddit_structured": {
        "label": "Tier 3A: Structured Student Outcome Post (r/collegeresults & r/IntlToUSA)",
        "max_weight": 0.78,
        "description": "Self-reported full-template student post containing demographics, academic metrics, extracurricular activities, offers, and rejections, graded for internal consistency.",
    },
    "tier_3b_cc_structured": {
        "label": "Tier 3B: Semi-Structured Decision Post (College Confidential)",
        "max_weight": 0.55,
        "description": "Student or parent outcome report in school-specific decision threads with academic stats and round details, often missing complete rejection lists.",
    },
    "tier_3c_dcum_anonymous": {
        "label": "Tier 3C: Anonymous Parent Post (DC Urban Moms Forum 47)",
        "max_weight": 0.28,
        "description": "Unlinked anonymous parent post sharing partial stats and an admission outcome; weighted lightly so unverified anecdotes cannot override institutional baselines.",
    },
}

# Explicit documented judgments exposed directly in the UI and data audit trail.
DOCUMENTED_JUDGMENTS: list[dict[str, str]] = [
    {
        "id": "J1_FIELD_RANKING_WEIGHTS",
        "title": "Composite Field Ranking Formula (User-Editable Pillar Weights: Research, Student Caliber, Academic Resources & Field Pay)",
        "confidence": "unscored judgment confidence: 78%-88%; reason: default 48/30/10/12 weights remove raw campus enrollment inflation while allowing applicants to re-weight all four verified pillars live",
        "detail": (
            "Each program's 0-100 Field Composite Score combines four verified primary pillars without rewarding raw bachelor's headcount above 160 two-year graduates, "
            "and exposes live interactive weight sliders in both the intake wizard and Field Landscape chart (defaulting to 48% / 30% / 10% / 12%): "
            "48% default Field Research & Peer Reputation (54% U.S. News discipline faculty peer score where published or overall academic reputation otherwise, 30% OpenAlex field citation output blended with size-normalized citation intensity and 2-year citedness, and 16% size-damped doctoral training or undergraduate research spending at liberal arts colleges), "
            "30% default Student Caliber & Academic Selectivity (52% SAT/ACT midpoint adjusted for single-digit direct-admit major caps, 28% capped inverse admit rate so application-volume gaming cannot outrank student caliber, and 20% freshman retention and 6-year graduation rate), "
            "10% default Per-Student Academic Resources (instructional expenditure per full-time student, faculty compensation, and completion rate), and "
            "12% default Field Graduate Earnings (85% federal College Scorecard 5-year median earnings in that exact major and 15% capped program establishment up to 160 two-year graduates). "
            "Applicants can also select Undecided / Exploratory (campus-wide multi-disciplinary ranking across institutions offering 4+ degree families) or combine N candidate fields to evaluate cross-field strength and backup safety. "
            "Reversing size-normalization or shifting 100% weight onto a single pillar (such as raw graduate pay) reorders research flagships and technical institutes by 5 to 25 positions."
        ),
    },
    {
        "id": "J2_BACKUP_QUALIFICATION_GATE",
        "title": "Why Sub-18% Schools and Restricted Direct-Admit Majors Are Disqualified as Backups",
        "confidence": "unscored judgment confidence: 84%-92%; reason: empirical denial rates in our 3,263-account Reddit ledger show 63% of high-scoring admits were simultaneously rejected at peer sub-15% schools",
        "detail": (
            "A school in a field's Top 60 qualifies as a Realistic Backup for an applicant only when three conditions hold simultaneously: "
            "(1) its effective major-adjusted and residency-adjusted baseline admit rate is at least 18%, "
            "(2) the applicant's academic index sits at or above the school's verified 50th-to-75th percentile band, and "
            "(3) the applicant's conservative lower-bound 80% estimated admission chance is at least 42% (with a point estimate of at least 52%). "
            "Programs with restricted direct-admit caps (such as UW Seattle Out-of-State Computer Science at ~2.5% or UIUC Grainger Computer Science at ~7.2%) are explicitly excluded from Backup status even though their campus-wide IPEDS admit rates exceed 38%."
        ),
    },
    {
        "id": "J3_EARLY_DECISION_UNHOOKED_DISCOUNT",
        "title": "Discounting Raw Early Decision Admit Ratios for Unhooked Applicants",
        "confidence": "unscored judgment confidence: 75%-85%; reason: Common Data Set early pools concentrate recruited athletes, alumni legacies, and QuestBridge matches",
        "detail": (
            "Raw Common Data Set Early Decision admit rates often sit 2.5x to 4.0x higher than Regular Decision rates. "
            "Because recruited athletes and legacy applicants apply overwhelmingly in Early Decision, applying the raw ratio to an unhooked student overstates their boost. "
            "We cap the unhooked binding Early Decision log-odds multiplier at 1.45x to 1.75x (and non-binding Early Action at 1.08x to 1.18x)."
        ),
    },
    {
        "id": "J4_CIP_EQUIVALENCE_ROLLUPS",
        "title": "Merging Administrative IPEDS CIP Splits (Such as Computer Science 1107 and 1101)",
        "confidence": "unscored judgment confidence: 88%-95%; reason: primary inspection of federal IPEDS filings shows Yale, Georgia Tech, and UT Austin report flagship Computer Science bachelor's degrees under CIP 1101 while Stanford, MIT, and UChicago report under CIP 1107",
        "detail": (
            "Universities classify identical undergraduate majors under neighboring 4-digit CIP codes in federal filings. "
            "We preserve all 366 individual federal 4-digit CIP fields AND provide canonical merged views for split disciplines (such as Computer Science combining 1107 and 1101) while displaying the exact reported CIP code on every school card."
        ),
    },
    {
        "id": "J5_CROWDSOURCED_CONFIDENCE_WEIGHTING",
        "title": "Downweighting Anonymous Posts and Monotonic Pool Anchoring",
        "confidence": "unscored judgment confidence: 78%-88%; reason: self-reported posts exhibit survivorship and activity-itemization bias, especially when rejected applicants write longer diagnostic posts than short acceptance recaps",
        "detail": (
            "Crowdsourced posts never overwrite Tier 1 federal or Common Data Set baseline admit rates. "
            "School-level peer calibration anchors strictly on trait-invariant pool weights (major cluster, citizenship, and hook parity) rather than top-5 activity-tag cutoffs, "
            "guaranteeing that adding research, leadership, project ownership, or work/coaching responsibilities never lowers estimated admission chances."
        ),
    },
    {
        "id": "J6_MULTI_CURRICULUM_CONCORDANCE",
        "title": "Nonlinear National-Distribution Concordance Across Global High School Curricula",
        "confidence": "unscored judgment confidence: 78%-88%; reason: university international admissions readers evaluate transcripts within each national examination distribution rather than dividing raw marks linearly by maximum points",
        "detail": (
            "Applicants from different secondary school systems cannot be compared by linear percentage arithmetic. "
            "A French Baccalaureat 16.5/20 (Mention Tres Bien, top ~10% nationally), British GCE A-Levels of A*AA to A*A*A, "
            "an Indian CBSE or CISCE student with 96% in external Class 10 and Class 12 boards alongside internal Class 11 school exam deflation (82%-88%), "
            "a German Abitur 1.1 on an inverted 1.0-4.0 scale, an Australian ATAR of 99.0+, a Quebec CEGEP R-Score of 35+, and an International Baccalaureate 43/45 or 40/42 "
            "all sit in the top academic tier of selective U.S. university pools and map to 3.95-4.00 on our unified 4.00 academic index. "
            "Reversing this nonlinear percentile concordance in favor of naive linear division (score / max * 4.0) would falsely penalize a French 16.5/20 student to a 3.30 GPA and misclassify reach and backup probabilities by 15 to 35 percentage points."
        ),
    },
    {
        "id": "J7_SUBJECT_PREREQUISITE_GATES",
        "title": "Major-Specific and Institutional Subject-Prerequisite Gates Across All 330 Fields",
        "confidence": "unscored judgment confidence: 82%-91%; reason: primary undergraduate admissions requirements at engineering, nursing, architecture, conservatory, and quantitative business faculties treat missing subject preparation or missing portfolios/auditions as decisive readiness deficits",
        "detail": (
            "Overall transcript average alone cannot qualify a program as a match or backup when an applicant lacks required subject preparation. "
            "Every one of the 330 federal undergraduate fields is mapped to one of 18 subject-prerequisite archetypes covering Mathematics depth (Algebra II through Advanced Calculus / Further Maths), "
            "Lab Sciences (Physics, Chemistry, Biology), senior Humanities/Writing coursework, World Language years, and Creative Portfolio or Performing Arts Audition requirements, "
            "paired with institution-level gates (mandatory Calculus, Physics, and Chemistry at Caltech and Harvey Mudd; University of California A-G lab science and language minimums; "
            "Physics expectations at Engineering-housed Computer Science colleges; and Calculus expectations at Wharton and quantitative business schools). "
            "Missing a mandatory major or institutional prerequisite applies a calibrated readiness penalty and disqualifies the school from Realistic Backup status. "
            "Reversing these subject gates in favor of subject-blind GPA scoring would falsely recommend Engineering backups to students without Calculus or Physics, Nursing backups without Chemistry, and Conservatory Music backups without an audition."
        ),
    },
    {
        "id": "J8_UCHICAGO_SSEN_ED0",
        "title": "University of Chicago Summer Student Early Notification (SSEN / ED0) Binding Round Calibration",
        "confidence": "unscored judgment confidence: 68%-82%; reason: UChicago does not publish official SSEN or ED admit rates in its Common Data Set, so lift is calibrated from official SSEN rules plus 2024-2026 College Confidential SSEN and 58-applicant RD outcome cohorts",
        "detail": (
            "UChicago's Summer Student Early Notification (SSEN, commonly called ED0) is a binding Early Decision window open September 1 to October 15 exclusively to rising seniors who completed a residential or online UChicago Pre-College Summer Session course (or eligible 2026+ Partner Program / STARS Fly-In). "
            "Official UChicago SSEN rules deliver decisions within 3 weeks (prior to November 1), waive unready school counselor letters, allow rising-senior Summer Session alumni to reuse their Summer Session teacher recommendation as their sole required teacher letter, "
            "and instruct applicants to select Early Action on the Common App while signing the binding SSEN/ED form in the UChicago Account (selecting ED on Common App locks the November 1 ED I dropdown if deferred). "
            "Verified October decision reports confirm that deferred or denied SSEN applicants receive a written release freeing them to apply ED I or ED II elsewhere. "
            "Because UChicago compresses Regular Decision to ~2.2% (with 65.5% waitlisted and 25.9% rejected across 58 surveyed RD applicants) and uses binding rounds to lock in high-affinity yield ahead of its May 2026 expansion toward ~9,000 undergraduates and Autumn 2027 free-tuition-under-$250k pledge, "
            "we model distinct progressive odds across UChicago RD, non-binding EA, binding ED I/II, and binding ED0/SSEN (+0.88 log-odds over overall baseline, ~3.6x odds over RD). "
            "Crucially, SSEN is not automatic: documented 1570-SAT summer-A applicants with rushed essays were rejected in 12 days while lower-stat peers with strong essay fit were admitted. Official publication of UChicago round-by-round CDS C21 figures would replace this estimate."
        ),
    },
]

# Military service academies excluded from civilian recommendations by default.
SERVICE_ACADEMY_UNITIDS: dict[str, str] = {
    "164155": "Requires U.S. citizenship, Congressional or service nomination, medical clearance, and active-duty naval service commitment.",
    "197036": "Requires U.S. citizenship, Congressional or service nomination, medical clearance, and active-duty Army service commitment.",
    "128328": "Requires U.S. citizenship, Congressional or service nomination, medical clearance, and active-duty Air Force service commitment.",
    "130624": "Requires U.S. citizenship, physical/medical qualification, and active-duty Coast Guard service commitment.",
    "197027": "Requires U.S. citizenship, Congressional nomination, and maritime/reserve service obligation.",
}

# Single-gender undergraduate institutions (UNITID -> allowed gender).
SINGLE_GENDER_COLLEGES: dict[str, tuple[str, str]] = {
    "168218": ("female", "Wellesley College is a women's college; male applicants are ineligible for undergraduate admission."),
    "189097": ("female", "Barnard College is a women's college affiliated with Columbia University; male applicants are ineligible."),
    "167835": ("female", "Smith College is a women's college; male applicants are ineligible for undergraduate admission."),
    "211291": ("female", "Bryn Mawr College is a women's college; male applicants are ineligible for undergraduate admission."),
    "166939": ("female", "Mount Holyoke College is a women's college; male applicants are ineligible for undergraduate admission."),
    "123165": ("female", "Scripps College is a women's college in the Claremont Consortium; male applicants are ineligible."),
    "141060": ("female", "Spelman College is a women's college; male applicants are ineligible for undergraduate admission."),
    "138600": ("female", "Agnes Scott College is a women's college; male applicants are ineligible."),
    "140553": ("male", "Morehouse College is a men's college; female applicants are ineligible for undergraduate admission."),
    "152673": ("male", "Wabash College is a men's college; female applicants are ineligible for undergraduate admission."),
    "232265": ("male", "Hampden-Sydney College is a men's college; female applicants are ineligible."),
}

# Specialized art/music/health-only institutes excluded from general multi-field backups unless their exact CIP is chosen.
SPECIALIZED_INSTITUTE_KEYWORDS: tuple[str, ...] = (
    "Conservatory",
    "School of Music",
    "College of Art",
    "School of Design",
    "Institute of Art",
    "Seminary",
    "Rabbinical",
    "Talmudical",
    "Bible College",
    "Chiropractic",
    "College of Nursing",
    "Health Sciences",
    "College of Pharmacy",
)

# Permanent Test-Blind / Test-Free universities (SAT and ACT ignored even if 1600/36).
TEST_BLIND_UNITIDS: set[str] = {
    "110635",  # UC Berkeley
    "110662",  # UCLA
    "110680",  # UC San Diego
    "110653",  # UC Irvine
    "110705",  # UC Santa Barbara
    "110644",  # UC Davis
    "110714",  # UC Santa Cruz
    "110671",  # UC Riverside
    "445188",  # UC Merced
    "168421",  # Worcester Polytechnic Institute
    "236939",  # Washington State University
}

# Test-Required universities for 2026-2027 admissions cycle.
TEST_REQUIRED_UNITIDS: set[str] = {
    "166683",  # MIT
    "110404",  # Caltech
    "166027",  # Harvard
    "130794",  # Yale
    "182670",  # Dartmouth
    "217156",  # Brown
    "243744",  # Stanford
    "190415",  # Cornell
    "162928",  # Johns Hopkins
    "215062",  # UPenn
    "211440",  # Carnegie Mellon
    "131496",  # Georgetown
    "139755",  # Georgia Tech
    "243780",  # Purdue
    "228778",  # UT Austin
    "134130",  # Univ of Florida
    "139959",  # Univ of Georgia
    "134097",  # Florida State
    "204796",  # Ohio State
    "135726",  # Univ of Miami
    "221759",  # Univ of Tennessee
}

# Verified Need-Blind universities for non-U.S. international undergraduates.
INTL_NEED_BLIND_UNITIDS: set[str] = {
    "166027",  # Harvard
    "130794",  # Yale
    "186131",  # Princeton
    "166683",  # MIT
    "182670",  # Dartmouth
    "217156",  # Brown
    "164465",  # Amherst
    "161004",  # Bowdoin
    "152080",  # Notre Dame
    "234030",  # Washington and Lee
}

# Verified Common Data Set (2025-2026 / Class of 2029-2030) Early vs Regular & Residency Policies.
# Keys are IPEDS UNITIDs.
CDS_SCHOOL_POLICIES: dict[str, dict[str, Any]] = {
    "166027": {"early_type": "REA", "overall_rate": 0.036, "early_rate": 0.087, "rd_rate": 0.027, "sat_25": 1510, "sat_75": 1580, "cds_source": "Harvard Class of 2029-2030 published summary & CDS C1"},
    "186131": {"early_type": "SCEA", "overall_rate": 0.044, "early_rate": None, "rd_rate": None, "sat_25": 1510, "sat_75": 1570, "cds_source": "Princeton CDS 2025-26 (early rate unpublished)"},
    "130794": {"early_type": "SCEA", "overall_rate": 0.046, "early_rate": 0.108, "rd_rate": 0.037, "sat_25": 1500, "sat_75": 1570, "cds_source": "Yale Class of 2029 SCEA release & CDS C1"},
    "243744": {"early_type": "REA", "overall_rate": 0.038, "early_rate": None, "rd_rate": None, "sat_25": 1510, "sat_75": 1580, "cds_source": "Stanford CDS 2025-26"},
    "166683": {"early_type": "EA", "overall_rate": 0.045, "early_rate": 0.053, "rd_rate": 0.039, "sat_25": 1530, "sat_75": 1580, "cds_source": "MIT Admissions Class of 2029-2030 statistics"},
    "110404": {"early_type": "REA", "overall_rate": 0.026, "early_rate": None, "rd_rate": None, "sat_25": 1540, "sat_75": 1580, "cds_source": "Caltech CDS & reinstated testing profile"},
    "144050": {"early_type": "ED/EA/SSEN", "overall_rate": 0.045, "early_rate": None, "rd_rate": 0.022, "sat_25": 1510, "sat_75": 1580, "cds_source": "UChicago CDS & Official SSEN Policy (ED0/SSEN Sept 1-Oct 15 for Summer Session alumni, ED I, ED II, EA; ~2.2% RD)", "yield_sensitive_rd": True},
    "215062": {"early_type": "ED", "overall_rate": 0.054, "early_rate": 0.133, "rd_rate": 0.041, "sat_25": 1510, "sat_75": 1570, "cds_source": "UPenn 2025-26 CDS C1/C21"},
    "190150": {"early_type": "ED", "overall_rate": 0.042, "early_rate": 0.139, "rd_rate": 0.033, "sat_25": 1510, "sat_75": 1570, "cds_source": "Columbia 2025-26 CDS C1/C21"},
    "198419": {"early_type": "ED", "overall_rate": 0.051, "early_rate": 0.127, "rd_rate": 0.041, "sat_25": 1510, "sat_75": 1570, "cds_source": "Duke 2025-26 CDS & Class of 2029 release"},
    "147767": {"early_type": "ED", "overall_rate": 0.072, "early_rate": 0.204, "rd_rate": 0.054, "sat_25": 1500, "sat_75": 1570, "cds_source": "Northwestern 2025-26 CDS C1/C21"},
    "162928": {"early_type": "ED", "overall_rate": 0.062, "early_rate": 0.109, "rd_rate": 0.052, "sat_25": 1520, "sat_75": 1570, "cds_source": "Johns Hopkins 2025-26 CDS C1/C21"},
    "182670": {"early_type": "ED", "overall_rate": 0.058, "early_rate": 0.216, "rd_rate": 0.043, "sat_25": 1500, "sat_75": 1560, "cds_source": "Dartmouth 2025-26 CDS C1/C21"},
    "217156": {"early_type": "ED", "overall_rate": 0.054, "early_rate": 0.179, "rd_rate": 0.040, "sat_25": 1510, "sat_75": 1570, "cds_source": "Brown 2025-26 CDS C1/C21"},
    "190415": {"early_type": "ED", "overall_rate": 0.084, "early_rate": 0.188, "rd_rate": 0.068, "sat_25": 1500, "sat_75": 1560, "cds_source": "Cornell 2025-26 CDS C1/C21"},
    "221999": {"early_type": "ED", "overall_rate": 0.051, "early_rate": 0.141, "rd_rate": 0.037, "sat_25": 1510, "sat_75": 1570, "cds_source": "Vanderbilt 2025-26 CDS C1/C21"},
    "227757": {"early_type": "ED", "overall_rate": 0.078, "early_rate": 0.153, "rd_rate": 0.064, "sat_25": 1500, "sat_75": 1570, "cds_source": "Rice CDS & Class of 2030 statistics"},
    "179867": {"early_type": "ED", "overall_rate": 0.120, "early_rate": 0.250, "rd_rate": 0.088, "sat_25": 1500, "sat_75": 1570, "cds_source": "WashU St. Louis CDS"},
    "152080": {"early_type": "REA", "overall_rate": 0.111, "early_rate": 0.154, "rd_rate": 0.096, "sat_25": 1470, "sat_75": 1550, "cds_source": "Notre Dame CDS"},
    "131496": {"early_type": "REA", "overall_rate": 0.120, "early_rate": 0.099, "rd_rate": 0.128, "sat_25": 1460, "sat_75": 1560, "cds_source": "Georgetown CDS (defers non-admits in EA, never rejects in EA)"},
    "211440": {"early_type": "ED", "overall_rate": 0.114, "early_rate": 0.145, "rd_rate": 0.108, "sat_25": 1510, "sat_75": 1570, "cds_source": "Carnegie Mellon CDS"},
    "139658": {"early_type": "ED", "overall_rate": 0.105, "early_rate": 0.290, "rd_rate": 0.085, "sat_25": 1480, "sat_75": 1550, "cds_source": "Emory CDS"},
    "110635": {"early_type": "RD_ONLY", "overall_rate": 0.110, "sat_25": 1440, "sat_75": 1550, "cds_source": "UC Berkeley CDS (Test-Blind; no Early Action or Early Decision)"},
    "110662": {"early_type": "RD_ONLY", "overall_rate": 0.090, "sat_25": 1430, "sat_75": 1540, "cds_source": "UCLA CDS (Test-Blind; no Early Action or Early Decision)"},
    "170976": {"early_type": "EA", "overall_rate": 0.179, "oos_rate": 0.148, "instate_rate": 0.385, "sat_25": 1390, "sat_75": 1540, "cds_source": "University of Michigan CDS (Out-of-State vs In-State split)"},
    "234076": {"early_type": "ED/EA", "overall_rate": 0.168, "oos_rate": 0.126, "instate_rate": 0.262, "early_rate": 0.245, "sat_25": 1410, "sat_75": 1530, "cds_source": "UVA Admissions & CDS (Virginia two-thirds statutory residency target)"},
    "199120": {"early_type": "EA", "overall_rate": 0.155, "oos_rate": 0.082, "instate_rate": 0.400, "sat_25": 1400, "sat_75": 1530, "cds_source": "UNC Chapel Hill CDS (18% statutory Out-of-State cap)"},
    "139755": {"early_type": "EA", "overall_rate": 0.140, "oos_rate": 0.100, "instate_rate": 0.330, "sat_25": 1390, "sat_75": 1540, "cds_source": "Georgia Tech Fact Book (In-State vs Out-of-State split)"},
    "228778": {"early_type": "EA", "overall_rate": 0.265, "oos_rate": 0.090, "instate_rate": 0.320, "sat_25": 1350, "sat_75": 1520, "cds_source": "UT Austin CDS (Texas 90% resident statutory seat allocation)"},
    "193900": {"early_type": "ED", "overall_rate": 0.080, "early_rate": 0.220, "rd_rate": 0.060, "sat_25": 1480, "sat_75": 1550, "cds_source": "NYU CDS"},
    "123961": {"early_type": "EA", "overall_rate": 0.098, "early_rate": 0.075, "rd_rate": 0.104, "sat_25": 1450, "sat_75": 1540, "cds_source": "USC CDS"},
    "168342": {"early_type": "ED", "overall_rate": 0.083, "early_rate": 0.250, "rd_rate": 0.064, "sat_25": 1490, "sat_75": 1560, "cds_source": "Williams College CDS"},
    "164465": {"early_type": "ED", "overall_rate": 0.075, "early_rate": 0.195, "rd_rate": 0.060, "sat_25": 1490, "sat_75": 1560, "cds_source": "Amherst College CDS"},
    "216287": {"early_type": "ED", "overall_rate": 0.072, "early_rate": 0.210, "rd_rate": 0.055, "sat_25": 1480, "sat_75": 1560, "cds_source": "Swarthmore College CDS"},
    "121345": {"early_type": "ED", "overall_rate": 0.070, "early_rate": 0.150, "rd_rate": 0.058, "sat_25": 1490, "sat_75": 1560, "cds_source": "Pomona College CDS"},
    "161004": {"early_type": "ED", "overall_rate": 0.077, "early_rate": 0.175, "rd_rate": 0.062, "sat_25": 1480, "sat_75": 1550, "cds_source": "Bowdoin College CDS"},
    "112260": {"early_type": "ED", "overall_rate": 0.095, "early_rate": 0.190, "rd_rate": 0.075, "sat_25": 1480, "sat_75": 1560, "cds_source": "Claremont McKenna College CDS"},
    "115409": {"early_type": "ED", "overall_rate": 0.128, "early_rate": 0.240, "rd_rate": 0.105, "sat_25": 1500, "sat_75": 1570, "cds_source": "Harvey Mudd College CDS"},
    "167358": {"early_type": "ED", "overall_rate": 0.056, "early_rate": 0.320, "rd_rate": 0.042, "sat_25": 1450, "sat_75": 1540, "cds_source": "Northeastern CDS", "yield_sensitive_rd": True},
    "168148": {"early_type": "ED", "overall_rate": 0.101, "early_rate": 0.220, "rd_rate": 0.082, "sat_25": 1480, "sat_75": 1540, "cds_source": "Tufts CDS", "yield_sensitive_rd": True},
    "164988": {"early_type": "ED", "overall_rate": 0.108, "early_rate": 0.280, "rd_rate": 0.085, "sat_25": 1440, "sat_75": 1530, "cds_source": "Boston University CDS", "yield_sensitive_rd": True},
    "160755": {"early_type": "ED/EA", "overall_rate": 0.145, "early_rate": 0.320, "rd_rate": 0.030, "sat_25": 1430, "sat_75": 1520, "cds_source": "Tulane CDS (heavy Early/Demonstrated Interest preference)", "yield_sensitive_rd": True},
    "201645": {"early_type": "ED/EA", "overall_rate": 0.285, "early_rate": 0.380, "rd_rate": 0.210, "sat_25": 1440, "sat_75": 1530, "cds_source": "Case Western Reserve CDS (Demonstrated Interest tracked in C7)", "yield_sensitive_rd": True},
}

# Restricted direct-admit major caps: UNITID -> 2-digit CIP prefix -> override rules.
# Prevents calling UIUC CS (~7.2%) or UW Seattle OOS CS (~2.5%) a "Backup" based on 42% campus admit rates!
RESTRICTED_MAJOR_CAPS: dict[str, dict[str, dict[str, Any]]] = {
    "145637": {  # UIUC
        "11": {"rate": 0.072, "oos_rate": 0.065, "instate_rate": 0.095, "note": "UIUC Grainger Computer Science verified direct-admit rate is ~6.7%-7.5% (CS+X ~19.6%), far below the 38%-43% campus rate."},
        "14": {"rate": 0.225, "oos_rate": 0.200, "instate_rate": 0.280, "note": "UIUC Grainger College of Engineering direct-admit rate is ~22%-24%."},
        "52": {"rate": 0.242, "oos_rate": 0.220, "instate_rate": 0.290, "note": "UIUC Gies College of Business direct-admit rate is ~24%."},
    },
    "236948": {  # UW Seattle
        "11": {"rate": 0.090, "oos_rate": 0.025, "instate_rate": 0.250, "note": "UW Paul G. Allen School Direct-to-Major CS admits ~2%-3% of Out-of-State/International applicants and ~25% of Washington residents; post-enrollment transfer is severely restricted."},
        "14": {"rate": 0.280, "oos_rate": 0.230, "instate_rate": 0.350, "note": "UW Direct-to-College Engineering admits significantly below the 42.5% campus-wide rate."},
        "52": {"rate": 0.250, "oos_rate": 0.210, "instate_rate": 0.310, "note": "UW Foster School of Business freshman direct admit is capped around ~25%."},
    },
    "243780": {  # Purdue
        "11": {"rate": 0.200, "oos_rate": 0.180, "instate_rate": 0.280, "note": "Purdue West Lafayette Computer Science is capacity-capped (~18%-23% admit rate) vs ~50% campus-wide."},
        "14": {"rate": 0.360, "oos_rate": 0.340, "instate_rate": 0.440, "note": "Purdue First-Year Engineering is more selective (~36%) than overall campus admissions."},
    },
    "163286": {  # UMD College Park
        "11": {"rate": 0.150, "oos_rate": 0.130, "instate_rate": 0.200, "note": "UMD restricted internal CS transfers in 2024 (from ~1,000/yr to ~100/yr), making direct-admit CS (~13%-18%) highly selective."},
        "14": {"rate": 0.300, "note": "UMD Clark School of Engineering Limited Enrollment Program."},
        "52": {"rate": 0.280, "note": "UMD Smith School of Business Limited Enrollment Program."},
    },
    "166629": {  # UMass Amherst
        "11": {"rate": 0.260, "note": "UMass Manning College of Information & Computer Sciences restricts internal transfers; direct-admit CS is ~26% vs ~58% campus-wide."},
        "52": {"rate": 0.320, "note": "UMass Isenberg School of Management direct-admit cap."},
    },
    "228778": {  # UT Austin
        "11": {"rate": 0.080, "oos_rate": 0.035, "instate_rate": 0.130, "note": "UT Austin Computer Science + Texas 90% resident seat mandate pushes Out-of-State CS admit rate to ~3%-4%."},
        "14": {"rate": 0.120, "oos_rate": 0.050, "instate_rate": 0.170, "note": "UT Austin Cockrell School of Engineering + Out-of-State statutory cap."},
        "52": {"rate": 0.110, "oos_rate": 0.048, "instate_rate": 0.150, "note": "UT Austin McCombs School of Business + Out-of-State statutory cap."},
    },
    "139755": {  # Georgia Tech
        "11": {"rate": 0.090, "oos_rate": 0.060, "instate_rate": 0.180, "note": "Georgia Tech College of Computing direct-major selection carries a ~6% Out-of-State admit rate."},
    },
    "170976": {  # UMich
        "11": {"rate": 0.110, "oos_rate": 0.085, "instate_rate": 0.200, "note": "Michigan requires advance CS selection in admissions; Out-of-State CS is ~8%-9%."},
        "52": {"rate": 0.095, "oos_rate": 0.080, "instate_rate": 0.150, "note": "Michigan Ross School of Business direct admit (~8%-10%)."},
        "14": {"rate": 0.150, "oos_rate": 0.125, "instate_rate": 0.280, "note": "Michigan College of Engineering admit rate."},
    },
    "110635": {  # UC Berkeley
        "11": {"rate": 0.042, "note": "UC Berkeley College of Computing, Data Science, and Society CS (~3%-4%) and EECS (~7.6%) are far below the 11% campus rate; Test-Blind."},
        "14": {"rate": 0.076, "note": "UC Berkeley College of Engineering (~7.6% verified admit rate; Test-Blind)."},
        "52": {"rate": 0.045, "note": "UC Berkeley Haas Spieker 4-year undergraduate business program (~4%-5%; Test-Blind)."},
    },
    "110662": {  # UCLA
        "11": {"rate": 0.032, "note": "UCLA Samueli Computer Science verified admit rate is ~3.1%-3.3%; Test-Blind."},
        "14": {"rate": 0.054, "note": "UCLA Samueli Engineering verified admit rate is ~5.4%; Test-Blind."},
        "51": {"rate": 0.010, "note": "UCLA School of Nursing verified freshman admit rate is ~1%; Test-Blind."},
    },
    "110680": {  # UC San Diego
        "11": {"rate": 0.095, "note": "UC San Diego CSE capped major (~9%-10% vs ~25% campus-wide; Test-Blind)."},
        "14": {"rate": 0.150, "note": "UC San Diego Jacobs School of Engineering capped majors (Test-Blind)."},
    },
    "110653": {  # UC Irvine
        "11": {"rate": 0.120, "note": "UC Irvine Bren School of ICS capped CS major (~12% vs ~26% campus-wide; Test-Blind)."},
        "51": {"rate": 0.025, "note": "UC Irvine Nursing Science (~2.5% admit rate; Test-Blind)."},
    },
    "211440": {  # CMU
        "11": {"rate": 0.048, "note": "Carnegie Mellon School of Computer Science (SCS) verified admit rate is ~4.5%-5% vs 11.4% campus-wide."},
        "50": {"rate": 0.045, "note": "Carnegie Mellon College of Fine Arts (Drama/Music) audition-based ~4%-5% admit rate."},
    },
    "190415": {  # Cornell
        "52": {"rate": 0.045, "note": "Cornell Dyson School of Applied Economics and Management is one of the smallest, most selective undergraduate business programs (~4%-5%)."},
        "11": {"rate": 0.065, "note": "Cornell Engineering / Bowers CIS Computer Science (~6%-7%)."},
    },
    "215062": {  # UPenn
        "52": {"rate": 0.038, "note": "UPenn Wharton School undergraduate admit rate is tighter (~3.8%-4.2%) than Penn's 5.4% overall rate."},
    },
    "193900": {  # NYU
        "52": {"rate": 0.045, "note": "NYU Stern School of Business verified admit rate is ~4.5% vs 8% campus-wide."},
    },
    "240444": {  # UW-Madison
        "11": {"rate": 0.300, "oos_rate": 0.270, "instate_rate": 0.450, "note": "UW-Madison CDIS Computer Sciences (~27% OOS vs 39% campus OOS)."},
        "14": {"rate": 0.280, "oos_rate": 0.250, "instate_rate": 0.400, "note": "UW-Madison College of Engineering direct progression."},
        "52": {"rate": 0.280, "oos_rate": 0.250, "instate_rate": 0.380, "note": "UW-Madison Wisconsin School of Business direct admit."},
    },
}

# Canonical field roll-ups that merge known IPEDS administrative CIP splits
# while keeping all 366 individual 4-digit CIP codes directly selectable!
CANONICAL_FIELD_GROUPS: list[dict[str, Any]] = [
    {
        "code": "GRP_CS",
        "title": "Computer Science & Computing (Merged CIP 1107 + 1101)",
        "family": "Computer & Information Sciences",
        "cips": ["1107", "1101"],
        "rep_key": "rep_cs",
        "openalex_keywords": ["Computer Science", "Artificial Intelligence", "Computer Networks", "Software"],
        "note": "Combines CIP 1107 (Computer Science: Stanford, MIT, CMU, UChicago) and CIP 1101 (Computer & Info Sciences: Yale, Georgia Tech, UT Austin, Penn) so administrative IPEDS splits do not drop flagship programs.",
    },
    {
        "code": "GRP_ECON",
        "title": "Economics & Quantitative Econometrics (CIP 4506 + 3039)",
        "family": "Social Sciences & Public Policy",
        "cips": ["4506", "3039"],
        "rep_key": "rep_economics",
        "openalex_keywords": ["Economics", "Econometrics", "Finance"],
        "note": "Covers General Economics and STEM Econometrics under CIP 4506 plus joint Economics & Computer Science under CIP 3039 (where MIT reports 101 Course 6-14 undergraduates alongside Course 14).",
    },
    {
        "code": "GRP_POLICY",
        "title": "Public Policy Analysis (CIP 4405 + 4400/4499)",
        "family": "Social Sciences & Public Policy",
        "cips": ["4405", "4400", "4499"],
        "rep_key": "rep_economics",
        "openalex_keywords": ["Public Administration", "Political Science", "Economics", "Sociology"],
        "note": "Dedicated undergraduate Public Policy schools and majors (Princeton SPIA, Duke Sanford, UChicago, Cornell Brooks, Michigan Ford, UVA Batten, Georgetown McCourt). Universities without an undergraduate 4405 major (such as Harvard or Yale, which house policy tracks under Government/Political Science 4510) appear under Political Science & Government.",
    },
    {
        "code": "GRP_POLISCI",
        "title": "Political Science, Government & International Relations (CIP 4510 + 4509)",
        "family": "Social Sciences & Public Policy",
        "cips": ["4510", "4509"],
        "rep_key": "rep_economics",
        "openalex_keywords": ["Political Science", "International Relations", "Law", "Sociology"],
        "note": "Combines CIP 4510 (Political Science & Government) and CIP 4509 (International Relations & National Security Studies).",
    },
    {
        "code": "GRP_BUS",
        "title": "Business, Finance & Management (Merged CIP 5201 + 5202 + 5208 + 5213 + Cornell Dyson 0101)",
        "family": "Business, Finance & Management",
        "cips": ["5201", "5202", "5208", "5213"],
        "extra_unitid_cips": {"190415": ["0101"]},
        "rep_key": "rep_business",
        "openalex_keywords": ["Business", "Management", "Finance", "Accounting", "Marketing"],
        "note": "Combines General Business (5201/5202), Finance (5208), Quantitative Management Science (5213, used by UPenn Wharton and MIT Sloan Course 15), and Cornell Dyson Applied Economics & Management (filed under land-grant CIP 0101 with $151,443 5-year median earnings).",
    },
    {
        "code": "GRP_ENG_ALL",
        "title": "Engineering (All Core Disciplines Merged: ECE, MechE, Aero, BioE, ChemE, Civil)",
        "family": "Engineering",
        "cips": ["1401", "1402", "1405", "1407", "1408", "1409", "1410", "1419", "1427", "1435"],
        "rep_key": "rep_engineering",
        "openalex_keywords": ["Engineering", "Materials Science", "Electrical", "Mechanical", "Biomedical"],
        "note": "Unified undergraduate Engineering view across General, Aerospace, Biomedical, Chemical, Civil, Computer, Electrical, Mechanical, Systems, and Industrial Engineering.",
    },
    {
        "code": "GRP_BIO",
        "title": "Biological & Biomedical Sciences / Pre-Med Track (CIP 2601 + 2602 + 2615)",
        "family": "Biological & Life Sciences",
        "cips": ["2601", "2602", "2604", "2615"],
        "rep_key": None,
        "openalex_keywords": ["Biology", "Biochemistry", "Genetics", "Molecular Biology", "Neuroscience", "Medicine"],
        "note": "Combines General Biology (2601), Biochemistry/Molecular Biology (2602/2604), and Neuroscience (2615).",
    },
    {
        "code": "GRP_MATH_STAT",
        "title": "Mathematics, Applied Math & Statistics (CIP 2701 + 2703 + 2705)",
        "family": "Mathematics & Physical Sciences",
        "cips": ["2701", "2703", "2705", "3070", "3071"],
        "rep_key": None,
        "openalex_keywords": ["Mathematics", "Statistics", "Applied Mathematics", "Data Science"],
        "note": "Combines Pure Mathematics (2701), Applied Mathematics (2703), Statistics (2705), and Data Science (3070/3071).",
    },
]

# Map 2-digit CIP prefix to human-readable family and OpenAlex field keywords so ALL 366 4-digit CIPs get field-specific research scores!
CIP2_TO_FAMILY_AND_TOPICS: dict[str, tuple[str, list[str], str | None]] = {
    "01": ("Agriculture & Food Sciences", ["Agricultural and Biological Sciences", "Environmental Science"], None),
    "03": ("Environment & Natural Resources", ["Environmental Science", "Earth and Planetary Sciences"], None),
    "04": ("Architecture & Urban Design", ["Architecture", "Urban", "Engineering", "Arts and Humanities"], None),
    "05": ("Area, Ethnic & Cultural Studies", ["Arts and Humanities", "Social Sciences"], None),
    "09": ("Communication, Journalism & Media", ["Social Sciences", "Media", "Communication", "Arts and Humanities"], None),
    "10": ("Communications Technologies", ["Computer Science", "Media"], None),
    "11": ("Computer & Information Sciences", ["Computer Science", "Artificial Intelligence"], "rep_cs"),
    "13": ("Education & Teaching", ["Social Sciences", "Education", "Psychology"], None),
    "14": ("Engineering", ["Engineering", "Materials Science", "Chemical Engineering", "Energy"], "rep_engineering"),
    "15": ("Engineering Technologies", ["Engineering", "Materials Science"], "rep_engineering"),
    "16": ("Foreign Languages & Linguistics", ["Arts and Humanities", "Linguistics"], None),
    "19": ("Human Development & Family Sciences", ["Psychology", "Social Sciences"], None),
    "22": ("Legal Studies & Pre-Law", ["Social Sciences", "Law"], None),
    "23": ("English Literature & Writing", ["Arts and Humanities", "Literature"], None),
    "24": ("Liberal Arts & Humanities", ["Arts and Humanities", "Social Sciences"], None),
    "26": ("Biological & Life Sciences", ["Biochemistry, Genetics and Molecular Biology", "Immunology and Microbiology", "Neuroscience", "Agricultural and Biological Sciences"], None),
    "27": ("Mathematics & Statistics", ["Mathematics", "Decision Sciences"], None),
    "30": ("Interdisciplinary, Cognitive & Data Sciences", ["Computer Science", "Mathematics", "Neuroscience", "Social Sciences"], None),
    "31": ("Kinesiology, Sports & Exercise Science", ["Health Professions", "Medicine"], None),
    "38": ("Philosophy & Religious Studies", ["Arts and Humanities", "Philosophy"], None),
    "40": ("Physical Sciences (Physics, Chemistry, Earth, Astronomy)", ["Physics and Astronomy", "Chemistry", "Earth and Planetary Sciences", "Materials Science"], None),
    "42": ("Psychology", ["Psychology", "Neuroscience"], "rep_psychology"),
    "43": ("Criminology & Homeland Security", ["Social Sciences"], None),
    "44": ("Public Policy, Public Administration & Social Work", ["Social Sciences", "Economics, Econometrics and Finance"], "rep_economics"),
    "45": ("Social Sciences (Economics, Political Science, Sociology, IR)", ["Economics, Econometrics and Finance", "Social Sciences"], "rep_economics"),
    "50": ("Visual & Performing Arts", ["Arts and Humanities"], None),
    "51": ("Nursing, Public Health & Allied Health", ["Nursing", "Medicine", "Health Professions"], "rep_nursing"),
    "52": ("Business, Finance & Management", ["Business, Management and Accounting", "Economics, Econometrics and Finance", "Decision Sciences"], "rep_business"),
    "54": ("History", ["Arts and Humanities", "History"], None),
}
