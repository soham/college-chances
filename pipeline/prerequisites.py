"""Subject-prerequisite specifications for all 330 federal undergraduate majors.

Maps every canonical discipline group and every 4-digit federal Classification
of Instructional Programs (CIP) undergraduate field to one of 18 domain-specific
secondary school subject-prerequisite archetypes, alongside institution-specific
core subject rules (Caltech, Harvey Mudd, MIT, University of California A-G,
Engineering-housed Computer Science, and Calculus-intensive Business schools).
"""

from __future__ import annotations

from typing import Any

MATH_LEVEL_ORDER: dict[str, int] = {
    "alg2_or_lower": 0,
    "precalc_trig": 1,
    "calc_1": 2,
    "advanced_calc": 3,
}

PREREQ_ARCHETYPES: dict[str, dict[str, Any]] = {
    "eng_phys_core": {
        "id": "eng_phys_core",
        "label": "Core Engineering (Calculus + Physics Mandatory)",
        "min_math": "calc_1",
        "backup_min_math": "calc_1",
        "prefer_adv_calc": True,
        "required_sciences": ["physics"],
        "recommended_sciences": ["chemistry"],
        "requires_humanities": False,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": (
            "Requires Calculus (AP Calculus AB/BC, A-Level Maths/Further Maths, IB Math AA, Indian Class 12 Maths, or Abitur/Bac Maths) "
            "and senior Physics, plus recommended Chemistry."
        ),
        "trap_note": (
            "Applicants in Biology-Chemistry streams without senior Mathematics/Calculus (such as Indian PCB or A-Levels without Maths) "
            "or without Physics are disqualified from direct-admit Engineering backups."
        ),
    },
    "eng_chem_bio": {
        "id": "eng_chem_bio",
        "label": "Chemical, Biomedical & Materials Engineering (Calculus + Physics + Chemistry)",
        "min_math": "calc_1",
        "backup_min_math": "calc_1",
        "prefer_adv_calc": True,
        "required_sciences": ["physics", "chemistry"],
        "recommended_sciences": ["biology"],
        "requires_humanities": False,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": (
            "Requires Calculus, senior Physics, and senior Lab Chemistry (plus Biology recommended for Biomedical and Biochemical Engineering)."
        ),
        "trap_note": (
            "Skipping either Physics or Chemistry in high school creates a first-year engineering prerequisite deficit even with a 4.00 academic index."
        ),
    },
    "eng_tech": {
        "id": "eng_tech",
        "label": "Engineering Technology & Applied Technical Systems (Pre-Calculus + Lab Science)",
        "min_math": "precalc_trig",
        "backup_min_math": "precalc_trig",
        "prefer_adv_calc": False,
        "required_sciences": [],
        "recommended_sciences": ["physics"],
        "requires_humanities": False,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": "Expects at least Pre-Calculus/Trigonometry (Calculus preferred) and Physics or Chemistry lab coursework.",
        "trap_note": "Algebra II alone without Trigonometry or Pre-Calculus leaves technical degree readiness short.",
    },
    "cs_data_comp": {
        "id": "cs_data_comp",
        "label": "Computer Science, Data Science & Computing (Calculus Priority)",
        "min_math": "calc_1",
        "backup_min_math": "precalc_trig",
        "prefer_adv_calc": True,
        "required_sciences": [],
        "recommended_sciences": ["physics"],
        "requires_humanities": False,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": (
            "Expects Calculus (Advanced Calculus, Further Maths, IB Math AA HL, or Class 12 Maths strongly preferred at Top-20 programs) "
            "and Physics for Engineering-housed Computer Science colleges."
        ),
        "trap_note": (
            "Selective Computer Science departments weight Calculus and Physics far above high school coding electives; "
            "having no high school Computer Science class carries zero penalty when Calculus is strong."
        ),
    },
    "math_stat": {
        "id": "math_stat",
        "label": "Mathematics, Applied Math & Statistics (Advanced Calculus Expected)",
        "min_math": "calc_1",
        "backup_min_math": "calc_1",
        "prefer_adv_calc": True,
        "required_sciences": [],
        "recommended_sciences": ["physics"],
        "requires_humanities": False,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": (
            "Requires Calculus and strongly rewards highest-rigor secondary proof/calculus tracks "
            "(AP Calculus BC, A-Level Further Maths, IB Math AA HL, French Maths Expertes, or Abitur Mathe LK)."
        ),
        "trap_note": "Applying to Mathematics or Statistics with only Pre-Calculus or non-calculus Statistics sharply lowers selective readiness.",
    },
    "phys_astro": {
        "id": "phys_astro",
        "label": "Physics, Astrophysics & Atmospheric Sciences (Calculus + Physics)",
        "min_math": "calc_1",
        "backup_min_math": "calc_1",
        "prefer_adv_calc": True,
        "required_sciences": ["physics"],
        "recommended_sciences": ["chemistry"],
        "requires_humanities": False,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": "Requires Calculus and senior Physics (with Advanced Calculus and Chemistry recommended).",
        "trap_note": "Physics majors immediately enter calculus-based mechanics and electromagnetism; lacking Calculus or Physics is a major readiness gap.",
    },
    "chem_geosci": {
        "id": "chem_geosci",
        "label": "Chemistry, Materials & Earth/Geological Sciences (Chemistry + Calculus)",
        "min_math": "calc_1",
        "backup_min_math": "precalc_trig",
        "prefer_adv_calc": False,
        "required_sciences": ["chemistry"],
        "recommended_sciences": ["physics"],
        "requires_humanities": False,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": "Requires senior Lab Chemistry and Calculus (Pre-Calculus minimum at broader programs), with Physics recommended.",
        "trap_note": "Physical and analytical chemistry sequences depend on both Lab Chemistry and single-variable Calculus.",
    },
    "bio_lifesci": {
        "id": "bio_lifesci",
        "label": "Biological Sciences, Biochemistry, Neuroscience & Pre-Med (Biology + Chemistry + Math)",
        "min_math": "calc_1",
        "backup_min_math": "precalc_trig",
        "prefer_adv_calc": False,
        "required_sciences": ["biology", "chemistry"],
        "recommended_sciences": ["physics"],
        "requires_humanities": False,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": "Requires both Lab Biology and Lab Chemistry, plus Calculus at Top-20 research universities (Pre-Calculus minimum for backups).",
        "trap_note": "Taking Biology without Lab Chemistry weakens Biochemistry, Molecular Biology, Neuroscience, and Pre-Med readiness.",
    },
    "ag_env_kines": {
        "id": "ag_env_kines",
        "label": "Environmental, Agricultural & Exercise/Kinesiology Sciences (Biology + Chemistry Recommended)",
        "min_math": "precalc_trig",
        "backup_min_math": "alg2_or_lower",
        "prefer_adv_calc": False,
        "required_sciences": ["biology"],
        "recommended_sciences": ["chemistry"],
        "requires_humanities": False,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": "Expects Lab Biology and college-prep Mathematics (Pre-Calculus or Statistics), with Lab Chemistry recommended.",
        "trap_note": "Environmental Science BS tracks often require general chemistry alongside biology in freshman year.",
    },
    "nursing_clinical": {
        "id": "nursing_clinical",
        "label": "Direct-Admit Nursing (BSN), Pharmacy & Clinical Sciences (Biology + Chemistry Mandatory)",
        "min_math": "precalc_trig",
        "backup_min_math": "precalc_trig",
        "prefer_adv_calc": False,
        "required_sciences": ["biology", "chemistry"],
        "recommended_sciences": [],
        "requires_humanities": True,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": "Strictly requires high school Lab Biology, Lab Chemistry, 4-year English/Writing core, and Pre-Calculus or Statistics.",
        "trap_note": "Direct-entry Nursing BSN and Pharmacy programs enforce hard high school Lab Chemistry and Biology prerequisites.",
    },
    "public_health_allied": {
        "id": "public_health_allied",
        "label": "Psychology, Public Health & Human Development (Writing + Biology/Stats)",
        "min_math": "precalc_trig",
        "backup_min_math": "alg2_or_lower",
        "prefer_adv_calc": False,
        "required_sciences": [],
        "recommended_sciences": ["biology"],
        "requires_humanities": True,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": "Expects 4-year English/Social-Science writing, Pre-Calculus or Statistics (Calculus at selective research programs), and Biology.",
        "trap_note": "Research-oriented Psychology and Public Health departments evaluate quantitative statistics/math alongside writing.",
    },
    "econ_quant_bus": {
        "id": "econ_quant_bus",
        "label": "Economics, Finance & Quantitative Business (Calculus + Analytical Writing)",
        "min_math": "calc_1",
        "backup_min_math": "precalc_trig",
        "prefer_adv_calc": True,
        "required_sciences": [],
        "recommended_sciences": [],
        "requires_humanities": True,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": (
            "Expects Calculus (explicitly emphasized by Wharton, Stern, Haas, Ross, Dyson, McCombs, and Top-20 Economics departments) "
            "paired with strong social-science/humanities writing."
        ),
        "trap_note": "Applying to elite Finance, Business, or Economics without Calculus (such as Commerce without Class 12 Maths or Pre-Calc only) incurs a steep readiness penalty.",
    },
    "applied_business": {
        "id": "applied_business",
        "label": "Marketing, Hospitality, Entrepreneurship & Applied Management",
        "min_math": "precalc_trig",
        "backup_min_math": "alg2_or_lower",
        "prefer_adv_calc": False,
        "required_sciences": [],
        "recommended_sciences": [],
        "requires_humanities": True,
        "min_foreign_lang_years": 0,
        "supplement": "none",
        "summary": "Expects Pre-Calculus or Statistics (Calculus recommended at Top-25 universities) and 4-year English/Social-Science writing.",
        "trap_note": "Selective undergraduate business schools still admit into a shared freshman core that requires college calculus.",
    },
    "policy_social_hum": {
        "id": "policy_social_hum",
        "label": "Humanities, Public Policy, Political Science, History, English, Law & Journalism",
        "min_math": "precalc_trig",
        "backup_min_math": "alg2_or_lower",
        "prefer_adv_calc": False,
        "required_sciences": [],
        "recommended_sciences": [],
        "requires_humanities": True,
        "min_foreign_lang_years": 2,
        "supplement": "none",
        "summary": (
            "Requires rigorous senior English, History, or Social-Science essay coursework, college-prep Math/Statistics, "
            "and 2 to 4 years of a World Language at selective colleges."
        ),
        "trap_note": "Pure-STEM specialized curricula that drop all senior essay-writing subjects (such as Maths + Further Maths + Physics only) trigger fit/readiness penalties in Humanities majors.",
    },
    "foreign_lang_ir": {
        "id": "foreign_lang_ir",
        "label": "Foreign Languages, Linguistics, Classics & International Relations (3-4+ Yrs World Language)",
        "min_math": "precalc_trig",
        "backup_min_math": "alg2_or_lower",
        "prefer_adv_calc": False,
        "required_sciences": [],
        "recommended_sciences": [],
        "requires_humanities": True,
        "min_foreign_lang_years": 3,
        "supplement": "none",
        "summary": "Requires 3 to 4+ years of World Language study (or bilingual secondary fluency) and senior Humanities/History writing.",
        "trap_note": "Entering Foreign Language or International Relations majors with fewer than 3 years of non-native language preparation weakens readiness at top programs.",
    },
    "arch_studio": {
        "id": "arch_studio",
        "label": "Architecture & Environmental/Spatial Design (Design Portfolio + Calculus/Physics)",
        "min_math": "calc_1",
        "backup_min_math": "precalc_trig",
        "prefer_adv_calc": False,
        "required_sciences": ["physics"],
        "recommended_sciences": [],
        "requires_humanities": True,
        "min_foreign_lang_years": 0,
        "supplement": "portfolio_required",
        "summary": "Expects a Creative Visual/Design Portfolio alongside Physics and Calculus (or Pre-Calculus) for structural mechanics.",
        "trap_note": "Bachelor of Architecture programs evaluate design portfolios heavily; high grades without a submitted portfolio disqualify studio Architecture backups.",
    },
    "arts_portfolio": {
        "id": "arts_portfolio",
        "label": "Fine/Studio Arts, Graphic/Industrial Design, Film & Photography (Portfolio Expected)",
        "min_math": "alg2_or_lower",
        "backup_min_math": "alg2_or_lower",
        "prefer_adv_calc": False,
        "required_sciences": [],
        "recommended_sciences": [],
        "requires_humanities": True,
        "min_foreign_lang_years": 0,
        "supplement": "portfolio_required",
        "summary": "Requires a juried Visual Art, Design, or Film/Media Portfolio alongside secondary Humanities/English coursework.",
        "trap_note": "Studio BFA and Design admissions rest heavily on portfolio review, so academic test/GPA formulas alone cannot guarantee a backup.",
    },
    "arts_audition": {
        "id": "arts_audition",
        "label": "Music, Drama/Theatre & Dance Performance (Live or Pre-Screened Audition Required)",
        "min_math": "alg2_or_lower",
        "backup_min_math": "alg2_or_lower",
        "prefer_adv_calc": False,
        "required_sciences": [],
        "recommended_sciences": [],
        "requires_humanities": True,
        "min_foreign_lang_years": 0,
        "supplement": "audition_required",
        "summary": "Requires a live or pre-screened Music, Drama, or Dance Audition in addition to high school academic completion.",
        "trap_note": "Auditioned performance majors never function as purely statistical GPA/SAT backups because artistic audition cuts can fall below 10%.",
    },
    "undecided_core": {
        "id": "undecided_core",
        "label": "Undecided / Exploratory Multi-Disciplinary Core (Broad Arts & Sciences Readiness)",
        "min_math": "precalc_trig",
        "backup_min_math": "alg2_or_lower",
        "prefer_adv_calc": False,
        "required_sciences": [],
        "recommended_sciences": ["biology", "chemistry"],
        "requires_humanities": True,
        "min_foreign_lang_years": 2,
        "supplement": "none",
        "summary": (
            "Expects a balanced 4-year English/Writing core, Pre-Calculus or Calculus, at least 2 Lab Sciences, "
            "and 2 to 4 years of a World Language so humanities, social sciences, and natural sciences stay open."
        ),
        "trap_note": (
            "Entering Undecided without high school Calculus and Physics leaves humanities and social sciences open, "
            "yet restricts later declaration of Engineering, Physics, or Computer Science at many universities."
        ),
    },
}

# Institution-level core subject gates enforced regardless of or in interaction with major.
INSTITUTION_PREREQ_RULES: dict[str, Any] = {
    "strict_stem_core_unitids": {
        "110404": "California Institute of Technology requires 1 year of Calculus, 1 year of Physics, 1 year of Chemistry, and 4 years of English.",
        "115409": "Harvey Mudd College requires 1 year of Calculus, 1 year of Physics, and 1 year of Chemistry for all entering freshmen.",
    },
    "mit_stem_core_unitid": "166683",
    "uc_ag_unitids": [
        "110635", "110662", "110680", "110653", "110705",
        "110644", "110714", "110671", "445188",
    ],
    "engineering_cs_unitids": [
        "166683", "190415", "110635", "145637", "139755",
        "170976", "190150", "215062", "110662", "110680", "243780",
    ],
    "calculus_business_unitids": [
        "215062", "166683", "193900", "110635", "211440",
        "170976", "190415", "228778", "234076", "198419", "147767",
    ],
}

_CHEM_BIO_ENG_CIPS = {
    "1405", "1406", "1407", "1414", "1418", "1425", "1432", "1440", "1443", "1445",
}
_STUDIO_ARCH_CIPS = {"0402", "0404", "0405", "0406", "0409", "0499"}
_INTERDISC_COMP_CIPS = {"3006", "3008", "3030", "3031", "3039", "3049", "3070", "3071"}
_INTERDISC_BIO_CIPS = {"3001", "3010", "3018", "3019", "3025", "3027", "3032"}
_INTERDISC_GEOSCI_CIPS = {"3038", "3041"}
_INTERDISC_LANG_CIPS = {"3020", "3022"}
_AUDITION_ARTS_CIPS = {"5003", "5005", "5009"}
_CLINICAL_HEALTH_CIPS = {"5106", "5109", "5110", "5111", "5120", "5123", "5131", "5138"}
_QUANT_BUS_CIPS = {"5201", "5202", "5203", "5206", "5208", "5212", "5213", "5217"}


def resolve_prereq_archetype_for_field(code: str, cip_list: list[str]) -> str:
    """Deterministically assign every canonical group and 4-digit CIP to its prerequisite archetype."""
    if code == "UNDECIDED":
        return "undecided_core"
    if code == "GRP_CS":
        return "cs_data_comp"
    if code == "GRP_ECON":
        return "econ_quant_bus"
    if code == "GRP_POLICY":
        return "policy_social_hum"
    if code == "GRP_POLISCI":
        return "policy_social_hum"
    if code == "GRP_BUS":
        return "econ_quant_bus"
    if code == "GRP_ENG_ALL":
        return "eng_phys_core"
    if code == "GRP_BIO":
        return "bio_lifesci"
    if code == "GRP_MATH_STAT":
        return "math_stat"

    cip4 = (cip_list[0] if cip_list else "2401").zfill(4)
    cip2 = cip4[:2]

    if cip2 == "04":
        return "arch_studio" if cip4 in _STUDIO_ARCH_CIPS else ("applied_business" if cip4 == "0410" else "policy_social_hum")
    if cip2 == "11":
        return "cs_data_comp"
    if cip2 == "14":
        return "eng_chem_bio" if cip4 in _CHEM_BIO_ENG_CIPS else "eng_phys_core"
    if cip2 == "15":
        return "eng_tech"
    if cip2 == "16":
        return "foreign_lang_ir"
    if cip2 == "26":
        return "bio_lifesci"
    if cip2 == "27":
        return "math_stat"
    if cip2 == "30":
        if cip4 in _INTERDISC_COMP_CIPS:
            return "cs_data_comp"
        if cip4 in _INTERDISC_BIO_CIPS:
            return "bio_lifesci"
        if cip4 in _INTERDISC_GEOSCI_CIPS:
            return "chem_geosci"
        if cip4 in _INTERDISC_LANG_CIPS:
            return "foreign_lang_ir"
        if cip4 == "3033":
            return "ag_env_kines"
        if cip4 == "3051":
            return "econ_quant_bus"
        return "policy_social_hum"
    if cip2 in ("01", "03", "31"):
        return "ag_env_kines"
    if cip2 == "40":
        return "phys_astro" if cip4 in ("4002", "4004", "4008") else "chem_geosci"
    if cip2 in ("19", "42"):
        return "public_health_allied"
    if cip2 == "45":
        if cip4 == "4506":
            return "econ_quant_bus"
        if cip4 == "4509":
            return "foreign_lang_ir"
        return "policy_social_hum"
    if cip2 == "50":
        if cip4 == "5010":
            return "applied_business"
        if cip4 in _AUDITION_ARTS_CIPS:
            return "arts_audition"
        return "arts_portfolio"
    if cip2 == "51":
        return "nursing_clinical" if cip4 in _CLINICAL_HEALTH_CIPS else "public_health_allied"
    if cip2 == "52":
        if cip4 == "5211":
            return "foreign_lang_ir"
        return "econ_quant_bus" if cip4 in _QUANT_BUS_CIPS else "applied_business"

    return "policy_social_hum"
