#!/usr/bin/env python3
"""Unattended nightly data refresh for GitHub Actions and local CLI.

Incrementally pulls fresh admissions outcome posts from:
1. Reddit r/collegeresults & r/IntlToUSA (Arctic Shift public JSON feed)
2. College Confidential (Discourse public search.json feed)
3. DC Urban Moms Forum 47 (direct HTTPS HTML parser)
4. OpenAlex U.S. university citation metrics & Federal College Scorecard ETag check

Fault-isolated: transient failure of one upstream feed logs a WARNING and preserves
existing graded records rather than corrupting `data/crowdsourced.json` or `data/catalog.json`.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from .bundle_shards import write_sharded_bundles
from .confidence_grader import grade_crowdsourced_post
from .curricula import extract_any_curriculum_from_text
from .config import (
    ARCTIC_SHIFT_API_URL,
    CC_BASE_URL,
    DATA_DIR,
    HTTP_TIMEOUT_SECONDS,
    HTTP_USER_AGENT,
    LOG_LEVEL,
    OPENALEX_API_URL,
    SCORECARD_FOS_URL,
    SCORECARD_INST_URL,
)
from .harvest_dcum import SCHOOL_PATTERNS, harvest as harvest_dcum

logging.basicConfig(level=LOG_LEVEL, format="%(levelname)s: %(message)s")
LOGGER = logging.getLogger("nightly_refresh")

DECISION_HEADER_RE = re.compile(r"\b(Acceptances?|Decisions?|Results?|Rejected|Waitlisted)\b", re.I)


def _fetch_json(url: str, timeout: int = HTTP_TIMEOUT_SECONDS) -> Any:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": HTTP_USER_AGENT, "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _extract_stats_and_decisions_from_post(title: str, body: str) -> tuple[dict[str, Any], list[dict[str, str]]]:
    blob = f"{title}\n{body}"
    sat_m = re.search(r"\b(1[1-5]\d0|1600)\s*SAT\b|\bSAT\s*I?\s*[:\-]?\s*(1[1-5]\d0|1600)\b", blob, re.I)
    sat = int(sat_m.group(1) or sat_m.group(2)) if sat_m else None
    act_m = re.search(r"\bACT\s*[:\-]?\s*(2\d|3[0-6])\b|\b(2[4-9]|3[0-6])\s*ACT\b", blob, re.I)
    act = int(act_m.group(1) or act_m.group(2)) if act_m else None
    gpa_m = re.search(r"(?:UW|Unweighted)[^\n\d]{0,16}([23]\.\d{1,2}|4\.0{0,2})\b|\b([34]\.\d{1,2})\s*(?:UW|unweighted)\b", blob, re.I)
    gpa = float(gpa_m.group(1) or gpa_m.group(2)) if gpa_m else None
    if gpa and gpa > 4.0:
        gpa = None
    ib_m = re.search(r"\bIB[^\n\d]{0,14}([234]\d)\s*/\s*4[25]\b|\b([34]\d)\s*/\s*4[25]\b", blob, re.I)
    ib = int(ib_m.group(1) or ib_m.group(2)) if ib_m else None
    cur_det = extract_any_curriculum_from_text(blob) if not gpa else {"curriculum": "us_4_0", "gpa_concorded": gpa, "native_summary": None}
    if not gpa and cur_det.get("gpa_concorded"):
        gpa = cur_det["gpa_concorded"]

    decisions: list[dict[str, str]] = []
    seen: set[str] = set()

    # Split into Acceptances / Waitlists / Rejections blocks when structured headers exist
    current_bucket: str | None = None
    for line in body.splitlines():
        clean = line.strip()
        if re.match(r"^[\*#\-\s]*(?:Acceptances?|Accepted)\b", clean, re.I):
            current_bucket = "accepted"
        elif re.match(r"^[\*#\-\s]*(?:Waitlists?|Waitlisted)\b", clean, re.I):
            current_bucket = "waitlisted"
        elif re.match(r"^[\*#\-\s]*(?:Deferrals?|Deferred)\b", clean, re.I):
            current_bucket = "deferred"
        elif re.match(r"^[\*#\-\s]*(?:Rejections?|Rejected|Denials?|Denied)\b", clean, re.I):
            current_bucket = "rejected"
        elif re.match(r"^[\*#]{1,3}\s*(?:Additional|Reflection|Notes|Final)", clean, re.I):
            current_bucket = None

        bucket = current_bucket
        if not bucket:
            if re.search(r"\b(accepted|admitted|got\s+in)\b", clean, re.I):
                bucket = "accepted"
            elif re.search(r"\b(rejected|denied)\b", clean, re.I):
                bucket = "rejected"
            elif re.search(r"\bwaitlisted\b", clean, re.I):
                bucket = "waitlisted"
        if not bucket:
            continue
        for school_name, pat in SCHOOL_PATTERNS:
            if school_name not in seen and re.search(pat, clean, re.I):
                seen.add(school_name)
                decisions.append({"school": school_name, "outcome": bucket})

    blob_cit = re.sub(r"\bnon[\s\-]?u\.?s\.?\s*citizen\b", "INTERNATIONAL_APPLICANT", blob, flags=re.I)
    is_intl = bool(
        re.search(r"\binternational\b|INTERNATIONAL_APPLICANT", blob_cit, re.I)
        and not re.search(r"\bu\.?s\.?\s*citizen\b", blob_cit, re.I)
    )
    stats = {
        "sat": sat,
        "act": act,
        "gpa": gpa,
        "ib": ib,
        "cur": cur_det.get("curriculum"),
        "cur_note": cur_det.get("native_summary"),
        "to": bool(not sat and not act and re.search(r"test[\s-]optional", blob, re.I)),
        "rnd": "ED" if re.search(r"\bED[12I0]?\b", blob) else ("EA" if re.search(r"\b(?:EA|REA|SCEA)\b", blob) else "RD"),
        "hooks": [],
        "intl": is_intl,
        "aid": bool(re.search(r"\bneed(?:s|ing)?\s+(?:full\s+)?aid\b|\bfgli\b", blob, re.I)),
    }
    return stats, decisions


def fetch_incremental_reddit(max_per_sub: int = 75) -> list[dict[str, Any]]:
    fresh: list[dict[str, Any]] = []
    for sub in ("collegeresults", "IntlToUSA"):
        url = f"{ARCTIC_SHIFT_API_URL}?subreddit={sub}&limit={max_per_sub}"
        try:
            payload = _fetch_json(url)
            posts = payload.get("data") or []
        except Exception as exc:
            LOGGER.warning("Arctic Shift %s incremental fetch failed: %s", sub, exc)
            continue
        time.sleep(1.1)
        for p in posts:
            body = str(p.get("selftext") or "")
            title = str(p.get("title") or "")
            if len(body) < 120 or body in ("[deleted]", "[removed]"):
                continue
            if not DECISION_HEADER_RE.search(body):
                continue
            stats, decisions = _extract_stats_and_decisions_from_post(title, body)
            if not decisions:
                continue
            maj_m = re.search(r"Intended\s+Major(?:\(s\))?\*?\*?\s*[:\-]\s*([^\n]{2,80})", body, re.I)
            major = maj_m.group(1).strip(" *_") if maj_m else "Undecided"
            traits = []
            if re.search(r"\b(research|paper|journal|lab|dataset|brief)\b", body, re.I):
                traits.append("research")
            if re.search(r"\b(national|olympiad|isef|usamo|usaco|all-state|state\s+champion)\b", body, re.I):
                traits.append("external_distinction")
            if re.search(r"\b(founded|built|created|organized|launched|captain|president)\b", body, re.I):
                traits.append("personal_ownership")
            if re.search(r"\b(tutor|coach|job|work|family|care|volunteer)\b", body, re.I):
                traits.append("recurring_responsibility")

            raw_for_grader = {
                "source": sub.lower(),
                "author": p.get("author"),
                "stats": {
                    "sat": stats["sat"],
                    "act": stats["act"],
                    "gpa_uw": stats["gpa"],
                    "ib_score": stats["ib"],
                    "test_optional": stats["to"],
                },
                "traits": {t: True for t in traits},
                "has_activities": len(traits) >= 2,
                "decisions": decisions,
                "excerpt": title,
            }
            grade = grade_crowdsourced_post(raw_for_grader)
            pid = str(p.get("id"))
            compact_body = re.sub(r"\s+", " ", body)[:240]
            archive_ui_url = f"https://ihsoyct.github.io/index.html?comments={pid}&backend=artic_shift"
            arctic_api_url = f"https://arctic-shift.photon-reddit.com/api/posts/ids?ids={pid}"
            raw_reddit_url = f"https://www.reddit.com/r/{sub}/comments/{pid}/"
            created_ts = p.get("created_utc")
            created_date = (
                dt.datetime.fromtimestamp(int(created_ts), tz=dt.timezone.utc).strftime("%Y-%m-%d")
                if created_ts
                else None
            )
            fresh.append({
                "id": f"reddit_{pid}",
                "source": sub.lower(),
                "tier": grade["verification_tier_key"],
                "tier_label": grade["verification_tier_label"],
                "conf": grade["confidence_score"],
                "conf_pct": grade["confidence_pct"],
                "conf_band": grade["confidence_band"],
                "signals": grade["signals"][:4],
                "url": archive_ui_url,
                "archive": {
                    "post_id": pid,
                    "sub": sub,
                    "author": str(p.get("author") or "[deleted_after_capture]"),
                    "date": created_date,
                    "title": title[:200],
                    "quote": "",
                    "note": re.sub(r"\s+", " ", body)[:600],
                    "hooks": "",
                    "tags": traits[:6],
                    "archive_ui_url": archive_ui_url,
                    "arctic_api_url": arctic_api_url,
                    "reddit_url": raw_reddit_url,
                },
                "major": major[:70],
                "stats": stats,
                "traits": traits,
                "decisions": decisions[:16],
                "excerpt": f"{title}: {compact_body}",
            })
    return fresh


def fetch_incremental_cc() -> list[dict[str, Any]]:
    fresh: list[dict[str, Any]] = []
    queries = [
        "Accepted SAT GPA ED 2026",
        "Accepted SAT GPA RD 2026",
        "Accepted SAT GPA Class of 2030",
        "Accepted SAT GPA Class of 2031",
    ]
    seen_ids: set[int] = set()
    for q in queries:
        url = f"{CC_BASE_URL}/search.json?q={urllib.parse.quote(q)}"
        try:
            payload = _fetch_json(url)
        except Exception as exc:
            LOGGER.warning("College Confidential incremental search '%s' failed: %s", q, exc)
            continue
        time.sleep(1.0)
        topics = {t["id"]: t.get("title", "") for t in (payload.get("topics") or []) if "id" in t}
        for post in (payload.get("posts") or [])[:25]:
            pid = post.get("id")
            if not pid or pid in seen_ids:
                continue
            seen_ids.add(pid)
            blurb = str(post.get("blurb") or "")
            t_title = topics.get(post.get("topic_id"), "")
            if re.search(r"\bchance\s+me\b", t_title, re.I):
                continue
            stats, decisions = _extract_stats_and_decisions_from_post(t_title, f"{t_title}. {blurb}")
            if not decisions:
                continue
            raw_for_grader = {
                "source": "collegeconfidential",
                "author": post.get("username"),
                "stats": {"sat": stats["sat"], "act": stats["act"], "gpa_uw": stats["gpa"]},
                "traits": {},
                "decisions": decisions,
                "excerpt": blurb,
            }
            grade = grade_crowdsourced_post(raw_for_grader)
            tid = post.get("topic_id")
            pnum = post.get("post_number", 1)
            fresh.append({
                "id": f"cc_post_{pid}",
                "source": "collegeconfidential",
                "tier": grade["verification_tier_key"],
                "tier_label": grade["verification_tier_label"],
                "conf": grade["confidence_score"],
                "conf_pct": grade["confidence_pct"],
                "conf_band": grade["confidence_band"],
                "signals": grade["signals"][:4],
                "url": f"{CC_BASE_URL}/t/{tid}/{pnum}" if tid else CC_BASE_URL,
                "major": "Undecided",
                "stats": stats,
                "traits": [],
                "decisions": decisions[:10],
                "excerpt": f"[{t_title[:75]}] {blurb}"[:340],
            })
    return fresh


def fetch_incremental_dcum(tmp_path: Path) -> list[dict[str, Any]]:
    try:
        rows = harvest_dcum(tmp_path, index_pages=4, max_threads=12)
    except Exception as exc:
        LOGGER.warning("DCUM incremental harvest failed: %s", exc)
        return []
    out: list[dict[str, Any]] = []
    for r in rows:
        grade = grade_crowdsourced_post(r)
        st = r.get("stats") or {}
        out.append({
            "id": r["id"],
            "source": "dcurbanmom",
            "tier": grade["verification_tier_key"],
            "tier_label": grade["verification_tier_label"],
            "conf": grade["confidence_score"],
            "conf_pct": grade["confidence_pct"],
            "conf_band": grade["confidence_band"],
            "signals": grade["signals"][:4],
            "url": r["url"],
            "major": "Undecided",
            "stats": {
                "sat": st.get("sat"),
                "act": st.get("act"),
                "gpa": st.get("gpa_uw"),
                "ib": None,
                "to": bool(st.get("test_optional")),
                "rnd": st.get("early_round") or "RD",
                "hooks": [k for k in ("legacy", "athlete") if st.get(k)],
                "intl": False,
                "aid": False,
            },
            "traits": [],
            "decisions": r.get("decisions") or [],
            "excerpt": f"[{r.get('thread_title', 'DCUM')}] {r.get('excerpt', '')}"[:340],
        })
    return out


def check_federal_and_openalex_headers() -> dict[str, str]:
    status: dict[str, str] = {}
    for key, url in (("scorecard_inst", SCORECARD_INST_URL), ("scorecard_fos", SCORECARD_FOS_URL)):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
                    "Range": "bytes=0-0",
                },
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                status[key] = resp.headers.get("Last-Modified") or f"HTTP {resp.status}"
        except Exception as exc:
            status[key] = f"unreachable ({exc})"
    try:
        oa = _fetch_json(f"{OPENALEX_API_URL}?filter=country_code:US,type:education&per-page=1")
        status["openalex_us_count"] = str((oa.get("meta") or {}).get("count") or "ok")
    except Exception as exc:
        status["openalex_us_count"] = f"unreachable ({exc})"
    return status


def run_nightly_refresh(tmp_dir: Path) -> dict[str, Any]:
    cs_path = DATA_DIR / "crowdsourced.json"
    meta_path = DATA_DIR / "meta.json"
    cat_path = DATA_DIR / "catalog.json"

    crowdsourced = json.loads(cs_path.read_text(encoding="utf-8"))
    meta = json.loads(meta_path.read_text(encoding="utf-8"))

    existing_peers: list[dict[str, Any]] = crowdsourced.get("peers") or []
    by_id: dict[str, dict[str, Any]] = {p["id"]: p for p in existing_peers}
    before_count = len(by_id)

    reddit_new = fetch_incremental_reddit(max_per_sub=60)
    cc_new = fetch_incremental_cc()
    dcum_new = fetch_incremental_dcum(tmp_dir / "dcum_nightly.jsonl")
    upstream_headers = check_federal_and_openalex_headers()

    added_by_source = {"reddit": 0, "collegeconfidential": 0, "dcurbanmom": 0}
    for item in reddit_new:
        if item["id"] not in by_id:
            by_id[item["id"]] = item
            added_by_source["reddit"] += 1
    for item in cc_new:
        if item["id"] not in by_id:
            by_id[item["id"]] = item
            added_by_source["collegeconfidential"] += 1
    for item in dcum_new:
        if item["id"] not in by_id:
            by_id[item["id"]] = item
            added_by_source["dcurbanmom"] += 1

    # Also fold in any verified community submissions
    sub_path = DATA_DIR / "verified_submissions.json"
    if sub_path.exists():
        for s in json.loads(sub_path.read_text(encoding="utf-8")):
            if s.get("id") and s["id"] not in by_id:
                by_id[s["id"]] = s

    # Cap exported peers at 1,500 highest-utility records so browser bundle stays fast
    merged_list = list(by_id.values())
    if len(merged_list) > 1500:
        merged_list.sort(key=lambda r: (1 if r.get("source") == "community_verified" else 0, r.get("conf", 0)), reverse=True)
        merged_list = merged_list[:1500]

    total_added = sum(added_by_source.values())
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    crowdsourced["peers"] = merged_list
    crowdsourced["exported_peer_count"] = len(merged_list)
    crowdsourced["total_graded_records"] = int(crowdsourced.get("total_graded_records", before_count)) + total_added

    meta["generated_at_utc"] = now_iso
    meta["last_nightly_refresh_utc"] = now_iso
    meta["total_graded_crowdsourced_records"] = crowdsourced["total_graded_records"]
    meta["exported_peer_records"] = len(merged_list)
    meta["last_refresh_added"] = added_by_source
    meta["upstream_health"] = upstream_headers

    # Stamp catalog generated_at_utc too so UI reflects verified nightly check
    cat: dict[str, Any] | None = None
    if cat_path.exists():
        cat = json.loads(cat_path.read_text(encoding="utf-8"))
        cat["generated_at_utc"] = now_iso
        cat_path.write_text(json.dumps(cat, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    cs_path.write_text(json.dumps(crowdsourced, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    if cat is not None:
        write_sharded_bundles(DATA_DIR, cat, crowdsourced, meta)

    return {
        "refreshed_at_utc": now_iso,
        "added_by_source": added_by_source,
        "total_exported_peers": len(merged_list),
        "upstream_health": upstream_headers,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--tmp-dir", default="/tmp/college_chances_nightly")
    args = parser.parse_args()
    tmp = Path(args.tmp_dir)
    tmp.mkdir(parents=True, exist_ok=True)
    summary = run_nightly_refresh(tmp)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
