"""Forensic correctness and proof-authenticity grading for admissions records.

Grades two classes of records:
1. Crowdsourced forum posts (Reddit r/collegeresults, r/IntlToUSA, College Confidential, DC Urban Moms).
2. Community profile submissions with uploaded proof images (.png/.jpg/.webp) or PDFs (.pdf).
"""

from __future__ import annotations

import hashlib
import io
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any

from .config import VERIFICATION_TIERS

EDITING_SOFTWARE_RE = re.compile(
    r"(photoshop|gimp|canva|figma|illustrator|inkscape|paint\.net|pixlr|"
    r"ilovepdf|sejda|pdfescape|smallpdf|foxit\s+phantom|nitro\s+pro|acrobat\s+pro)",
    re.IGNORECASE,
)

OFFICIAL_PORTAL_RE = re.compile(
    r"(technolutions|slate|college\s*board|international\s+baccalaureate|"
    r"common\s+application|act,\s*inc|quartz\s+pdfcontext|webkit|chromium)",
    re.IGNORECASE,
)

ADMIT_PHRASE_RE = re.compile(
    r"(congratulations|pleased\s+to\s+offer|offer\s+of\s+admission|"
    r"welcome\s+to\s+the\s+class|admitted\s+to|admission\s+decision)",
    re.IGNORECASE,
)

DENY_WAIT_PHRASE_RE = re.compile(
    r"(regret\s+to\s+inform|unable\s+to\s+offer|waiting\s+list|waitlist|deferred)",
    re.IGNORECASE,
)

HYPER_SELECTIVE_NAMES = {
    "Harvard University",
    "Princeton University",
    "Yale University",
    "Stanford University",
    "Massachusetts Institute of Technology",
    "California Institute of Technology",
    "Columbia University",
    "University of Chicago",
    "University of Pennsylvania",
    "Duke University",
    "Brown University",
    "Dartmouth College",
}


def confidence_band_label(score: float) -> str:
    if score >= 0.70:
        return "High (70%-95%)"
    if score >= 0.45:
        return "Moderate (45%-69%)"
    if score >= 0.25:
        return "Low (25%-44%)"
    return "Very Low (<25%)"


def grade_crowdsourced_post(record: dict[str, Any]) -> dict[str, Any]:
    """Assign verification_tier, confidence_score [0.05, 0.90], and audit signals."""
    source = (record.get("source") or "").lower()
    stats = record.get("stats") or {}
    traits = record.get("traits") or {}
    decisions = record.get("decisions") or []
    signals: list[str] = []

    if source in ("reddit_close_read", "collegeresults_verified_ledger"):
        tier_key = "tier_3a_reddit_structured"
        score = 0.42
        signals.append("Close-read single-applicant Reddit dossier (+0.42)")
    elif source in ("collegeresults", "intltousa", "reddit"):
        tier_key = "tier_3a_reddit_structured"
        score = 0.30
        author = str(record.get("author") or "")
        if author and author.lower() not in ("[deleted]", "none", "anonymous"):
            score += 0.05
            signals.append("Persistent Reddit author account (+0.35)")
        else:
            signals.append("Structured Reddit post with deleted handle (+0.30)")
    elif source in ("collegeconfidential", "cc"):
        tier_key = "tier_3b_cc_structured"
        score = 0.24
        signals.append("Named College Confidential decision report (+0.24)")
    elif source in ("community_verified",):
        tier_key = "tier_2a_proof_verified"
        score = float(record.get("proof_score") or 0.75)
        signals.append(f"Proof-backed community submission (+{score:.2f})")
    else:
        tier_key = "tier_3c_dcum_anonymous"
        score = 0.12
        signals.append("Shared 'Anonymous' parent forum handle (+0.12)")

    # Academic completeness across any high school curriculum
    sat = stats.get("sat")
    act = stats.get("act")
    gpa = stats.get("gpa_uw") if stats.get("gpa_uw") is not None else stats.get("gpa")
    ib = stats.get("ib_score") if stats.get("ib_score") is not None else stats.get("ib")
    has_other_cur = any(
        stats.get(k) not in (None, "")
        for k in ("curriculum_summary", "cur_note", "alevel_grades", "percent_grade", "bac_20", "abitur", "atar", "score_10", "custom_score")
    )
    if sat or act or stats.get("test_optional") or stats.get("to"):
        score += 0.10
        signals.append("Standardized test score or test-optional status disclosed (+0.10)")
    if gpa or ib or has_other_cur:
        score += 0.10
        signals.append("Secondary school transcript grade or curriculum score disclosed (+0.10)")

    # Activity / holistic detail
    trait_count = sum(1 for v in traits.values() if v is True or v == "Y")
    if trait_count >= 2 or record.get("has_activities"):
        score += 0.12
        signals.append("Specific extracurricular activities and distinctions documented (+0.12)")

    # Outcome counterfactual completeness
    outcomes = {d.get("outcome") for d in decisions}
    if "accepted" in outcomes and ("rejected" in outcomes or "waitlisted" in outcomes):
        score += 0.12
        signals.append("Discloses both offers and denials/waitlists, reducing bragging bias (+0.12)")
    elif len(decisions) >= 3:
        score += 0.07
        signals.append("Discloses 3+ college decisions (+0.07)")
    elif len(decisions) >= 1:
        score += 0.03

    # Forensic plausibility penalties
    if sat is not None:
        if sat < 600 or sat > 1600 or (sat % 10 != 0):
            score -= 0.30
            signals.append("Penalty: SAT score outside valid 10-point modern scale (-0.30)")
    if gpa is not None and (gpa < 1.5 or gpa > 4.0):
        score -= 0.25
        signals.append("Penalty: Unweighted 4.0-scale GPA outside valid range (-0.25)")
    if ib is not None and (ib < 20 or ib > 45):
        score -= 0.25
        signals.append("Penalty: IB score outside 45-point scale (-0.25)")
    abitur = stats.get("abitur")
    if abitur is not None and (float(abitur) < 0.7 or float(abitur) > 4.0):
        score -= 0.25
        signals.append("Penalty: German Abitur score outside 1.0-4.0 scale (-0.25)")
    bac_20 = stats.get("bac_20")
    if bac_20 is not None and (float(bac_20) <= 0 or float(bac_20) > 20.5):
        score -= 0.25
        signals.append("Penalty: French Baccalaureat score outside 20-point scale (-0.25)")
    atar = stats.get("atar")
    if atar is not None and (float(atar) < 30 or float(atar) > 99.95):
        score -= 0.25
        signals.append("Penalty: ATAR percentile outside 99.95 maximum (-0.25)")

    hyper_admits = [
        d for d in decisions
        if d.get("outcome") == "accepted" and d.get("school") in HYPER_SELECTIVE_NAMES
    ]
    has_hook = any(stats.get(k) for k in ("legacy", "athlete", "first_gen", "urm", "questbridge"))
    if len(hyper_admits) >= 3 and not has_hook:
        if (sat and sat < 1320) or (gpa and gpa < 3.45):
            score -= 0.38
            signals.append("Penalty: Unhooked multi-Ivy+ acceptance claim with low stats flagged as likely troll (-0.38)")

    excerpt_len = len(record.get("excerpt") or record.get("review_note") or "")
    if excerpt_len < 70 and source not in ("reddit_close_read",):
        score -= 0.05
        signals.append("Short excerpt with limited context (-0.05)")

    max_w = VERIFICATION_TIERS[tier_key]["max_weight"]
    final_score = round(max(0.05, min(max_w, score)), 3)

    return {
        "verification_tier_key": tier_key,
        "verification_tier_label": VERIFICATION_TIERS[tier_key]["label"],
        "confidence_score": final_score,
        "confidence_pct": round(final_score * 100),
        "confidence_band": confidence_band_label(final_score),
        "signals": signals,
    }


def _extract_pdf_forensics(raw_bytes: bytes) -> dict[str, Any]:
    info: dict[str, Any] = {"metadata_str": "", "extracted_text": "", "page_count": 0}
    try:
        from pypdf import PdfReader  # type: ignore

        reader = PdfReader(io.BytesIO(raw_bytes))
        info["page_count"] = len(reader.pages)
        meta = reader.metadata or {}
        info["metadata_str"] = " | ".join(f"{k}:{v}" for k, v in meta.items() if v)
        texts = []
        for page in reader.pages[:4]:
            texts.append(page.extract_text() or "")
        info["extracted_text"] = "\n".join(texts)
    except Exception:
        pass
    if not info["metadata_str"] or not info["extracted_text"].strip():
        latin = raw_bytes.decode("latin-1", errors="ignore")
        if not info["metadata_str"]:
            prod = re.findall(r"/(?:Producer|Creator)\s*\(([^)]{2,200})\)", latin)
            info["metadata_str"] = " | ".join(prod)
        if not info["extracted_text"].strip():
            ascii_chunks = re.findall(r"\(([A-Za-z0-9 ,.'\-:;!/]{4,2000})\)", latin)
            info["extracted_text"] = " ".join(ascii_chunks[:400])
    return info


def _extract_image_forensics(raw_bytes: bytes, suffix: str) -> dict[str, Any]:
    info: dict[str, Any] = {
        "width": 0,
        "height": 0,
        "metadata_str": "",
        "ela_anomaly_ratio": 0.0,
        "extracted_text": "",
    }
    try:
        from PIL import Image, ImageChops, ImageStat  # type: ignore

        img = Image.open(io.BytesIO(raw_bytes))
        info["width"], info["height"] = img.size
        meta_items = []
        for k, v in (img.info or {}).items():
            if isinstance(v, (str, int, float)):
                meta_items.append(f"{k}:{str(v)[:100]}")
        exif = img.getexif() if hasattr(img, "getexif") else {}
        for tag_id, val in (exif or {}).items():
            if isinstance(val, (str, bytes)):
                sval = val.decode("utf-8", errors="ignore") if isinstance(val, bytes) else val
                meta_items.append(f"exif_{tag_id}:{sval[:100]}")
        info["metadata_str"] = " | ".join(meta_items)

        # Error Level Analysis (ELA) splice check: compare 8x8 block high-error tail against median
        rgb = img.convert("RGB")
        buf = io.BytesIO()
        rgb.save(buf, "JPEG", quality=90)
        buf.seek(0)
        resaved = Image.open(buf).convert("RGB")
        diff = ImageChops.difference(rgb, resaved).convert("L")
        # Downsample to 32x32 grid to detect localized pasted regions vs uniform background
        grid = diff.resize((32, 32))
        px = list(grid.getdata())
        mean_err = sum(px) / max(1, len(px))
        max_err = max(px) if px else 0
        stat = ImageStat.Stat(diff)
        std_err = stat.stddev[0] if stat.stddev else 0.0
        # High max-to-mean ratio with high std indicates localized splice or pasted text box
        info["ela_anomaly_ratio"] = round((max_err / max(1.5, mean_err)) if std_err > 4.5 else 1.0, 2)
    except Exception:
        pass

    # Run tesseract OCR if available on system (e.g., GitHub Actions ubuntu runner)
    if shutil.which("tesseract"):
        try:
            tmp_suffix = suffix if suffix in (".png", ".jpg", ".jpeg", ".webp") else ".png"
            proc = subprocess.run(
                ["tesseract", "stdin", "stdout", "--psm", "6"],
                input=raw_bytes,
                capture_output=True,
                timeout=15,
                check=False,
            )
            if proc.returncode == 0:
                info["extracted_text"] = proc.stdout.decode("utf-8", errors="ignore")
        except Exception:
            pass
    return info


def grade_uploaded_proof(
    raw_bytes: bytes,
    filename: str,
    claimed_schools: list[str],
    claimed_sat: int | None = None,
    seen_hashes: set[str] | None = None,
) -> dict[str, Any]:
    """Forensically score an uploaded proof image or PDF in [0.0, 0.95]."""
    sha256 = hashlib.sha256(raw_bytes).hexdigest()
    suffix = Path(filename.lower()).suffix
    signals: list[str] = []
    score = 0.40

    if seen_hashes and sha256 in seen_hashes:
        return {
            "sha256": sha256,
            "authenticity_score": 0.05,
            "authenticity_pct": 5,
            "verification_tier_key": "tier_3c_dcum_anonymous",
            "status": "quarantined_duplicate",
            "signals": ["Duplicate file SHA-256 hash matches an already-submitted proof (-0.90)"],
            "pii_warning": False,
        }

    if len(raw_bytes) < 4096:
        score -= 0.25
        signals.append("File size under 4 KB is too small for an authentic portal screenshot or PDF (-0.25)")

    extracted_text = ""
    meta_str = ""

    if suffix == ".pdf" or raw_bytes[:4] == b"%PDF":
        pdf_info = _extract_pdf_forensics(raw_bytes)
        meta_str = pdf_info["metadata_str"]
        extracted_text = pdf_info["extracted_text"]
        if pdf_info["page_count"] >= 1:
            score += 0.10
            signals.append(f"Valid PDF structure ({pdf_info['page_count']} page(s)) (+0.10)")
    else:
        img_info = _extract_image_forensics(raw_bytes, suffix)
        meta_str = img_info["metadata_str"]
        extracted_text = img_info["extracted_text"]
        w, h = img_info["width"], img_info["height"]
        if w >= 600 and h >= 400 and (0.3 <= (w / max(1, h)) <= 3.5):
            score += 0.10
            signals.append(f"Full-context screenshot dimensions ({w}x{h}) (+0.10)")
        elif w > 0 and (w < 400 or h < 250 or (w / max(1, h)) > 5.0):
            score -= 0.22
            signals.append(f"Cropped strip or low-resolution image ({w}x{h}) lacks full portal context (-0.22)")

        if img_info["ela_anomaly_ratio"] > 6.5:
            score -= 0.25
            signals.append(
                f"Error Level Analysis detected localized recompression anomaly (ratio {img_info['ela_anomaly_ratio']}) consistent with pasted overlay (-0.25)"
            )
        elif w > 0:
            score += 0.08
            signals.append("Uniform compression grid across image blocks (+0.08)")

    if EDITING_SOFTWARE_RE.search(meta_str):
        score -= 0.35
        signals.append("Metadata contains image/PDF editing software signature (-0.35)")
    elif OFFICIAL_PORTAL_RE.search(meta_str):
        score += 0.18
        signals.append("Metadata matches official admissions portal or testing generator (+0.18)")

    if extracted_text.strip():
        matched_schools = [
            s for s in claimed_schools
            if any(tok.lower() in extracted_text.lower() for tok in s.split() if len(tok) > 4 and tok not in ("University", "College", "Institute", "State"))
        ]
        if matched_schools:
            score += 0.16
            signals.append(f"Extracted document text matches claimed institution ({matched_schools[0]}) (+0.16)")
        if ADMIT_PHRASE_RE.search(extracted_text) or DENY_WAIT_PHRASE_RE.search(extracted_text):
            score += 0.14
            signals.append("Extracted text contains official admissions decision phrasing (+0.14)")
        if claimed_sat and str(claimed_sat) in extracted_text:
            score += 0.10
            signals.append("Extracted text confirms claimed SAT score (+0.10)")

    # PII exposure check (SSN or phone or street address pattern)
    pii_warning = bool(
        re.search(r"\b\d{3}-\d{2}-\d{4}\b", extracted_text)
        or re.search(r"\b(?:Application|Reference|Student)\s*ID\s*[:#]?\s*\d{6,12}\b", extracted_text, re.I)
    )

    final_score = round(max(0.05, min(0.92, score)), 3)
    if final_score >= 0.68:
        tier_key = "tier_2a_proof_verified"
        status = "verified"
    elif final_score >= 0.42:
        tier_key = "tier_2b_proof_partial"
        status = "partial_proof"
    else:
        tier_key = "tier_3c_dcum_anonymous"
        status = "low_authenticity_quarantined"

    return {
        "sha256": sha256,
        "authenticity_score": final_score,
        "authenticity_pct": round(final_score * 100),
        "verification_tier_key": tier_key,
        "verification_tier_label": VERIFICATION_TIERS[tier_key]["label"],
        "status": status,
        "signals": signals,
        "pii_warning": pii_warning,
    }
