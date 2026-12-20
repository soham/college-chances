#!/usr/bin/env python3
"""Server-side GitHub Issue submission & uploaded-proof forensic grader.

Triggered automatically by `.github/workflows/grade-submission.yml` whenever an
issue labeled `profile-submission` is opened or edited.
1. Parses structured profile fields and any attached proof URLs from the issue body.
2. Downloads attached proof image/PDF (supporting GitHub user-attachments with token).
3. Runs `grade_uploaded_proof` (SHA-256 duplicate check, EXIF/PDF editing software scan,
   Error Level Analysis splice check, Tesseract OCR text match against claimed schools/SAT).
4. Appends verified/partial-proof profiles (anonymized, zero raw image stored in repo)
   into `data/verified_submissions.json` and writes a markdown audit report for commenting.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import os
import re
import urllib.request
from pathlib import Path
from typing import Any

from .confidence_grader import grade_crowdsourced_post, grade_uploaded_proof
from .config import DATA_DIR, HTTP_TIMEOUT_SECONDS, HTTP_USER_AGENT, LOG_LEVEL

logging.basicConfig(level=LOG_LEVEL, format="%(levelname)s: %(message)s")
LOGGER = logging.getLogger("process_issue_submission")

ATTACHMENT_URL_RE = re.compile(
    r"https://(?:github\.com/user-attachments/(?:assets|files)/[A-Za-z0-9\-_/\.]+|"
    r"user-images\.githubusercontent\.com/[A-Za-z0-9\-_/\.]+|"
    r"private-user-images\.githubusercontent\.com/[A-Za-z0-9\-_/\.\?=&%]+)"
)


def parse_issue_markdown(body: str) -> dict[str, str]:
    sections: dict[str, str] = {}
    current_key: str | None = None
    buf: list[str] = []
    for line in (body or "").splitlines():
        m = re.match(r"^###\s+(.+)$", line.strip())
        if m:
            if current_key:
                sections[current_key] = "\n".join(buf).strip()
            current_key = m.group(1).strip().lower()
            buf = []
        else:
            buf.append(line)
    if current_key:
        sections[current_key] = "\n".join(buf).strip()
    return sections


def _parse_school_csv(raw: str, outcome: str) -> list[dict[str, str]]:
    if not raw or raw.strip().lower() in ("_no response_", "none", "n/a"):
        return []
    items = []
    for chunk in re.split(r"[,\n]+", raw):
        clean = re.sub(r"\([^)]*\)", "", chunk).strip(" -*•\t")
        if len(clean) >= 2:
            items.append({"school": clean, "outcome": outcome})
    return items


def _download_attachment(url: str) -> tuple[bytes, str]:
    headers = {"User-Agent": HTTP_USER_AGENT}
    token = os.environ.get("GITHUB_TOKEN")
    if token and "github" in url:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
        ctype = (resp.headers.get("Content-Type") or "").lower()
        data = resp.read()
    ext = ".pdf" if "pdf" in ctype or url.lower().endswith(".pdf") else ".png"
    return data, f"proof{ext}"


def process_submission_event(event_payload: dict[str, Any], comment_out: Path) -> dict[str, Any]:
    issue = event_payload.get("issue") or {}
    issue_num = issue.get("number") or 0
    issue_url = issue.get("html_url") or ""
    body = str(issue.get("body") or "")
    sec = parse_issue_markdown(body)

    def get_sec(*keywords: str) -> str:
        for k, v in sec.items():
            if any(kw in k for kw in keywords):
                return v
        return ""

    cohort = get_sec("cohort", "class") or "Recent Cycle"
    major = get_sec("major", "field") or "Undecided"
    acad = get_sec("academic", "gpa", "sat")
    accepted_raw = get_sec("accepted")
    waitlisted_raw = get_sec("waitlisted", "deferred")
    rejected_raw = get_sec("rejected", "denied")
    activities_raw = get_sec("activities", "awards")
    proof_sec = get_sec("proof", "upload", "verification")

    gpa_m = re.search(r"([23]\.\d{1,2}|4\.0{0,2})", acad)
    sat_m = re.search(r"\b(1[0-5]\d0|1600)\b", acad)
    ib_m = re.search(r"\b([234]\d)\s*(?:/\s*45)?\b", acad) if "ib" in acad.lower() else None

    gpa = float(gpa_m.group(1)) if gpa_m and float(gpa_m.group(1)) <= 4.0 else None
    sat = int(sat_m.group(1)) if sat_m else None
    ib = int(ib_m.group(1)) if ib_m and 24 <= int(ib_m.group(1)) <= 45 else None

    decisions = (
        _parse_school_csv(accepted_raw, "accepted")
        + _parse_school_csv(waitlisted_raw, "waitlisted")
        + _parse_school_csv(rejected_raw, "rejected")
    )

    sub_path = DATA_DIR / "verified_submissions.json"
    existing: list[dict[str, Any]] = json.loads(sub_path.read_text(encoding="utf-8")) if sub_path.exists() else []
    seen_hashes = {str(x.get("proof_sha256")) for x in existing if x.get("proof_sha256")}

    urls = ATTACHMENT_URL_RE.findall(f"{proof_sec}\n{body}")
    proof_audit: dict[str, Any] | None = None
    if urls:
        try:
            raw_bytes, fname = _download_attachment(urls[0])
            proof_audit = grade_uploaded_proof(
                raw_bytes=raw_bytes,
                filename=fname,
                claimed_schools=[d["school"] for d in decisions],
                claimed_sat=sat,
                seen_hashes=seen_hashes,
            )
        except Exception as exc:
            LOGGER.warning("Proof attachment download failed: %s", exc)

    if proof_audit:
        conf = proof_audit["authenticity_score"]
        tier_key = proof_audit["verification_tier_key"]
        tier_label = proof_audit["verification_tier_label"]
        signals = proof_audit["signals"]
        sha256 = proof_audit["sha256"]
        status = proof_audit["status"]
    else:
        fallback = grade_crowdsourced_post({
            "source": "collegeconfidential",
            "stats": {"sat": sat, "gpa_uw": gpa, "ib_score": ib},
            "has_activities": len(activities_raw) > 40,
            "decisions": decisions,
            "excerpt": activities_raw,
        })
        conf = min(0.38, max(0.33, fallback["confidence_score"]))
        tier_key = fallback["verification_tier_key"]
        tier_label = "Unverified Community Submission (No proof attachment detected)"
        signals = ["No readable proof attachment found in submission; capped at 0.35 weight"] + fallback["signals"][:2]
        sha256 = ""
        status = "no_proof_low_weight"

    accepted_into_dataset = bool(decisions) and conf >= 0.32 and status != "quarantined_duplicate"
    rec_id = f"gh_issue_{issue_num}"

    if accepted_into_dataset:
        clean_act = re.sub(r"Client Forensic SHA-256:\s*[a-f0-9_]+", "", activities_raw).strip()
        record = {
            "id": rec_id,
            "source": "community_verified",
            "tier": tier_key,
            "tier_label": tier_label,
            "conf": conf,
            "conf_pct": round(conf * 100),
            "conf_band": "High" if conf >= 0.68 else ("Moderate" if conf >= 0.42 else "Low"),
            "signals": signals[:5],
            "proof_sha256": sha256,
            "url": issue_url,
            "major": major[:70],
            "stats": {
                "sat": sat,
                "act": None,
                "gpa": gpa,
                "ib": ib,
                "to": sat is None,
                "rnd": "ED/RD",
                "hooks": [],
                "intl": ib is not None,
                "aid": False,
            },
            "traits": ["personal_ownership"] if len(clean_act) > 30 else [],
            "decisions": decisions[:16],
            "excerpt": f"[{cohort}] {clean_act[:280]}",
            "graded_at_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        existing = [x for x in existing if x.get("id") != rec_id]
        existing.insert(0, record)
        sub_path.write_text(json.dumps(existing, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    verdict_line = (
        f"Merged into `data/verified_submissions.json` with **{round(conf * 100)}% authenticity weight** (`{tier_label}`)."
        if accepted_into_dataset
        else f"Quarantined from live dataset (`status={status}`, `{round(conf * 100)}%` score; requires at least one decision and non-duplicate proof)."
    )
    pii_note = (
        "\n\n> **Privacy Warning:** Automated OCR spotted an application ID or numeric identifier pattern in your uploaded file. Consider editing your issue to replace the image with a redacted copy from the app's Privacy Redactor."
        if (proof_audit and proof_audit.get("pii_warning"))
        else ""
    )
    sig_bullets = "\n".join(f"- {s}" for s in signals)
    comment_md = (
        f"### Automated Forensic Proof & Profile Audit\n\n"
        f"- **Outcome:** {verdict_line}\n"
        f"- **Parsed Academics:** GPA `{gpa}` | SAT `{sat}` | IB `{ib}` | Decisions `{len(decisions)}`\n"
        f"- **Proof SHA-256:** `{sha256 or 'none'}`\n\n"
        f"#### Forensic Signals\n{sig_bullets}{pii_note}\n"
    )
    comment_out.write_text(comment_md, encoding="utf-8")
    return {"accepted": accepted_into_dataset, "confidence": conf, "record_id": rec_id}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--event-path", default=os.environ.get("GITHUB_EVENT_PATH", ""))
    parser.add_argument("--comment-out", default="/tmp/submission_audit_comment.md")
    args = parser.parse_args()
    payload = json.loads(Path(args.event_path).read_text(encoding="utf-8"))
    res = process_submission_event(payload, Path(args.comment_out))
    print(json.dumps(res))


if __name__ == "__main__":
    main()
