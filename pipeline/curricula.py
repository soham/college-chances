"""Multi-curriculum high school transcript concordance and text detection.

Supports all major United States and global secondary school grading systems
plus a universal custom scale (normal or inverted) so public users from any
high school curriculum receive calibrated academic index comparisons without
assuming International Baccalaureate or U.S. 4.0 defaults.
"""

from __future__ import annotations

import re
from typing import Any

SUPPORTED_CURRICULA: list[dict[str, Any]] = [
    {
        "id": "us_4_0",
        "label": "U.S. Standard 4.0 Unweighted GPA (AP / Honors / Dual Enrollment)",
        "region": "United States",
        "default_rigor": 8,
        "rigor_label": "# of AP, Dual-Enrollment, or Post-AP Courses",
        "fields": ["gpaUw", "gpaW", "apIbCount", "classRankBand"],
        "hint": "Standard 4.00 unweighted scale used by most U.S. public, magnet, and independent high schools.",
    },
    {
        "id": "us_100",
        "label": "U.S. 100-Point Numeric Average (0-100 Transcript)",
        "region": "United States",
        "default_rigor": 8,
        "rigor_label": "# of AP, Honors, or Dual-Enrollment Courses",
        "fields": ["percentGrade", "gpaW", "apIbCount", "classRankBand"],
        "hint": "Used by New York Regents, Northeast independent schools, and numeric-average U.S. districts (95+ maps to 4.00).",
    },
    {
        "id": "us_custom_scale",
        "label": "U.S. Non-4.0 Unweighted Scale (4.33 / 5.0 / 6.0 / 12.0)",
        "region": "United States",
        "default_rigor": 8,
        "rigor_label": "# of AP, Honors, or Dual-Enrollment Courses",
        "fields": ["customScore", "customMax", "apIbCount", "classRankBand"],
        "hint": "For U.S. high schools reporting unweighted GPAs out of 4.33, 5.0, 6.0, or 12.0.",
    },
    {
        "id": "uk_alevel",
        "label": "British / Cambridge / Singapore GCE A-Levels (& IGCSE / GCSE)",
        "region": "United Kingdom & International",
        "default_rigor": 9,
        "rigor_label": "# of A-Level + Further/AS Subjects (3 A-Levels = ~9 AP units)",
        "fields": ["alevelGrades", "gcseTopCount"],
        "hint": "Enter 3 to 5 A-Level predicted or final grades such as A*A*A, A*AA, AAA, or AAB (plus optional GCSE 9/8/A* count).",
    },
    {
        "id": "india_board",
        "label": "Indian Boards: CBSE, CISCE (ISC / ICSE), & State Boards",
        "region": "India",
        "default_rigor": 8,
        "rigor_label": "Senior Stream Rigor Equivalent (5 core Class 12 subjects = 8; +Math/CS = 9-10)",
        "fields": ["india10Pct", "india11Pct", "india12Pct", "apIbCount"],
        "hint": "Accounts for common internal Class 11 grade deflation relative to external Class 10 and Class 12 board exams.",
    },
    {
        "id": "ib_diploma",
        "label": "International Baccalaureate Diploma Programme (IBDP /45 or /42)",
        "region": "United States & International",
        "default_rigor": 10,
        "rigor_label": "IB Course Rigor (Full IB Diploma w/ 3 HLs = 10; 4 HLs = 12)",
        "fields": ["ibScore", "ibMaxScale", "apIbCount"],
        "hint": "Supports total score out of 45 (including TOK/EE core) or subject score out of 42 (6 subjects x 7).",
    },
    {
        "id": "canada_pct",
        "label": "Canadian Provincial Diploma (Ontario OSSD, BC, Alberta, Quebec CEGEP)",
        "region": "Canada",
        "default_rigor": 8,
        "rigor_label": "# of Grade 12 U/M, AP, or CEGEP Pre-University Courses",
        "fields": ["percentGrade", "cegepRScore", "apIbCount"],
        "hint": "Enter Grade 12 University-prep average (%) or Quebec CEGEP R-Score (Cote R, e.g., 34.5).",
    },
    {
        "id": "french_bac",
        "label": "French Baccalaureat General / BFI / OIB (/20 Scale)",
        "region": "France & Lycees Worldwide",
        "default_rigor": 9,
        "rigor_label": "Baccalaureat Spécialités Rigor (Full Bac = 9; BFI/OIB = 11)",
        "fields": ["bacScore20", "apIbCount"],
        "hint": "Mapped to official French Ministry Mention bands (16.0+/20 Mention Tres Bien = 3.96-4.00; 14.0-15.9 = 3.78-3.94).",
    },
    {
        "id": "german_abitur",
        "label": "German Abitur (1.0 to 4.0 Inverted Scale, 1.0 Highest)",
        "region": "Germany & German Schools Worldwide",
        "default_rigor": 9,
        "rigor_label": "Abitur Leistungskurse Rigor (Full Abitur = 9-10)",
        "fields": ["abiturScore", "apIbCount"],
        "hint": "Inverted scale: 1.0 is the highest distinction (4.00 equivalent) and 4.0 is the minimum passing mark.",
    },
    {
        "id": "china_gaokao",
        "label": "Chinese National High School & Gaokao Curriculum (% or /750)",
        "region": "China",
        "default_rigor": 9,
        "rigor_label": "National Track + AP/Contest Supplements",
        "fields": ["percentGrade", "gaokaoScore", "gaokaoMax", "apIbCount"],
        "hint": "Enter 3-year senior high average (%) and/or Gaokao total score (e.g., 665 out of 750).",
    },
    {
        "id": "australia_atar",
        "label": "Australian ATAR / State Certificate (HSC, VCE, QCE) & NZ NCEA",
        "region": "Australia & New Zealand",
        "default_rigor": 8,
        "rigor_label": "# of Senior Extension / ATAR / Scholarship Subjects",
        "fields": ["atarScore", "apIbCount"],
        "hint": "Enter ATAR percentile rank from 0.00 to 99.95 (99.0+ = 4.00; 97.0 = 3.94; 95.0 = 3.87).",
    },
    {
        "id": "scale_10",
        "label": "10-Point National Scale (Latin America, Spain, Italy, Eastern Europe, Vietnam)",
        "region": "International (0-10 Scale)",
        "default_rigor": 8,
        "rigor_label": "# of Advanced / National Track / AP Courses",
        "fields": ["score10", "apIbCount"],
        "hint": "For transcripts graded out of 10.0 (9.5-10.0 = 4.00; 9.0-9.4 = 3.90; 8.5-8.9 = 3.75).",
    },
    {
        "id": "swiss_6",
        "label": "Swiss Matura / 6-Point Scale (1.0 to 6.0, 6.0 Highest, 4.0 Pass)",
        "region": "Switzerland & Liechtenstein",
        "default_rigor": 9,
        "rigor_label": "Federal Matura Rigor (Full Matura = 9-10)",
        "fields": ["swissScore6", "apIbCount"],
        "hint": "Swiss Federal Matura grading where 6.0 is maximum, 5.5+ is top honors (4.00), and 4.0 is passing.",
    },
    {
        "id": "custom_any",
        "label": "Any Other High School Curriculum / Custom Grading Scale",
        "region": "Global / Custom",
        "default_rigor": 8,
        "rigor_label": "# of Advanced / University-Prep Courses",
        "fields": ["customScore", "customMax", "customPass", "customTopDecile", "customInverted", "apIbCount"],
        "hint": "Universal converter for any grading scale (e.g., 1-5 Austrian/Philippine inverted, 0-20, 0-30, or school-specific points).",
    },
]


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, val))


_ALEVEL_STOPWORDS = {
    "CAB", "BAD", "DAD", "BED", "ADD", "ADDED", "DEAD", "BEAD", "ACED", "CAFE", "FACE", "DEAF", "BEE", "CEE", "DEC", "FEB"
}


def parse_alevel_string(grades_str: str) -> tuple[float | None, int]:
    """Parse A-Level grades like 'A*A*A', '4 A*s', 'A*, A, A, B' -> (gpa4, rigor_equiv)."""
    s = (grades_str or "").strip().upper()
    if not s:
        return None, 8
    s = re.sub(r"\bA[\s\-]*LEVELS?\b", " ", s)
    tokens: list[str] = []
    # 1. Count + grade patterns such as '4 A*s' or '3A*'
    for cnt_s, gr in re.findall(r"(?<![A-Z])([1-6])\s*(A\*|[ABCDE])S?(?![A-Z])", s):
        tokens.extend([gr] * int(cnt_s))
    if not tokens:
        # 2. Left-to-right scan of concatenated grade clusters (e.g. A*A*A, AAA, AAB) or standalone grades
        for m in re.finditer(r"(?<![A-Z])((?:A\*|[ABCDE]){2,6})(?![A-Z])|(?<![A-Z])(A\*|[ABCDE])(?![A-Z\*])", s):
            cluster = m.group(1)
            single = m.group(2)
            if cluster:
                if cluster in _ALEVEL_STOPWORDS:
                    continue
                tokens.extend(re.findall(r"A\*|[ABCDE]", cluster))
            elif single:
                tokens.append(single)
    if len(tokens) < 2:
        return None, 8
    pts_map = {"A*": 4.04, "A": 3.92, "B": 3.54, "C": 3.05, "D": 2.40, "E": 1.85}
    vals = sorted((pts_map[t] for t in tokens if t in pts_map), reverse=True)
    top3 = vals[:3]
    mean3 = sum(top3) / len(top3)
    bonus = 0.03 if len(vals) >= 4 and vals[3] >= 3.90 else 0.0
    gpa4 = _clamp(round(mean3 + bonus, 2), 1.8, 4.0)
    rigor = 9 + max(0, min(4, len(vals) - 3) * 2)
    return gpa4, rigor


def concord_to_gpa4(curriculum: str, data: dict[str, Any]) -> tuple[float, str, int]:
    """Convert any curriculum's inputs into (gpa4_equivalent, human_basis_string, default_rigor)."""
    cur = (curriculum or "us_4_0").strip().lower()

    def fnum(key: str) -> float | None:
        v = data.get(key)
        if v is None or str(v).strip() == "":
            return None
        try:
            return float(v)
        except ValueError:
            return None

    rigor_in = fnum("apIbCount")

    if cur in ("us_4_0", "us_ap"):
        g = fnum("gpaUw")
        if g is not None:
            return _clamp(g, 1.8, 4.0), f"U.S. Unweighted GPA {g:.2f}/4.00", int(rigor_in if rigor_in is not None else 8)

    if cur == "us_100":
        p = fnum("percentGrade")
        if p is not None:
            if p >= 95: g = 4.00
            elif p >= 93: g = 3.94
            elif p >= 90: g = 3.82
            elif p >= 87: g = 3.55
            elif p >= 83: g = 3.25
            elif p >= 80: g = 3.00
            else: g = _clamp(2.0 + (p - 70.0) * 0.10, 1.8, 2.95)
            return g, f"U.S. 100-Point Average {p:.1f}/100 (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 8)

    if cur == "us_custom_scale":
        sc, mx = fnum("customScore"), fnum("customMax") or 5.0
        if sc is not None and mx > 0:
            if mx <= 4.35:
                g = _clamp(sc, 1.8, 4.0)
            else:
                ratio = sc / mx
                g = 4.00 if ratio >= 0.93 else _clamp(2.0 + ((ratio - 0.60) / 0.33) * 2.0, 1.8, 3.98)
            return round(g, 2), f"U.S. Scale {sc}/{mx:g} (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 8)

    if cur in ("uk_alevel", "alevel"):
        astr = str(data.get("alevelGrades") or "")
        g, rig = parse_alevel_string(astr)
        gcse = fnum("gcseTopCount")
        if g is not None:
            if gcse is not None and gcse >= 7:
                g = _clamp(g + 0.02, 1.8, 4.0)
            return g, f"GCE A-Levels ({astr.strip().upper()}) concorded to {g:.2f}", int(rigor_in if rigor_in is not None else rig)

    if cur in ("india_board", "cbse_isc"):
        p10, p11, p12 = fnum("india10Pct"), fnum("india11Pct"), fnum("india12Pct") or fnum("percentGrade")
        parts = []
        if p10 and p11 and p12:
            adj11 = min(0.5 * (p10 + p12), p11 + 5.0)
            eff = 0.40 * p12 + 0.40 * p10 + 0.20 * adj11
            parts.append(f"10th {p10:g}%, 11th {p11:g}% (deflation-adj), 12th {p12:g}%")
        elif p10 and p12:
            eff = 0.55 * p12 + 0.45 * p10
            parts.append(f"10th {p10:g}%, 12th {p12:g}%")
        elif p12 or p10 or p11:
            eff = p12 or p10 or (p11 + 4.0 if p11 else 88.0)
            parts.append(f"{eff:g}%")
        else:
            eff = None
        if eff is not None:
            if eff >= 95.5: g = 4.00
            elif eff >= 93.0: g = 3.95
            elif eff >= 90.0: g = 3.86
            elif eff >= 86.0: g = 3.74
            elif eff >= 82.0: g = 3.56
            elif eff >= 76.0: g = 3.30
            else: g = _clamp(2.2 + (eff - 60.0) * 0.065, 1.8, 3.25)
            return round(g, 2), f"Indian Board ({', '.join(parts)}) concorded to {g:.2f}", int(rigor_in if rigor_in is not None else 8)

    if cur in ("ib_diploma", "ib"):
        ib = fnum("ibScore")
        mx = int(fnum("ibMaxScale") or 45)
        if ib is not None:
            scaled45 = ib * (45.0 / 42.0) if mx == 42 else ib
            if scaled45 >= 43: g = 4.00
            elif scaled45 >= 41: g = 3.96
            elif scaled45 >= 39: g = 3.90
            elif scaled45 >= 37: g = 3.82
            elif scaled45 >= 35: g = 3.70
            elif scaled45 >= 33: g = 3.55
            elif scaled45 >= 30: g = 3.35
            else: g = 3.05
            return g, f"IB Diploma {ib:g}/{mx} (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 10)

    if cur == "canada_pct":
        r_sc = fnum("cegepRScore")
        p = fnum("percentGrade")
        if r_sc is not None and r_sc >= 15:
            if r_sc >= 35.0: g = 4.00
            elif r_sc >= 33.0: g = 3.94
            elif r_sc >= 31.0: g = 3.84
            elif r_sc >= 28.0: g = 3.62
            else: g = 3.25
            return g, f"Quebec CEGEP R-Score {r_sc:g} (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 9)
        if p is not None:
            if p >= 95: g = 4.00
            elif p >= 92: g = 3.95
            elif p >= 89: g = 3.87
            elif p >= 85: g = 3.74
            elif p >= 80: g = 3.55
            else: g = _clamp(2.3 + (p - 65.0) * 0.08, 1.8, 3.50)
            return round(g, 2), f"Canadian Senior Average {p:g}% (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 8)

    if cur == "french_bac":
        b = fnum("bacScore20")
        if b is not None:
            if b >= 17.0: g = 4.00
            elif b >= 16.0: g = 3.96
            elif b >= 15.0: g = 3.88
            elif b >= 14.0: g = 3.78
            elif b >= 12.0: g = 3.40 + (b - 12.0) * 0.18
            elif b >= 10.0: g = 2.85 + (b - 10.0) * 0.27
            else: g = 2.20
            return round(g, 2), f"French Baccalaureat {b:g}/20 (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 9)

    if cur == "german_abitur":
        ab = fnum("abiturScore")
        if ab is not None:
            # Inverted scale: 1.0 best -> 4.00; 4.0 pass -> 2.00
            if ab <= 1.2: g = 4.00
            elif ab <= 1.5: g = 3.92 + (1.5 - ab) * 0.25
            elif ab <= 2.0: g = 3.68 + (2.0 - ab) * 0.48
            elif ab <= 2.5: g = 3.35 + (2.5 - ab) * 0.65
            elif ab <= 4.0: g = 2.00 + (4.0 - ab) * 0.90
            else: g = 1.80
            return round(_clamp(g, 1.8, 4.0), 2), f"German Abitur {ab:.1f} on inverted 1.0-4.0 scale (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 9)

    if cur == "china_gaokao":
        gk = fnum("gaokaoScore")
        gkmx = fnum("gaokaoMax") or 750.0
        p = fnum("percentGrade")
        if gk is not None and gkmx > 0:
            ratio = gk / gkmx
            if ratio >= 0.88: g = 4.00
            elif ratio >= 0.83: g = 3.92
            elif ratio >= 0.77: g = 3.78
            else: g = _clamp(2.5 + (ratio - 0.55) * 5.5, 1.8, 3.74)
            return round(g, 2), f"Gaokao {gk:g}/{gkmx:g} (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 9)
        if p is not None:
            g = 4.00 if p >= 94 else (3.92 if p >= 90 else (3.76 if p >= 85 else 3.45))
            return g, f"Chinese High School Average {p:g}% (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 9)

    if cur == "australia_atar":
        at = fnum("atarScore")
        if at is not None:
            if at >= 99.0: g = 4.00
            elif at >= 97.5: g = 3.95
            elif at >= 95.0: g = 3.87
            elif at >= 90.0: g = 3.72
            elif at >= 80.0: g = 3.45
            else: g = _clamp(2.4 + (at - 60.0) * 0.05, 1.8, 3.40)
            return round(g, 2), f"Australian ATAR {at:.2f} (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 8)

    if cur == "scale_10":
        s10 = fnum("score10")
        if s10 is not None:
            if s10 >= 9.5: g = 4.00
            elif s10 >= 9.0: g = 3.90
            elif s10 >= 8.5: g = 3.75
            elif s10 >= 8.0: g = 3.55
            else: g = _clamp(2.0 + (s10 - 6.0) * 0.75, 1.8, 3.50)
            return round(g, 2), f"10-Point Transcript {s10:g}/10 (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 8)

    if cur == "swiss_6":
        s6 = fnum("swissScore6")
        if s6 is not None:
            if s6 >= 5.5: g = 4.00
            elif s6 >= 5.2: g = 3.92
            elif s6 >= 4.8: g = 3.76
            elif s6 >= 4.0: g = 3.00 + (s6 - 4.0) * 0.90
            else: g = 2.20
            return round(g, 2), f"Swiss Matura {s6:g}/6.0 (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 9)

    if cur == "custom_any":
        sc = fnum("customScore")
        mx = fnum("customMax") or 100.0
        ps = fnum("customPass")
        top_d = fnum("customTopDecile")
        inv = bool(data.get("customInverted"))
        if sc is not None:
            if inv:
                if ps is not None and mx < ps:
                    high_best = mx
                    low_pass = ps
                elif ps is not None:
                    high_best = 1.0
                    low_pass = ps
                else:
                    high_best = 1.0
                    low_pass = mx if mx > 1.5 else 4.0
                top_cut = top_d if top_d is not None else (high_best + 0.16 * (low_pass - high_best))
                if sc <= high_best:
                    g = 4.00
                elif sc <= top_cut:
                    g = 3.93 + 0.07 * _clamp((top_cut - sc) / max(0.05, top_cut - high_best), 0.0, 1.0)
                elif sc <= low_pass:
                    g = 2.05 + 1.88 * ((low_pass - sc) / max(0.1, low_pass - top_cut))
                else:
                    g = 1.85
            else:
                pass_mark = ps if ps is not None else 0.60 * mx
                top_cut = top_d if top_d is not None else (pass_mark + 0.82 * (mx - pass_mark))
                if sc >= top_cut:
                    g = 3.93 + 0.07 * _clamp((sc - top_cut) / max(0.05, mx - top_cut), 0.0, 1.0)
                elif sc >= pass_mark:
                    g = 2.10 + 1.83 * ((sc - pass_mark) / max(0.1, top_cut - pass_mark))
                else:
                    g = 1.85
            return round(_clamp(g, 1.8, 4.0), 2), f"Custom Scale {sc:g} (concorded to {g:.2f})", int(rigor_in if rigor_in is not None else 8)

    # Cross-field fallback if user switched curriculum dropdown without clearing another grade field
    for fallback_cur, key in (
        ("us_4_0", "gpaUw"),
        ("ib_diploma", "ibScore"),
        ("uk_alevel", "alevelGrades"),
        ("us_100", "percentGrade"),
        ("french_bac", "bacScore20"),
        ("german_abitur", "abiturScore"),
        ("australia_atar", "atarScore"),
        ("scale_10", "score10"),
    ):
        if data.get(key) not in (None, ""):
            return concord_to_gpa4(fallback_cur, data)

    return 3.85, "Default 3.85/4.00 baseline (enter your high school grades to personalize)", int(rigor_in if rigor_in is not None else 8)


def extract_any_curriculum_from_text(text: str) -> dict[str, Any]:
    """Extract curriculum type and native grade + 4.0 concorded GPA from free text."""
    blob = text or ""
    # 1. German Abitur
    ab_m = re.search(r"\bAbitur\s*[:=\-]?\s*([1-3]\.\d|4\.0)\b|\b([1-2]\.\d)\s*Abitur\b", blob, re.I)
    if ab_m:
        ab = float(ab_m.group(1) or ab_m.group(2))
        g, basis, _ = concord_to_gpa4("german_abitur", {"abiturScore": ab})
        return {"curriculum": "german_abitur", "gpa_concorded": g, "native_summary": basis}

    # 2. French Baccalaureat (/20)
    bac_m = re.search(r"\b(?:Bac(?:calaureat|calauréat)?|Moyenne)[^\n\d]{0,18}(1\d(?:\.\d{1,2})?|20(?:\.0)?)\s*/\s*20\b", blob, re.I)
    if bac_m:
        b20 = float(bac_m.group(1))
        g, basis, _ = concord_to_gpa4("french_bac", {"bacScore20": b20})
        return {"curriculum": "french_bac", "gpa_concorded": g, "native_summary": basis}

    # 3. Australian ATAR
    at_m = re.search(r"\bATAR\s*[:=\-]?\s*(9\d(?:\.\d{1,2})?|8\d(?:\.\d{1,2})?)\b|\b(9\d\.\d{2})\s*ATAR\b", blob, re.I)
    if at_m:
        at = float(at_m.group(1) or at_m.group(2))
        g, basis, _ = concord_to_gpa4("australia_atar", {"atarScore": at})
        return {"curriculum": "australia_atar", "gpa_concorded": g, "native_summary": basis}

    # 4. UK / GCE A-Levels
    al_m = re.search(r"\b(?:A[\s\-]?Levels?|Predicted\s+Grades?)\s*[:=\-]\s*([1-5]?\s*A\*[A\*ABCDE,\s/]{1,20}|[ABC]{3,4})\b|\b([345]\s*A\*s?|[A\*]{2,4}[AB]?)\s*(?:at\s+)?A[\s\-]?Level", blob, re.I)
    if al_m:
        astr = (al_m.group(1) or al_m.group(2)).strip()
        g, _ = parse_alevel_string(astr)
        if g:
            return {"curriculum": "uk_alevel", "gpa_concorded": g, "native_summary": f"A-Levels {astr.upper()}"}

    # 5. Indian CBSE / ISC / ICSE
    if re.search(r"\b(CBSE|CISCE|ISC|ICSE|State\s+Board)\b", blob, re.I):
        pcts = [float(x) for x in re.findall(r"\b(8\d(?:\.\d)?|9\d(?:\.\d)?)\s*%", blob)]
        if pcts:
            avg_p = sum(pcts[:3]) / len(pcts[:3])
            g, basis, _ = concord_to_gpa4("india_board", {"india12Pct": avg_p})
            return {"curriculum": "india_board", "gpa_concorded": g, "native_summary": basis}

    # 6. IB Diploma (/45 or /42)
    ib_m = re.search(r"\bIB(?:DP|\s+Predicted|\s+Score|\s+Diploma)?\s*[:=\-]?\s*([234]\d)\s*/\s*(45|42)\b|\b([34]\d)\s*/\s*(45|42)\s*IB\b", blob, re.I)
    if ib_m:
        sc = float(ib_m.group(1) or ib_m.group(3))
        mx = int(ib_m.group(2) or ib_m.group(4))
        g, basis, _ = concord_to_gpa4("ib_diploma", {"ibScore": sc, "ibMaxScale": mx})
        return {"curriculum": "ib_diploma", "gpa_concorded": g, "native_summary": basis}

    # 7. Standard U.S. 4.0 GPA
    uw_m = re.search(r"(?:UW|Unweighted)[^\n\d]{0,16}([23]\.\d{1,3}|4\.0{0,3})\b|\b([23]\.\d{1,2}|4\.0{1,2})\s*(?:/\s*4\.0+)?\s*(?:UW|unweighted)", blob, re.I)
    if uw_m:
        g = float(uw_m.group(1) or uw_m.group(2))
        if g <= 4.0:
            return {"curriculum": "us_4_0", "gpa_concorded": g, "native_summary": f"U.S. UW GPA {g:.2f}/4.00"}

    # 8. 100-Point / Canadian %
    p100_m = re.search(r"\b(8\d(?:\.\d{1,2})?|9\d(?:\.\d{1,2})?|100)\s*(?:/\s*100\b|%\s*(?:UW|unweighted|average|avg|OSSD|Ontario))", blob, re.I)
    if p100_m:
        p = float(p100_m.group(1))
        cur = "canada_pct" if re.search(r"\b(Ontario|OSSD|Canada|BC|Alberta)\b", blob, re.I) else "us_100"
        g, basis, _ = concord_to_gpa4(cur, {"percentGrade": p})
        return {"curriculum": cur, "gpa_concorded": g, "native_summary": basis}

    # 9. Quebec CEGEP R-Score
    cegep_m = re.search(r"\b(?:R[\s\-]?Score|Cote\s+R)\s*[:=\-]?\s*([23]\d(?:\.\d{1,2})?)\b", blob, re.I)
    if cegep_m:
        rsc = float(cegep_m.group(1))
        g, basis, _ = concord_to_gpa4("canada_pct", {"cegepRScore": rsc})
        return {"curriculum": "canada_pct", "gpa_concorded": g, "native_summary": basis}

    # 10. Swiss Matura (/6)
    sw_m = re.search(r"\bMatura[^\n\d]{0,14}([45]\.\d{1,2}|6\.0)\b|\b([45]\.\d{1,2}|6\.0)\s*/\s*6(?:\.0)?\b", blob, re.I)
    if sw_m:
        s6 = float(sw_m.group(1) or sw_m.group(2))
        g, basis, _ = concord_to_gpa4("swiss_6", {"swissScore6": s6})
        return {"curriculum": "swiss_6", "gpa_concorded": g, "native_summary": basis}

    # 11. Chinese Gaokao (/750)
    gk_m = re.search(r"\bGaokao[^\n\d]{0,14}([4567]\d{2})\s*(?:/\s*(750))?\b", blob, re.I)
    if gk_m:
        gk = float(gk_m.group(1))
        g, basis, _ = concord_to_gpa4("china_gaokao", {"gaokaoScore": gk, "gaokaoMax": 750})
        return {"curriculum": "china_gaokao", "gpa_concorded": g, "native_summary": basis}

    # 12. U.S. Non-4.0 Unweighted Scale (e.g. 4.85/5.0 UW, 5.8/6.0 UW, 11.5/12.0)
    us_c = re.search(r"\b(\d{1,2}\.\d{1,2})\s*/\s*(4\.33|4\.3|5\.0|6\.0|12\.0)\s*(?:UW|unweighted)?\b", blob, re.I)
    if us_c:
        sc_v, mx_v = float(us_c.group(1)), float(us_c.group(2))
        if sc_v <= mx_v:
            g, basis, _ = concord_to_gpa4("us_custom_scale", {"customScore": sc_v, "customMax": mx_v})
            return {"curriculum": "us_custom_scale", "gpa_concorded": g, "native_summary": basis}

    # 13. 10-Point scale
    s10_m = re.search(r"\b([789]\.\d{1,2}|10\.0)\s*/\s*10(?:\.0)?\b", blob)
    if s10_m:
        s10 = float(s10_m.group(1))
        g, basis, _ = concord_to_gpa4("scale_10", {"score10": s10})
        return {"curriculum": "scale_10", "gpa_concorded": g, "native_summary": basis}

    return {"curriculum": "us_4_0", "gpa_concorded": None, "native_summary": None}
