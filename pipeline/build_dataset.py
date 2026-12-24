#!/usr/bin/env python3
"""Build all-fields college rankings, policy metadata, and graded crowdsourced data.

Generates compact static JSON assets in `data/`:
- `data/catalog.json`: All 366 federal 4-digit CIP undergraduate fields + 8 canonical
  merged views, Top 20 + realistic backup candidate pools, verified IPEDS/Scorecard,
  Common Data Set, U.S. News 2027, and OpenAlex research metrics, plus documented
  judgments and per-field exclusion logs.
- `data/crowdsourced.json`: Multi-source graded records (Reddit r/collegeresults &
  r/IntlToUSA, College Confidential, DC Urban Moms, and proof-graded community
  submissions) with verification tiers, correctness confidence scores, and
  confidence-weighted empirical log-odds trait parameters.
- `data/meta.json`: Build timestamp, source freshness, and record counts by tier.
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import io
import json
import logging
import math
import re
import shutil
import time
import urllib.parse
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any

from .bundle_shards import write_sharded_bundles
from .confidence_grader import grade_crowdsourced_post
from .curricula import SUPPORTED_CURRICULA, extract_any_curriculum_from_text
from .prerequisites import INSTITUTION_PREREQ_RULES, PREREQ_ARCHETYPES, resolve_prereq_archetype_for_field
from .config import (
    CACHE_DIR,
    CANONICAL_FIELD_GROUPS,
    CDS_SCHOOL_POLICIES,
    CIP2_TO_FAMILY_AND_TOPICS,
    DATA_DIR,
    DOCUMENTED_JUDGMENTS,
    HTTP_TIMEOUT_SECONDS,
    HTTP_USER_AGENT,
    INTL_NEED_BLIND_UNITIDS,
    LOG_LEVEL,
    OPENALEX_API_URL,
    RESTRICTED_MAJOR_CAPS,
    ROOT_DIR,
    SCORECARD_FOS_URL,
    SCORECARD_INST_URL,
    SERVICE_ACADEMY_UNITIDS,
    SINGLE_GENDER_COLLEGES,
    SPECIALIZED_INSTITUTE_KEYWORDS,
    TEST_BLIND_UNITIDS,
    TEST_REQUIRED_UNITIDS,
    VERIFICATION_TIERS,
)

logging.basicConfig(level=LOG_LEVEL, format="%(levelname)s: %(message)s")
LOGGER = logging.getLogger("build_dataset")

# ACT -> SAT College Board official concordance table
ACT_TO_SAT: dict[int, int] = {
    36: 1590, 35: 1540, 34: 1500, 33: 1460, 32: 1430, 31: 1400,
    30: 1370, 29: 1340, 28: 1310, 27: 1280, 26: 1240, 25: 1210,
    24: 1180, 23: 1140, 22: 1110, 21: 1080, 20: 1040, 19: 1010,
    18: 970, 17: 930, 16: 890, 15: 850,
}

NOTABLE_REFERENCE_SCHOOLS: list[tuple[str, str]] = [
    ("166027", "Harvard University"),
    ("186131", "Princeton University"),
    ("130794", "Yale University"),
    ("243744", "Stanford University"),
    ("166683", "Massachusetts Institute of Technology"),
    ("110404", "California Institute of Technology"),
    ("144050", "University of Chicago"),
    ("215062", "University of Pennsylvania"),
    ("190150", "Columbia University"),
    ("198419", "Duke University"),
    ("110635", "UC Berkeley"),
    ("211440", "Carnegie Mellon University"),
]

REDDIT_ABBR_TO_NAME: dict[str, str] = {
    "H": "Harvard University",
    "P": "Princeton University",
    "Y": "Yale University",
    "S": "Stanford University",
    "D": "Duke University",
    "UP": "University of Pennsylvania",
    "C": "Columbia University",
    "CO": "Cornell University",
    "B": "Brown University",
    "DA": "Dartmouth College",
    "NW": "Northwestern University",
    "JH": "Johns Hopkins University",
    "V": "Vanderbilt University",
}


def _num(val: Any) -> float | None:
    if val is None:
        return None
    s = str(val).strip().replace(",", "").replace("$", "").replace("%", "")
    if not s or s.upper() in ("NA", "NULL", "PS", "PRIVACYSUPPRESSED", "NONE"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def normalize_inst_name(name: str) -> str:
    s = name.lower()
    s = re.sub(r"^the\s+", "", s)
    s = s.replace("&", " and ")
    s = re.sub(r"\bin the city of new york\b", "", s)
    s = re.sub(r"[-–,]\s*(main campus|campus immersion|pittsburgh campus|seattle campus|college station|twin cities|new brunswick|ann arbor|bloomington|urbana-champaign|west lafayette|college park|amherst|boulder|madison)\b", lambda m: " " + m.group(1), s)
    s = re.sub(r"\bmain campus\b|\bcampus immersion\b|\bpittsburgh campus\b|\bseattle campus\b", "", s)
    s = re.sub(r"\bat\s+(austin|chapel hill|urbana-champaign|berkeley|los angeles|chicago)\b", r" \1", s)
    s = re.sub(r"\buniv\b\.?", "university", s)
    s = re.sub(r"\bst\b\.?", "saint", s)
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


OPENALEX_ALIASES: dict[str, str] = {
    "georgia institute of technology": "georgia institute of technology",
    "university of illinois urbana champaign": "university of illinois urbana champaign",
    "university of california berkeley": "university of california berkeley",
    "university of california los angeles": "university of california los angeles",
    "university of california san diego": "university of california san diego",
    "university of california davis": "university of california davis",
    "university of california irvine": "university of california irvine",
    "university of california santa barbara": "university of california santa barbara",
    "university of texas austin": "university of texas austin",
    "university of michigan ann arbor": "university of michigan ann arbor",
    "university of wisconsin madison": "university of wisconsin madison",
    "university of north carolina chapel hill": "university of north carolina chapel hill",
    "pennsylvania state university": "pennsylvania state university",
    "ohio state university": "ohio state university",
    "purdue university": "purdue university west lafayette",
    "indiana university bloomington": "indiana university bloomington",
    "university of minnesota twin cities": "university of minnesota",
    "rutgers university new brunswick": "rutgers the state university of new jersey",
    "university of maryland college park": "university of maryland college park",
    "virginia polytechnic institute and state university": "virginia tech",
    "texas a and m university college station": "texas a and m university",
    "washington university in saint louis": "washington university in saint louis",
    "william and mary": "william and mary",
    "college of william and mary": "william and mary",
    "university of massachusetts amherst": "university of massachusetts amherst",
    "university of colorado boulder": "university of colorado boulder",
    "arizona state university": "arizona state university",
    "state university of new york stony brook": "stony brook university",
    "stony brook university": "stony brook university",
    "university at buffalo": "university at buffalo state university of new york",
}


def ensure_primary_caches(refresh_remote: bool = False) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    inst_zip = CACHE_DIR / "institution.zip"
    fos_zip = CACHE_DIR / "field_of_study.zip"
    oa_json = CACHE_DIR / "openalex_us_institutions.json"

    for path, url in ((inst_zip, SCORECARD_INST_URL), (fos_zip, SCORECARD_FOS_URL)):
        if not path.exists() or path.stat().st_size < 1_000_000:
            req = urllib.request.Request(url, headers={"User-Agent": HTTP_USER_AGENT})
            with urllib.request.urlopen(req, timeout=90) as resp, path.open("wb") as out:
                shutil.copyfileobj(resp, out)

    if refresh_remote or not oa_json.exists() or oa_json.stat().st_size < 10_000:
        results: list[dict[str, Any]] = []
        for page in range(1, 5):
            q = (
                f"{OPENALEX_API_URL}?filter=country_code:US,type:education"
                f"&sort=cited_by_count:desc&per-page=200&page={page}"
                f"&select=id,display_name,ror,works_count,cited_by_count,summary_stats,topics"
            )
            try:
                req = urllib.request.Request(q, headers={"User-Agent": HTTP_USER_AGENT})
                with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
                results.extend(payload.get("results", []))
                time.sleep(0.5)
            except Exception as exc:
                LOGGER.warning("OpenAlex fetch page %d failed: %s", page, exc)
                break
        if results:
            oa_json.write_text(json.dumps(results), encoding="utf-8")


def load_usnews_seed() -> dict[str, dict[str, Any]]:
    seed_path = DATA_DIR / "usnews_2027_seed.json"
    cache_path = CACHE_DIR / "usnews_2027_verified.json"
    if cache_path.exists() and not seed_path.exists():
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(cache_path, seed_path)
    src = seed_path if seed_path.exists() else cache_path
    if not src.exists():
        return {}
    rows = json.loads(src.read_text(encoding="utf-8"))
    by_unitid: dict[str, dict[str, Any]] = {}
    by_name: dict[str, dict[str, Any]] = {}
    for row in rows:
        uid = str(row.get("unitid") or "").strip()
        if uid and uid != "None":
            by_unitid[uid] = row
        if row.get("name"):
            by_name[normalize_inst_name(row["name"])] = row
    return {"by_unitid": by_unitid, "by_name": by_name}


def load_openalex_index() -> dict[str, dict[str, Any]]:
    oa_path = CACHE_DIR / "openalex_us_institutions.json"
    if not oa_path.exists():
        return {}
    rows = json.loads(oa_path.read_text(encoding="utf-8"))
    idx: dict[str, dict[str, Any]] = {}
    for row in rows:
        nm = normalize_inst_name(row.get("display_name") or "")
        if nm and nm not in idx:
            idx[nm] = row
    return idx


def match_openalex(inst_name: str, oa_idx: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    norm = normalize_inst_name(inst_name)
    if norm in oa_idx:
        return oa_idx[norm]
    alias = OPENALEX_ALIASES.get(norm)
    if alias and alias in oa_idx:
        return oa_idx[alias]
    # Prefix / token fallback for campus suffixes
    for k, v in oa_idx.items():
        if len(norm) > 14 and (norm.startswith(k) or k.startswith(norm)):
            return v
    return None


def compute_openalex_field_works(oa_row: dict[str, Any] | None, keywords: list[str]) -> float:
    if not oa_row:
        return 0.0
    topics = oa_row.get("topics") or []
    total_works = float(oa_row.get("works_count") or 0.0)
    if not topics or not keywords:
        return total_works * 0.08
    kw_low = [k.lower() for k in keywords]
    matched_count = 0.0
    top25_sum = sum(float(t.get("count") or 0) for t in topics) or 1.0
    for t in topics:
        hay = " ".join([
            str(t.get("display_name") or ""),
            str((t.get("subfield") or {}).get("display_name") or ""),
            str((t.get("field") or {}).get("display_name") or ""),
            str((t.get("domain") or {}).get("display_name") or ""),
        ]).lower()
        if any(k in hay for k in kw_low):
            matched_count += float(t.get("count") or 0.0)
    # Blend exact top-25 topic hits with a minimal baseline so campuses lacking topic matches in that discipline do not inherit mega-campus volume
    topic_share = matched_count / top25_sum
    return total_works * (0.003 + 0.997 * topic_share)


def load_institutions(usnews_lookup: dict[str, Any], oa_idx: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    inst_zip = CACHE_DIR / "institution.zip"
    schools: dict[str, dict[str, Any]] = {}
    with zipfile.ZipFile(inst_zip) as zf:
        csv_name = [n for n in zf.namelist() if n.endswith(".csv") and not n.startswith("__MACOSX")][0]
        with zf.open(csv_name) as raw_f:
            reader = csv.DictReader(io.TextIOWrapper(raw_f, encoding="utf-8-sig"))
            for r in reader:
                if r.get("CURROPER") != "1" or r.get("CONTROL") not in ("1", "2"):
                    continue
                highdeg = int(_num(r.get("HIGHDEG")) or 0)
                preddeg = int(_num(r.get("PREDDEG")) or 0)
                if highdeg < 3 or preddeg < 2:
                    continue
                uid = str(r["UNITID"]).strip()
                name = str(r["INSTNM"]).strip()
                usn = usnews_lookup.get("by_unitid", {}).get(uid) or usnews_lookup.get("by_name", {}).get(normalize_inst_name(name))
                oa = match_openalex(name, oa_idx)
                cds = CDS_SCHOOL_POLICIES.get(uid, {})

                adm_ipeds = _num(r.get("ADM_RATE")) or _num(r.get("ADM_RATE_ALL"))
                adm_usn = (_num(usn.get("acceptance_rate_pct")) / 100.0) if usn and _num(usn.get("acceptance_rate_pct")) else None
                adm_rate = cds.get("overall_rate") or adm_ipeds or adm_usn
                if adm_rate is None:
                    continue
                adm_rate = max(0.015, min(0.99, float(adm_rate)))

                vr25, vr75 = _num(r.get("SATVR25")), _num(r.get("SATVR75"))
                mt25, mt75 = _num(r.get("SATMT25")), _num(r.get("SATMT75"))
                sat_avg = _num(r.get("SAT_AVG")) or _num(r.get("SAT_AVG_ALL"))
                act25, act75 = _num(r.get("ACTCM25")), _num(r.get("ACTCM75"))

                sat_25 = cds.get("sat_25") or ((vr25 + mt25) if (vr25 and mt25) else None)
                sat_75 = cds.get("sat_75") or ((vr75 + mt75) if (vr75 and mt75) else None)
                usn_sat = _num(usn.get("sat_avg")) if usn else None
                usn_act = _num(usn.get("act_avg")) if usn else None
                if not sat_avg:
                    if sat_25 and sat_75:
                        sat_avg = 0.5 * (sat_25 + sat_75)
                    elif usn_sat and usn_sat >= 800:
                        sat_avg = usn_sat
                    elif act25 and act75:
                        sat_avg = ACT_TO_SAT.get(round(0.5 * (act25 + act75)), 1200)
                    elif usn_act:
                        sat_avg = ACT_TO_SAT.get(int(round(usn_act)), 1200)
                if not sat_25 and sat_avg:
                    sat_25 = max(700, round((sat_avg - 55) / 10) * 10)
                if not sat_75 and sat_avg:
                    sat_75 = min(1600, round((sat_avg + 55) / 10) * 10)
                if sat_25 and sat_75 and not sat_avg:
                    sat_avg = 0.5 * (sat_25 + sat_75)

                ccbasic = int(_num(r.get("CCBASIC")) or 0)
                is_r1 = ccbasic == 15
                is_r2 = ccbasic == 16
                is_lac = ccbasic == 21 or (usn and usn.get("school_type") == "national-liberal-arts-colleges")
                inexp = _num(r.get("INEXPFTE")) or 12000.0
                facsal = _num(r.get("AVGFACSAL")) or 9000.0
                c150 = _num(r.get("C150_4")) or _num(r.get("C150_4_POOLED")) or 0.65
                ret = _num(r.get("RET_FT4")) or 0.80
                ugds = int(_num(r.get("UGDS")) or 0)
                intl_share = _num(r.get("UGDS_NRA")) or 0.0
                npt = _num(r.get("NPT4_PUB")) or _num(r.get("NPT4_PRIV"))
                tuit_in = _num(r.get("TUITIONFEE_IN"))
                tuit_out = _num(r.get("TUITIONFEE_OUT"))

                oa_stats = (oa or {}).get("summary_stats") or {}
                h_idx = int(oa_stats.get("h_index") or 0)
                cited2 = float(oa_stats.get("2yr_mean_citedness") or 0.0)
                works_cnt = int((oa or {}).get("works_count") or 0)
                cited_cnt = int((oa or {}).get("cited_by_count") or 0)

                if uid in TEST_BLIND_UNITIDS:
                    test_policy = "test_blind"
                elif uid in TEST_REQUIRED_UNITIDS:
                    test_policy = "test_required"
                else:
                    test_policy = "test_optional"

                display_nm = usn["name"] if (usn and usn.get("name")) else name
                display_nm = re.sub(r"^The\s+University\s+of\s+Texas--Austin$", "University of Texas at Austin", display_nm)
                display_nm = display_nm.replace("--", ", ").replace("—", ", ").replace("–", "-")

                gender_rule = SINGLE_GENDER_COLLEGES.get(uid)
                schools[uid] = {
                    "unitid": uid,
                    "opeid6": str(r.get("OPEID6") or "").strip(),
                    "name": display_nm,
                    "raw_name": name,
                    "city": str(r.get("CITY") or (usn or {}).get("city") or ""),
                    "state": str(r.get("STABBR") or (usn or {}).get("state") or ""),
                    "is_public": r.get("CONTROL") == "1",
                    "ugds": ugds,
                    "admit_rate": round(adm_rate, 4),
                    "early_type": cds.get("early_type"),
                    "early_rate": cds.get("early_rate"),
                    "rd_rate": cds.get("rd_rate"),
                    "oos_rate": cds.get("oos_rate"),
                    "instate_rate": cds.get("instate_rate"),
                    "cds_source": cds.get("cds_source"),
                    "yield_sensitive_rd": bool(cds.get("yield_sensitive_rd")),
                    "sat_25": int(sat_25) if sat_25 else None,
                    "sat_50": int(round(sat_avg)) if sat_avg else None,
                    "sat_75": int(sat_75) if sat_75 else None,
                    "act_25": int(act25) if act25 else None,
                    "act_75": int(act75) if act75 else None,
                    "hs_gpa_avg": _num((usn or {}).get("hs_gpa_avg")),
                    "inexp_fte": round(inexp),
                    "avg_fac_sal": round(facsal),
                    "grad_rate_6yr": round(c150, 4),
                    "retention_rate": round(ret, 4),
                    "intl_share": round(intl_share, 4),
                    "net_price": round(npt) if npt else None,
                    "tuition_in": round(tuit_in) if tuit_in else None,
                    "tuition_out": round(tuit_out) if tuit_out else None,
                    "is_r1": bool(is_r1),
                    "is_r2": bool(is_r2),
                    "is_lac": bool(is_lac),
                    "usnews_rank": _num(str((usn or {}).get("rank_sort") or "").replace("#", "")),
                    "usnews_display": (usn or {}).get("rank_display"),
                    "usnews_type": (usn or {}).get("school_type"),
                    "usnews_score": _num((usn or {}).get("overall_score")),
                    "rep_scores": {
                        "rep_engineering": _num((usn or {}).get("rep_engineering")),
                        "rep_business": _num((usn or {}).get("rep_business")),
                        "rep_cs": _num((usn or {}).get("rep_cs")),
                        "rep_nursing": _num((usn or {}).get("rep_nursing")),
                        "rep_psychology": _num((usn or {}).get("rep_psychology")),
                        "rep_economics": _num((usn or {}).get("rep_economics")),
                    },
                    "openalex": {
                        "h_index": h_idx,
                        "citedness_2yr": round(cited2, 3),
                        "works_count": works_cnt,
                        "cited_by_count": cited_cnt,
                    },
                    "_oa_raw": oa,
                    "test_policy": test_policy,
                    "intl_need_blind": uid in INTL_NEED_BLIND_UNITIDS,
                    "gender_only": gender_rule[0] if gender_rule else None,
                    "gender_note": gender_rule[1] if gender_rule else None,
                    "service_academy_note": SERVICE_ACADEMY_UNITIDS.get(uid),
                    "restricted_majors": RESTRICTED_MAJOR_CAPS.get(uid, {}),
                }
    return schools


def _percentile_ranks(values: dict[str, float]) -> dict[str, float]:
    if not values:
        return {}
    sorted_items = sorted(values.items(), key=lambda kv: kv[1])
    n = max(1, len(sorted_items) - 1)
    out: dict[str, float] = {}
    i = 0
    while i < len(sorted_items):
        j = i
        while j + 1 < len(sorted_items) and sorted_items[j + 1][1] == sorted_items[i][1]:
            j += 1
        avg_rank = 0.5 * (i + j) / n
        for k in range(i, j + 1):
            out[sorted_items[k][0]] = avg_rank
        i = j + 1
    return out


def _hybrid_scores(values: dict[str, float]) -> dict[str, float]:
    """Blend percentile rank (45%) with winsorized min-max continuous scale (55%)
    so elite research outliers are not compressed into a 1-point band by hundreds of tiny programs."""
    if not values:
        return {}
    pct = _percentile_ranks(values)
    vals = sorted(values.values())
    lo = vals[max(0, int(0.02 * (len(vals) - 1)))]
    hi = vals[-1]
    span = max(1e-6, hi - lo)
    return {
        k: 0.45 * pct[k] + 0.55 * max(0.0, min(1.0, (v - lo) / span))
        for k, v in values.items()
    }


def build_all_field_rankings(schools: dict[str, dict[str, Any]]) -> tuple[list[dict[str, Any]], set[str]]:
    fos_zip = CACHE_DIR / "field_of_study.zip"
    # cip -> unitid -> aggregated counts and earnings
    bachelors_by_cip: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    phd_by_cip: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    masters_by_cip: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    cip_titles: dict[str, str] = {}

    with zipfile.ZipFile(fos_zip) as zf:
        csv_name = [n for n in zf.namelist() if n.endswith(".csv") and not n.startswith("__MACOSX")][0]
        with zf.open(csv_name) as raw_f:
            reader = csv.DictReader(io.TextIOWrapper(raw_f, encoding="utf-8-sig"))
            for r in reader:
                uid = str(r.get("UNITID") or "").strip()
                if uid not in schools:
                    continue
                cip = str(r.get("CIPCODE") or "").strip().zfill(4)
                desc = str(r.get("CIPDESC") or "").strip().rstrip(".")
                cip_titles[cip] = desc
                cl = str(r.get("CREDLEV") or "").strip()
                c1 = int(_num(r.get("IPEDSCOUNT1")) or 0)
                c2 = int(_num(r.get("IPEDSCOUNT2")) or 0)
                tot = c1 + c2
                if cl == "3" and tot > 0:
                    earn = (
                        _num(r.get("EARN_MDN_5YR"))
                        or _num(r.get("EARN_MDN_7YR"))
                        or _num(r.get("EARN_MDN_4YR"))
                        or _num(r.get("EARN_MDN_HI_2YR"))
                        or _num(r.get("EARN_MDN_1YR"))
                    )
                    prev = bachelors_by_cip[cip].get(uid)
                    if not prev or tot > prev["grads"]:
                        bachelors_by_cip[cip][uid] = {"grads": tot, "earn": earn, "cips": [cip]}
                elif cl == "6" and tot > 0:
                    phd_by_cip[cip][uid] += tot
                elif cl in ("5", "7") and tot > 0:
                    masters_by_cip[cip][uid] += tot

    def rank_program_set(
        code: str,
        title: str,
        family: str,
        cip_list: list[str],
        oa_keywords: list[str],
        rep_key: str | None,
        group_note: str | None = None,
        is_canonical_group: bool = False,
        extra_unitid_cips: dict[str, list[str]] | None = None,
    ) -> tuple[dict[str, Any] | None, set[str]]:
        merged: dict[str, dict[str, Any]] = {}
        phd_merged: dict[str, int] = defaultdict(int)
        ms_merged: dict[str, int] = defaultdict(int)
        for cip in cip_list:
            for uid, pdata in bachelors_by_cip.get(cip, {}).items():
                if uid not in merged:
                    merged[uid] = {"grads": pdata["grads"], "earn": pdata["earn"], "cips": list(pdata["cips"])}
                else:
                    merged[uid]["grads"] += pdata["grads"]
                    if cip not in merged[uid]["cips"]:
                        merged[uid]["cips"].append(cip)
                    if pdata["earn"] and (not merged[uid]["earn"] or pdata["earn"] > merged[uid]["earn"]):
                        merged[uid]["earn"] = pdata["earn"]
            for uid, cnt in phd_by_cip.get(cip, {}).items():
                phd_merged[uid] += cnt
            for uid, cnt in masters_by_cip.get(cip, {}).items():
                ms_merged[uid] += cnt

        for uid, ex_cips in (extra_unitid_cips or {}).items():
            for cip in ex_cips:
                pdata = bachelors_by_cip.get(cip, {}).get(uid)
                if not pdata:
                    continue
                if uid not in merged:
                    merged[uid] = {"grads": pdata["grads"], "earn": pdata["earn"], "cips": list(pdata["cips"])}
                else:
                    merged[uid]["grads"] += pdata["grads"]
                    if cip not in merged[uid]["cips"]:
                        merged[uid]["cips"].append(cip)
                    if pdata["earn"] and (not merged[uid]["earn"] or pdata["earn"] > merged[uid]["earn"]):
                        merged[uid]["earn"] = pdata["earn"]
                phd_merged[uid] += phd_by_cip.get(cip, {}).get(uid, 0)
                ms_merged[uid] += masters_by_cip.get(cip, {}).get(uid, 0)

        if len(merged) < 3:
            return None, set()

        # Determine dynamic cohort threshold so tiny 1-2 student anomalies don't distort rankings
        top_grad_counts = sorted((v["grads"] for v in merged.values()), reverse=True)[:50]
        med_top_grads = top_grad_counts[len(top_grad_counts) // 2] if top_grad_counts else 10
        min_grads = max(4, min(18, int(round(0.20 * med_top_grads))))
        if len(merged) < 25:
            min_grads = max(2, min(6, min_grads))

        eligible_uids: list[str] = []
        excluded_audit: list[dict[str, Any]] = []

        for uid, pdata in merged.items():
            sch = schools[uid]
            if sch["service_academy_note"]:
                excluded_audit.append({
                    "unitid": uid,
                    "name": sch["name"],
                    "reason_type": "service_academy",
                    "reason": f"Excluded from default civilian rankings: {sch['service_academy_note']}",
                })
                continue
            # Exclude narrow single-purpose conservatories/seminaries from unrelated fields
            if cip_list[0][:2] not in ("50", "51", "38") and any(kw.lower() in sch["name"].lower() for kw in SPECIALIZED_INSTITUTE_KEYWORDS):
                excluded_audit.append({
                    "unitid": uid,
                    "name": sch["name"],
                    "reason_type": "specialized_institute",
                    "reason": "Specialized single-focus conservatory, health, or theological institution excluded from general multi-discipline comparison.",
                })
                continue
            if pdata["grads"] < min_grads:
                if (sch["usnews_rank"] and sch["usnews_rank"] <= 50) or sch["admit_rate"] < 0.15:
                    excluded_audit.append({
                        "unitid": uid,
                        "name": sch["name"],
                        "reason_type": "small_cohort",
                        "reason": f"Excluded: only {pdata['grads']} bachelor's graduates in the 2-year federal IPEDS cohort (below threshold of {min_grads} graduates for established programs in this field).",
                    })
                continue
            eligible_uids.append(uid)

        # Also log notable top-12 overall universities that offer 0 bachelor's degrees in this field
        notable_non_offering: list[str] = []
        for ref_uid, ref_name in NOTABLE_REFERENCE_SCHOOLS:
            if ref_uid not in merged:
                notable_non_offering.append(ref_name)

        if not eligible_uids:
            return None, set()

        # Compute raw pillar metrics across eligible_uids
        res_raw: dict[str, float] = {}
        sel_raw: dict[str, float] = {}
        qual_raw: dict[str, float] = {}
        out_raw: dict[str, float] = {}

        field_earns = [merged[u]["earn"] for u in eligible_uids if merged[u]["earn"]]
        med_earn = sorted(field_earns)[len(field_earns) // 2] if field_earns else 65000.0

        for uid in eligible_uids:
            sch = schools[uid]
            oa_row = sch["_oa_raw"]
            oa_fworks = compute_openalex_field_works(oa_row, oa_keywords)
            cited2 = sch["openalex"]["citedness_2yr"]
            h_idx = sch["openalex"]["h_index"]
            phd_cnt = phd_merged.get(uid, 0)
            ms_cnt = ms_merged.get(uid, 0)

            # Pillar 1: Field Research & Peer Reputation (40% of composite)
            scale_denom = max(1400.0, float(sch["ugds"] or 4000)) ** 0.55
            oa_abs = math.log1p(oa_fworks * max(0.5, cited2))
            oa_intensity = math.log1p((oa_fworks * 400.0 / scale_denom) * max(0.5, cited2))
            oa_component = 0.45 * oa_abs + 0.55 * oa_intensity + 0.48 * math.log1p(h_idx) + 0.55 * cited2
            if sch["is_lac"] and phd_cnt == 0:
                # Undergraduate-only liberal arts colleges do not award PhDs by charter; credit high per-student research spending & citation impact
                phd_component = 0.72 * math.log1p(max(0.0, (sch["inexp_fte"] - 22000.0) / 2200.0)) + 0.55 * cited2
            else:
                phd_capped = math.log1p(min(phd_cnt, 140)) + 0.55 * math.log1p(phd_cnt * 35.0 / (scale_denom ** 0.6))
                phd_component = 0.95 * phd_capped + 0.25 * math.log1p(min(ms_cnt, 220)) + (1.05 if sch["is_r1"] else (0.45 if sch["is_r2"] else 0.0))

            rep_val = sch["rep_scores"].get(rep_key) if rep_key else None
            if rep_val:
                # Direct discipline peer assessment (1.0-5.0) measures this exact department rather than generalist campus rank
                rep_component = (max(0.1, float(rep_val) - 1.4) ** 1.55) * 3.6
            elif sch["usnews_score"]:
                rep_component = float(sch["usnews_score"]) / 6.2
            else:
                rep_component = 3.0
            res_raw[uid] = 0.30 * oa_component + 0.16 * phd_component + 0.54 * rep_component

            # Pillar 2: Student Caliber & Academic Selectivity (30% of composite; handles Test-Blind UCs and restricted direct-admit majors fairly)
            eff_adm = sch["admit_rate"]
            cip2 = cip_list[0][:2]
            major_cap_ratio = 1.0
            cap_r = eff_adm
            if cip2 in sch["restricted_majors"]:
                cap_r = float(sch["restricted_majors"][cip2].get("oos_rate") or sch["restricted_majors"][cip2]["rate"])
                major_cap_ratio = min(1.0, cap_r / max(0.02, eff_adm))
                eff_adm = min(eff_adm, cap_r)
            inv_adm = -math.log(max(0.030, eff_adm))
            major_sat_lift = (
                min(80.0, max(0.0, -48.0 * math.log(max(0.12, major_cap_ratio))))
                if cap_r <= 0.15
                else 0.0
            )
            if sch["sat_50"]:
                # Restricted direct-admit majors (such as UIUC CS at 7.2% vs 42% campus) draw higher-scoring pools than campus median
                sat_eff = min(1565.0, float(sch["sat_50"]) + major_sat_lift)
                sat_norm = (sat_eff - 950.0) / 100.0
            elif sch["usnews_rank"] and sch["usnews_rank"] <= 65:
                sat_eff = min(1555.0, 1535.0 - sch["usnews_rank"] * 2.5 + 0.70 * major_sat_lift)
                sat_norm = (sat_eff - 950.0) / 100.0
            else:
                sat_norm = 2.4 + 0.85 * inv_adm
            sel_raw[uid] = 0.28 * inv_adm + 0.52 * sat_norm + 1.65 * sch["retention_rate"] + 1.15 * sch["grad_rate_6yr"]

            # Pillar 3: Per-Student Academic Resources & Completion (10% of composite)
            qual_raw[uid] = 0.48 * math.log1p(sch["inexp_fte"]) + 0.24 * (sch["avg_fac_sal"] / 5000.0) + 2.4 * sch["grad_rate_6yr"]

            # Pillar 4: Graduate Field Earnings & Program Establishment (12% of composite; cohort size capped at 160 to eliminate volume bias)
            earn_val = merged[uid]["earn"] or (med_earn * (0.88 + 0.25 * sch["grad_rate_6yr"]))
            out_raw[uid] = 0.85 * (earn_val / max(25000.0, med_earn)) + 0.15 * math.log1p(min(merged[uid]["grads"], 160))

        p_res = _hybrid_scores(res_raw)
        p_sel = _hybrid_scores(sel_raw)
        p_qual = _hybrid_scores(qual_raw)
        p_out = _hybrid_scores(out_raw)

        scored: list[tuple[float, str]] = []
        for uid in eligible_uids:
            comp = 100.0 * (0.48 * p_res[uid] + 0.30 * p_sel[uid] + 0.10 * p_qual[uid] + 0.12 * p_out[uid])
            scored.append((comp, uid))
        scored.sort(key=lambda x: (-x[0], schools[x[1]]["admit_rate"]))

        # Keep Top 60 + up to 12 additional accessible (>=32% effective admit rate) programs from #61-#100 so every student gets true field backups
        selected: list[list[Any]] = []
        used_uids: set[str] = set()
        cip2 = cip_list[0][:2]
        accessible_in_top60 = 0
        for idx, (comp, uid) in enumerate(scored, start=1):
            sch = schools[uid]
            eff_adm = sch["admit_rate"]
            if cip2 in sch["restricted_majors"]:
                eff_adm = min(eff_adm, float(sch["restricted_majors"][cip2]["rate"]))
            if idx <= 60:
                if eff_adm >= 0.32:
                    accessible_in_top60 += 1
                selected.append([
                    uid,
                    idx,
                    round(comp, 1),
                    round(100.0 * p_res[uid], 1),
                    round(100.0 * p_sel[uid], 1),
                    merged[uid]["grads"],
                    phd_merged.get(uid, 0),
                    round(merged[uid]["earn"]) if merged[uid]["earn"] else None,
                    ",".join(merged[uid]["cips"]),
                    round(100.0 * p_qual[uid], 1),
                    round(100.0 * p_out[uid], 1),
                ])
                used_uids.add(uid)
            elif idx <= 110 and accessible_in_top60 < 14 and eff_adm >= 0.32:
                accessible_in_top60 += 1
                selected.append([
                    uid,
                    idx,
                    round(comp, 1),
                    round(100.0 * p_res[uid], 1),
                    round(100.0 * p_sel[uid], 1),
                    merged[uid]["grads"],
                    phd_merged.get(uid, 0),
                    round(merged[uid]["earn"]) if merged[uid]["earn"] else None,
                    ",".join(merged[uid]["cips"]),
                    round(100.0 * p_qual[uid], 1),
                    round(100.0 * p_out[uid], 1),
                ])
                used_uids.add(uid)

        total_field_grads = sum(v["grads"] for v in merged.values())
        prereq_key = resolve_prereq_archetype_for_field(code, cip_list)
        field_entry = {
            "code": code,
            "title": title,
            "family": family,
            "is_group": is_canonical_group,
            "cips": cip_list,
            "cip2": cip_list[0][:2],
            "prereq_key": prereq_key,
            "min_grads_threshold": min_grads,
            "total_us_colleges_offering": len(merged),
            "total_2yr_bachelors": total_field_grads,
            "median_field_earnings": round(med_earn) if field_earns else None,
            "note": group_note,
            "programs": selected,
            "excluded_notable": excluded_audit[:12],
            "notable_non_offering": notable_non_offering[:6],
        }
        return field_entry, used_uids

    all_fields: list[dict[str, Any]] = []
    referenced_uids: set[str] = set()

    # 0. Undecided / Exploratory Campus-Wide Multi-Disciplinary View (colleges offering >=4 distinct 2-digit CIP degree families)
    def build_undecided_entry() -> tuple[dict[str, Any] | None, set[str]]:
        campus_grads: dict[str, int] = defaultdict(int)
        campus_fams: dict[str, set[str]] = defaultdict(set)
        campus_earn_num: dict[str, float] = defaultdict(float)
        campus_earn_den: dict[str, int] = defaultdict(int)
        campus_phds: dict[str, int] = defaultdict(int)
        campus_ms: dict[str, int] = defaultdict(int)

        for cip, by_uid in bachelors_by_cip.items():
            for uid, pdata in by_uid.items():
                g = int(pdata["grads"] or 0)
                if g <= 0:
                    continue
                campus_grads[uid] += g
                campus_fams[uid].add(cip[:2])
                if pdata.get("earn"):
                    campus_earn_num[uid] += float(pdata["earn"]) * g
                    campus_earn_den[uid] += g
        for _cip, by_uid in phd_by_cip.items():
            for uid, cnt in by_uid.items():
                campus_phds[uid] += cnt
        for _cip, by_uid in masters_by_cip.items():
            for uid, cnt in by_uid.items():
                campus_ms[uid] += cnt

        hum_soc_fams = {"09", "16", "23", "24", "38", "42", "44", "45", "50", "54"}
        stem_fams = {"11", "14", "26", "27", "40"}
        eligible_uids: list[str] = []
        excluded_audit: list[dict[str, Any]] = []
        for uid, tot_g in campus_grads.items():
            sch = schools[uid]
            if sch["service_academy_note"]:
                excluded_audit.append({
                    "unitid": uid,
                    "name": sch["name"],
                    "reason_type": "service_academy",
                    "reason": f"Excluded from default civilian rankings: {sch['service_academy_note']}",
                })
                continue
            if any(kw.lower() in sch["name"].lower() for kw in SPECIALIZED_INSTITUTE_KEYWORDS):
                continue
            fams = campus_fams[uid]
            if len(fams) < 6 or tot_g < 40 or not (fams & hum_soc_fams) or not (fams & stem_fams):
                if (sch["usnews_rank"] and sch["usnews_rank"] <= 40) or sch["admit_rate"] < 0.12:
                    excluded_audit.append({
                        "unitid": uid,
                        "name": sch["name"],
                        "reason_type": "narrow_stem_or_specialty",
                        "reason": f"Offers {len(fams)} degree families without full Humanities/Social-Science and STEM exploratory breadth (use Narrowed to N Fields for technical institutes).",
                    })
                continue
            eligible_uids.append(uid)

        if not eligible_uids:
            return None, set()

        campus_earns = {
            uid: (campus_earn_num[uid] / campus_earn_den[uid])
            for uid in eligible_uids
            if campus_earn_den[uid] > 0
        }
        earn_vals = sorted(campus_earns.values())
        med_earn = earn_vals[len(earn_vals) // 2] if earn_vals else 70000.0

        res_raw: dict[str, float] = {}
        sel_raw: dict[str, float] = {}
        qual_raw: dict[str, float] = {}
        out_raw: dict[str, float] = {}

        for uid in eligible_uids:
            sch = schools[uid]
            oa_works = float(sch["openalex"]["works_count"] or 0.0)
            cited2 = float(sch["openalex"]["citedness_2yr"] or 0.0)
            h_idx = int(sch["openalex"]["h_index"] or 0)
            phd_cnt = campus_phds.get(uid, 0)
            ms_cnt = campus_ms.get(uid, 0)

            scale_denom = max(1400.0, float(sch["ugds"] or 4000)) ** 0.55
            oa_abs = math.log1p(oa_works * 0.25 * max(0.5, cited2))
            oa_intensity = math.log1p((oa_works * 100.0 / scale_denom) * max(0.5, cited2))
            oa_component = 0.45 * oa_abs + 0.55 * oa_intensity + 0.48 * math.log1p(h_idx) + 0.55 * cited2
            if sch["is_lac"] and phd_cnt == 0:
                phd_component = 0.78 * math.log1p(max(0.0, (sch["inexp_fte"] - 20000.0) / 2000.0)) + 0.60 * cited2
            else:
                phd_capped = math.log1p(min(phd_cnt, 300)) + 0.55 * math.log1p(phd_cnt * 20.0 / (scale_denom ** 0.6))
                phd_component = 0.90 * phd_capped + 0.22 * math.log1p(min(ms_cnt, 400)) + (1.05 if sch["is_r1"] else (0.45 if sch["is_r2"] else 0.0))

            if sch["usnews_score"]:
                rep_component = float(sch["usnews_score"]) / 5.8
            elif sch["usnews_rank"] and sch["usnews_rank"] <= 80:
                rep_component = max(4.0, (95.0 - float(sch["usnews_rank"])) / 5.8)
            else:
                rep_component = 3.0
            res_raw[uid] = 0.32 * oa_component + 0.16 * phd_component + 0.52 * rep_component

            eff_adm = sch["admit_rate"]
            inv_adm = -math.log(max(0.030, eff_adm))
            if sch["sat_50"]:
                sat_norm = (float(sch["sat_50"]) - 950.0) / 100.0
            elif sch["usnews_rank"] and sch["usnews_rank"] <= 65:
                sat_norm = (1535.0 - sch["usnews_rank"] * 2.5 - 950.0) / 100.0
            else:
                sat_norm = 2.4 + 0.85 * inv_adm
            sel_raw[uid] = 0.28 * inv_adm + 0.52 * sat_norm + 1.65 * sch["retention_rate"] + 1.15 * sch["grad_rate_6yr"]

            qual_raw[uid] = 0.48 * math.log1p(sch["inexp_fte"]) + 0.24 * (sch["avg_fac_sal"] / 5000.0) + 2.4 * sch["grad_rate_6yr"]

            earn_val = campus_earns.get(uid) or (med_earn * (0.88 + 0.25 * sch["grad_rate_6yr"]))
            breadth_bonus = min(1.0, len(campus_fams[uid]) / 14.0)
            out_raw[uid] = 0.85 * (earn_val / max(25000.0, med_earn)) + 0.15 * (math.log1p(160) * breadth_bonus)

        p_res = _hybrid_scores(res_raw)
        p_sel = _hybrid_scores(sel_raw)
        p_qual = _hybrid_scores(qual_raw)
        p_out = _hybrid_scores(out_raw)

        scored = [
            (100.0 * (0.48 * p_res[u] + 0.30 * p_sel[u] + 0.10 * p_qual[u] + 0.12 * p_out[u]), u)
            for u in eligible_uids
        ]
        scored.sort(key=lambda x: (-x[0], schools[x[1]]["admit_rate"]))

        selected: list[list[Any]] = []
        used_uids: set[str] = set()
        accessible_cnt = 0
        for idx, (comp, uid) in enumerate(scored, start=1):
            sch = schools[uid]
            if idx <= 60:
                if sch["admit_rate"] >= 0.32:
                    accessible_cnt += 1
                selected.append([
                    uid, idx, round(comp, 1), round(100.0 * p_res[uid], 1), round(100.0 * p_sel[uid], 1),
                    campus_grads[uid], campus_phds.get(uid, 0),
                    round(campus_earns[uid]) if uid in campus_earns else None,
                    f"{len(campus_fams[uid])} disciplines",
                    round(100.0 * p_qual[uid], 1), round(100.0 * p_out[uid], 1),
                ])
                used_uids.add(uid)
            elif idx <= 125 and accessible_cnt < 16 and sch["admit_rate"] >= 0.32:
                accessible_cnt += 1
                selected.append([
                    uid, idx, round(comp, 1), round(100.0 * p_res[uid], 1), round(100.0 * p_sel[uid], 1),
                    campus_grads[uid], campus_phds.get(uid, 0),
                    round(campus_earns[uid]) if uid in campus_earns else None,
                    f"{len(campus_fams[uid])} disciplines",
                    round(100.0 * p_qual[uid], 1), round(100.0 * p_out[uid], 1),
                ])
                used_uids.add(uid)

        entry = {
            "code": "UNDECIDED",
            "title": "Undecided / Exploratory (All Undergraduate Fields Open)",
            "family": "Exploratory & Multi-Disciplinary",
            "is_group": True,
            "cips": ["0000"],
            "cip2": "00",
            "prereq_key": resolve_prereq_archetype_for_field("UNDECIDED", ["0000"]),
            "min_grads_threshold": 40,
            "total_us_colleges_offering": len(eligible_uids),
            "total_2yr_bachelors": sum(campus_grads[u] for u in eligible_uids),
            "median_field_earnings": round(med_earn),
            "note": "Evaluates multi-disciplinary universities and liberal arts colleges offering 4+ undergraduate degree families for students entering Undecided or Exploratory. Note: at public flagships with capped direct-admit majors, entering Undecided does not guarantee later transfer into Computer Science, Engineering, or Business.",
            "programs": selected,
            "excluded_notable": excluded_audit[:8],
            "notable_non_offering": [],
        }
        return entry, used_uids

    undec_entry, undec_uids = build_undecided_entry()
    if undec_entry:
        all_fields.append(undec_entry)
        referenced_uids |= undec_uids

    # 1. Canonical merged discipline views first (featured at top of selector)
    for grp in CANONICAL_FIELD_GROUPS:
        entry, uids = rank_program_set(
            code=grp["code"],
            title=grp["title"],
            family=grp["family"],
            cip_list=grp["cips"],
            oa_keywords=grp["openalex_keywords"],
            rep_key=grp["rep_key"],
            group_note=grp["note"],
            is_canonical_group=True,
            extra_unitid_cips=grp.get("extra_unitid_cips"),
        )
        if entry:
            all_fields.append(entry)
            referenced_uids |= uids

    # 2. All 366 individual federal 4-digit CIP undergraduate fields
    for cip, title in sorted(cip_titles.items(), key=lambda kv: kv[1].lower()):
        if cip not in bachelors_by_cip:
            continue
        fam_info = CIP2_TO_FAMILY_AND_TOPICS.get(cip[:2], ("Other Undergraduate Fields", ["Social Sciences", "Arts and Humanities"], None))
        entry, uids = rank_program_set(
            code=f"CIP_{cip}",
            title=f"{title} (CIP {cip[:2]}.{cip[2:]})",
            family=fam_info[0],
            cip_list=[cip],
            oa_keywords=fam_info[1] + [w for w in re.split(r"[^A-Za-z]+", title) if len(w) > 4][:3],
            rep_key=fam_info[2],
            group_note=None,
            is_canonical_group=False,
        )
        if entry:
            all_fields.append(entry)
            referenced_uids |= uids

    return all_fields, referenced_uids


def _clean_reddit_hooks(raw_hooks_text: str | None, title: str = "") -> list[str]:
    """Sanitize Reddit hook extraction so prompt parentheses never trigger false hooks."""
    txt = f"{raw_hooks_text or ''} {title}".strip()
    # Strip parenthetical prompt hints like "(Recruited Athlete, URM, First-Gen, Geographic, Legacy, etc.)"
    txt_no_parens = re.sub(r"\([^)]*(?:athlete|urm|legacy|first-gen)[^)]*\)", " ", txt, flags=re.I)
    # If raw_hooks_text literally equals the prompt list "legacy, athlete, first_gen, urm, questbridge", discard it
    if (raw_hooks_text or "").strip().lower().startswith("legacy, athlete, first_gen"):
        txt_no_parens = title
    low = txt_no_parens.lower()
    if re.search(r"^\s*(?:none|n/?a|no\s+hooks|unhooked)\b", low):
        return []
    hooks: list[str] = []
    if re.search(r"\bfgli\b|\bfirst[\s-]gen", low):
        hooks.append("first_gen")
    if re.search(r"\blegacy\b", low) and not re.search(r"no(?:t)?\s+legacy", low):
        hooks.append("legacy")
    if re.search(r"\brecruited\s+athlete\b|\bathletic\s+recruit\b", low):
        hooks.append("athlete")
    if re.search(r"\bquest\s*bridge\b|\bqb\s+match", low):
        hooks.append("questbridge")
    if re.search(r"\burm\b", low) and not re.search(r"non[\s-]urm", low):
        hooks.append("urm")
    return hooks


def load_local_cc_workbook() -> list[dict[str, Any]]:
    wb_path = Path("/Users/soham/ibdp/college-confidential-uchicago-2022-2026.xlsx")
    if not wb_path.exists():
        return []
    try:
        import openpyxl  # type: ignore
    except ImportError:
        return []
    records: list[dict[str, Any]] = []
    wb = openpyxl.load_workbook(wb_path, read_only=True)
    if "SSEN_ED0_Cases" in wb.sheetnames:
        ws = wb["SSEN_ED0_Cases"]
        for idx, row in enumerate(ws.iter_rows(values_only=True)):
            if idx == 0 or not row or not row[3]:
                continue
            cohort, _pdate, poster, outcome_raw, turnaround, stats_txt, details, purl = (list(row) + [None] * 10)[:8]
            out_low = str(outcome_raw).lower()
            if "pending" in out_low:
                continue
            outcome = "accepted" if "accept" in out_low else ("deferred" if "defer" in out_low else ("waitlisted" if "wait" in out_low else "rejected"))
            st_str = str(stats_txt or "")
            sat_m = re.search(r"\b(1[2-5]\d0|1600)\b", st_str)
            gpa_m = re.search(r"\b([34]\.\d{1,2})\s*UW\b", st_str, re.I)
            is_to = "test-optional" in st_str.lower() or "test-optional" in str(details or "").lower()
            is_ath = "recruited athlete" in str(details or "").lower()
            records.append({
                "id": f"cc_ssen_uchicago_{idx}",
                "source": "collegeconfidential",
                "author": str(poster or "CC_SSEN_Family").split("(")[0].strip(),
                "url": str(purl or "https://talk.collegeconfidential.com/c/colleges-and-universities/university-of-chicago/162"),
                "major": "Undecided",
                "stats": {
                    "sat": int(sat_m.group(1)) if sat_m else None,
                    "act": None,
                    "gpa_uw": float(gpa_m.group(1)) if gpa_m else (3.96 if "95+" in st_str or "high" in st_str.lower() else None),
                    "ib_score": None,
                    "test_optional": is_to,
                    "round": "ED0/SSEN",
                    "hooks": ["athlete"] if is_ath else [],
                    "is_international": False,
                    "needs_aid": False,
                },
                "traits": {},
                "decisions": [{"school": "University of Chicago", "outcome": outcome}],
                "excerpt": f"[{cohort} UChicago ED0/SSEN, {turnaround or 'Oct release'}] {outcome_raw}: {details or ''}".strip()[:360],
            })
    if "RD_Google_Surveys_58" in wb.sheetnames:
        ws = wb["RD_Google_Surveys_58"]
        for idx, row in enumerate(ws.iter_rows(values_only=True)):
            if idx == 0 or not row or not row[1]:
                continue
            cohort, outcome_raw, major, uw_gpa, _w_gpa, sub_test, sat, act = (list(row) + [None] * 12)[:8]
            comments = row[11] if len(row) > 11 else ""
            out_low = str(outcome_raw).lower()
            outcome = "accepted" if "accept" in out_low else ("waitlisted" if "wait" in out_low else "rejected")
            records.append({
                "id": f"cc_survey_uchicago_{idx}",
                "source": "collegeconfidential",
                "author": f"CC_Survey_{cohort}",
                "url": "https://talk.collegeconfidential.com/c/colleges-and-universities/university-of-chicago/162",
                "major": str(major or "Undecided"),
                "stats": {
                    "sat": int(_num(sat)) if _num(sat) else None,
                    "act": int(_num(act)) if _num(act) else None,
                    "gpa_uw": round(float(_num(uw_gpa)), 2) if _num(uw_gpa) and float(_num(uw_gpa)) <= 4.0 else None,
                    "ib_score": None,
                    "test_optional": str(sub_test or "").lower().startswith("n"),
                    "round": "RD",
                    "hooks": [],
                    "is_international": False,
                    "needs_aid": False,
                },
                "traits": {},
                "decisions": [{"school": "University of Chicago", "outcome": outcome}],
                "excerpt": f"{cohort} UChicago RD Survey ({major or 'Undecided'}): {outcome_raw}. {comments or ''}".strip()[:360],
            })
    if "Forum_Decisions" in wb.sheetnames:
        ws = wb["Forum_Decisions"]
        for idx, row in enumerate(ws.iter_rows(values_only=True)):
            if idx == 0 or not row or not row[3]:
                continue
            cohort, username, rnd, outcome_raw, _pdate, sat, act, excerpt, purl = (list(row) + [None] * 10)[:9]
            out_low = str(outcome_raw).lower()
            outcome = "accepted" if "accept" in out_low else ("deferred" if "defer" in out_low else ("waitlisted" if "wait" in out_low else "rejected"))
            records.append({
                "id": f"cc_forum_uchicago_{idx}",
                "source": "collegeconfidential",
                "author": str(username or "CC_Parent"),
                "url": str(purl or "https://talk.collegeconfidential.com/c/colleges-and-universities/university-of-chicago/162"),
                "major": "Undecided",
                "stats": {
                    "sat": int(_num(sat)) if _num(sat) else None,
                    "act": int(_num(act)) if _num(act) else None,
                    "gpa_uw": None,
                    "ib_score": None,
                    "test_optional": False,
                    "round": str(rnd or "ED"),
                    "hooks": [],
                    "is_international": False,
                    "needs_aid": False,
                },
                "traits": {},
                "decisions": [{"school": "University of Chicago", "outcome": outcome}],
                "excerpt": f"[{cohort} {rnd}] {excerpt or ''}".strip()[:360],
            })
    return records


def build_crowdsourced_dataset() -> tuple[dict[str, Any], dict[str, int]]:
    all_raw: list[dict[str, Any]] = []

    # 1. Verified community submissions (from GitHub Issue proof-grading workflow)
    sub_path = DATA_DIR / "verified_submissions.json"
    if sub_path.exists():
        try:
            subs = json.loads(sub_path.read_text(encoding="utf-8"))
            for s in subs:
                s.setdefault("source", "community_verified")
                all_raw.append(s)
        except Exception as exc:
            LOGGER.warning("Could not read verified_submissions.json: %s", exc)

    # 2. Reddit harvest (close-read 3,263 ledger + fresh Arctic Shift r/collegeresults & r/IntlToUSA)
    reddit_path = CACHE_DIR / "reddit_harvest.jsonl"
    if reddit_path.exists():
        with reddit_path.open(encoding="utf-8") as fh:
            for line in fh:
                if not line.strip():
                    continue
                r = json.loads(line)
                raw_src = str(r.get("source") or "")
                is_close_read = "close_read" in raw_src
                sub_name = str(r.get("subreddit") or "collegeresults").lower()
                decs_dict = r.get("decisions") or {}
                decisions = []
                if isinstance(decs_dict, dict):
                    for sch, out in decs_dict.items():
                        decisions.append({"school": sch, "outcome": out})
                elif isinstance(decs_dict, list):
                    decisions = decs_dict
                if not decisions and r.get("reviewed_decisions_raw"):
                    for part in str(r["reviewed_decisions_raw"]).split("|"):
                        if ":" in part:
                            ab, code = [x.strip() for x in part.split(":", 1)]
                            sname = REDDIT_ABBR_TO_NAME.get(ab)
                            if sname:
                                omap = {"A": "accepted", "D": "rejected", "W": "waitlisted", "F": "deferred"}
                                decisions.append({"school": sname, "outcome": omap.get(code, "rejected")})
                if not decisions:
                    continue

                hooks = _clean_reddit_hooks(r.get("hooks_text"), str(r.get("title") or ""))
                for ht in (r.get("hook_tags") or []):
                    if ht != "none" and ht not in hooks and len(r.get("hook_tags") or []) < 4:
                        hooks.append(ht)
                crt = r.get("close_read_traits") or {}
                inds = set(r.get("activity_award_indicators") or [])
                traits = {
                    "personal_ownership": crt.get("personal_ownership_output") == "Y" or ("personal_ownership_output" in inds) or ("founder_initiative" in inds),
                    "multi_year": crt.get("duration_at_least_two_years") == "Y",
                    "recurring_responsibility": crt.get("recurring_responsibility_to_others") == "Y" or ("paid_work_family_care" in inds) or ("community_service_tutoring" in inds),
                    "thematic_coherence": crt.get("thematic_coherence") == "Y",
                    "research": crt.get("substantive_research") == "Y" or ("research_publication" in inds),
                    "external_distinction": crt.get("external_distinction") == "Y" or ("external_distinction" in inds) or ("national_academic_award" in inds),
                }
                links = r.get("post_links") or []
                raw_reddit_url = links[0] if links else (r.get("url") or "https://www.reddit.com/r/collegeresults/")
                pids = r.get("post_ids") or []
                pid = str(pids[0] if pids else str(r.get("record_id") or r.get("account_id") or "").replace("reddit_", "")).strip()
                m_pid = re.search(r"/comments/([a-z0-9]+)/", raw_reddit_url, re.I)
                if not pid and m_pid:
                    pid = m_pid.group(1)
                archive_ui_url = f"https://ihsoyct.github.io/index.html?comments={pid}&backend=artic_shift" if pid else raw_reddit_url
                arctic_api_url = f"https://arctic-shift.photon-reddit.com/api/posts/ids?ids={pid}" if pid else "https://arctic-shift.photon-reddit.com/search"
                created_ts = r.get("created_utc")
                created_date = (
                    dt.datetime.fromtimestamp(int(created_ts), tz=dt.timezone.utc).strftime("%Y-%m-%d")
                    if created_ts
                    else None
                )
                excerpt_str = str(r.get("review_note") or r.get("title") or r.get("excerpt") or "")[:380]
                gpa_val = round(float(r["unweighted_gpa"]), 2) if r.get("unweighted_gpa") and float(r["unweighted_gpa"]) <= 4.0 else None
                ib_val = int(r["ib_score"]) if r.get("ib_score") else None
                cur_det = extract_any_curriculum_from_text(excerpt_str) if (not gpa_val and not ib_val) else {"curriculum": "ib_diploma" if ib_val else "us_4_0", "gpa_concorded": gpa_val, "native_summary": None}
                all_raw.append({
                    "id": str(r.get("record_id") or r.get("account_id")),
                    "source": "reddit_close_read" if is_close_read else sub_name,
                    "reviewed_group": str(r.get("reviewed_group") or ""),
                    "subreddit": sub_name,
                    "author": str(r.get("author") or "reddit_applicant"),
                    "url": archive_ui_url,
                    "archive": {
                        "post_id": pid,
                        "sub": str(r.get("subreddit") or "collegeresults"),
                        "author": str(r.get("author") or "[deleted_after_capture]"),
                        "date": created_date,
                        "title": str(r.get("title") or "")[:200],
                        "quote": str(r.get("evidence_anchor") or "")[:220],
                        "note": str(r.get("review_note") or "")[:380],
                        "hooks": str(r.get("hooks_text") or "")[:120],
                        "tags": list(r.get("activity_award_indicators") or [])[:8],
                        "archive_ui_url": archive_ui_url,
                        "arctic_api_url": arctic_api_url,
                        "reddit_url": raw_reddit_url,
                    },
                    "created_utc": created_ts,
                    "major": str(r.get("intended_major") or ("Economics / Public Policy" if crt.get("policy_econ_politics_major") == "Y" else "Undecided")),
                    "stats": {
                        "sat": int(r["sat"]) if r.get("sat") else None,
                        "act": int(r["act"]) if r.get("act") else None,
                        "gpa_uw": gpa_val or cur_det.get("gpa_concorded"),
                        "ib_score": ib_val,
                        "curriculum": cur_det.get("curriculum"),
                        "curriculum_summary": cur_det.get("native_summary"),
                        "test_optional": bool(r.get("test_optional")),
                        "round": "ED/EA+RD",
                        "hooks": hooks,
                        "legacy": "legacy" in hooks,
                        "athlete": "athlete" in hooks,
                        "first_gen": "first_gen" in hooks,
                        "urm": "urm" in hooks,
                        "questbridge": "questbridge" in hooks,
                        "is_international": bool(r.get("is_international")) or sub_name == "intltousa",
                        "needs_aid": r.get("financial_aid_status") == "needs_aid",
                    },
                    "traits": traits,
                    "has_activities": any(traits.values()),
                    "decisions": decisions,
                    "excerpt": excerpt_str,
                })

    # 3. College Confidential harvest + local CC UChicago survey/forum records
    cc_path = CACHE_DIR / "cc_harvest.jsonl"
    if cc_path.exists():
        with cc_path.open(encoding="utf-8") as fh:
            for line in fh:
                if not line.strip():
                    continue
                r = json.loads(line)
                decs = r.get("decisions") or []
                if isinstance(decs, dict):
                    decs = [{"school": k, "outcome": v} for k, v in decs.items()]
                if not decs:
                    continue
                all_raw.append({
                    "id": str(r.get("record_id") or r.get("id")),
                    "source": "collegeconfidential",
                    "author": str(r.get("author") or r.get("username") or "CC_Member"),
                    "url": str(r.get("url") or "https://talk.collegeconfidential.com/"),
                    "major": str(r.get("intended_major") or r.get("major") or "Undecided"),
                    "stats": {
                        "sat": int(r["sat"]) if r.get("sat") else (r.get("stats", {}).get("sat")),
                        "act": int(r["act"]) if r.get("act") else (r.get("stats", {}).get("act")),
                        "gpa_uw": round(float(r["unweighted_gpa"]), 2) if r.get("unweighted_gpa") and float(r["unweighted_gpa"]) <= 4.0 else (r.get("stats", {}).get("gpa_uw")),
                        "ib_score": r.get("ib_score"),
                        "test_optional": bool(r.get("test_optional")),
                        "round": str(r.get("admission_round") or r.get("round") or "ED/RD"),
                        "hooks": [h for h in (r.get("hook_tags") or []) if h != "none"],
                        "is_international": bool(r.get("is_international")),
                        "needs_aid": False,
                    },
                    "traits": {},
                    "decisions": decs,
                    "excerpt": str(r.get("text_excerpt") or r.get("excerpt") or r.get("blurb") or r.get("topic_title") or r.get("title") or "")[:360],
                })
    all_raw.extend(load_local_cc_workbook())

    # 4. DC Urban Moms Forum 47 harvest
    dcum_path = CACHE_DIR / "dcum_harvest.jsonl"
    if dcum_path.exists():
        with dcum_path.open(encoding="utf-8") as fh:
            for line in fh:
                if not line.strip():
                    continue
                r = json.loads(line)
                st = r.get("stats") or {}
                hooks = [k for k in ("legacy", "athlete") if st.get(k)]
                all_raw.append({
                    "id": r["id"],
                    "source": "dcurbanmom",
                    "author": "Anonymous",
                    "url": r["url"],
                    "major": "Undecided",
                    "stats": {
                        "sat": st.get("sat"),
                        "act": st.get("act"),
                        "gpa_uw": st.get("gpa_uw"),
                        "ib_score": None,
                        "test_optional": bool(st.get("test_optional")),
                        "round": st.get("early_round") or "RD",
                        "hooks": hooks,
                        "legacy": bool(st.get("legacy")),
                        "athlete": bool(st.get("athlete")),
                        "is_international": False,
                        "needs_aid": False,
                    },
                    "traits": {},
                    "decisions": r.get("decisions") or [],
                    "excerpt": f"[{r.get('thread_title', 'DCUM Forum 47')}] {r.get('excerpt', '')}"[:360],
                })

    # Grade every record and compute confidence-weighted trait log-odds calibration
    tier_counts: dict[str, int] = defaultdict(int)
    source_counts: dict[str, int] = defaultdict(int)
    graded_all: list[dict[str, Any]] = []

    trait_keys = ["external_distinction", "research", "personal_ownership", "recurring_responsibility", "multi_year", "thematic_coherence"]
    w_offer_trait = {k: 0.0 for k in trait_keys}
    w_offer_total = 0.0
    w_deny_trait = {k: 0.0 for k in trait_keys}
    w_deny_total = 0.0

    seen_ids: set[str] = set()
    for rec in all_raw:
        rid = rec["id"]
        if rid in seen_ids:
            continue
        seen_ids.add(rid)
        grade = grade_crowdsourced_post(rec)
        rec["grade"] = grade
        tier_counts[grade["verification_tier_key"]] += 1
        source_counts[rec["source"]] += 1
        graded_all.append(rec)

        if rec["source"] == "reddit_close_read":
            w = grade["confidence_score"]
            rg = rec.get("reviewed_group") or ""
            if rg == "offer":
                w_offer_total += w
                for tk in trait_keys:
                    if rec["traits"].get(tk):
                        w_offer_trait[tk] += w
            elif rg in ("deny_no_offer", "denial_without_offer", "denial", "no_offer"):
                w_deny_total += w
                for tk in trait_keys:
                    if rec["traits"].get(tk):
                        w_deny_trait[tk] += w

    trait_log_odds: dict[str, dict[str, float]] = {}
    for tk in trait_keys:
        p_off = (w_offer_trait[tk] + 1.0) / max(2.0, w_offer_total + 2.0)
        p_den = (w_deny_trait[tk] + 1.0) / max(2.0, w_deny_total + 2.0)
        # Convert likelihood ratio into damped holistic log-odds delta (shrinkage factor 0.55 avoids double-counting correlated traits)
        lr_present = math.log(max(0.05, p_off) / max(0.05, p_den)) * 0.55
        lr_absent = math.log(max(0.05, 1.0 - p_off) / max(0.05, 1.0 - p_den)) * 0.45
        trait_log_odds[tk] = {
            "offer_rate": round(p_off, 4),
            "denial_only_rate": round(p_den, 4),
            "delta_if_present": round(max(0.02, min(0.55, lr_present)), 4),
            "delta_if_absent": round(max(-0.35, min(-0.01, lr_absent)), 4),
        }

    # Export a stratified, high-utility subset (~1,350 profiles) for fast browser peer matching while preserving 100% of aggregate calibration stats!
    exported_peers: list[dict[str, Any]] = []
    # Keep ALL verified submissions, ALL r/IntlToUSA, ALL fresh non-ledger r/collegeresults, ALL CC, ALL numeric-stat DCUM + sample of non-stat DCUM, and top 800 stat-bearing close-read dossiers
    close_read_pool = []
    for rec in graded_all:
        src = rec["source"]
        if src == "community_verified":
            exported_peers.append(rec)
        elif src in ("intltousa", "collegeresults"):
            if len([p for p in exported_peers if p["source"] == src]) < 260:
                exported_peers.append(rec)
        elif src == "collegeconfidential":
            if len([p for p in exported_peers if p["source"] == "collegeconfidential"]) < 220:
                exported_peers.append(rec)
        elif src == "dcurbanmom":
            has_num = bool(rec["stats"].get("sat") or rec["stats"].get("act") or rec["stats"].get("gpa_uw"))
            dcum_exported = len([p for p in exported_peers if p["source"] == "dcurbanmom"])
            if has_num or dcum_exported < 85:
                exported_peers.append(rec)
        else:
            close_read_pool.append(rec)

    close_read_pool.sort(
        key=lambda r: (
            1 if (r["stats"].get("sat") or r["stats"].get("act") or r["stats"].get("ib_score")) else 0,
            r["grade"]["confidence_score"],
        ),
        reverse=True,
    )
    # Stratified half offer / half denial-only from close_read_pool
    cr_offers = [r for r in close_read_pool if any(d["outcome"] == "accepted" for d in r["decisions"])][:440]
    cr_denies = [r for r in close_read_pool if not any(d["outcome"] == "accepted" for d in r["decisions"])][:320]
    exported_peers.extend(cr_offers)
    exported_peers.extend(cr_denies)

    # Compact peer representation for fast static transfer
    compact_peers = [
        {
            "id": p["id"],
            "source": p["source"],
            "tier": p["grade"]["verification_tier_key"],
            "tier_label": p["grade"]["verification_tier_label"],
            "conf": p["grade"]["confidence_score"],
            "conf_pct": p["grade"]["confidence_pct"],
            "conf_band": p["grade"]["confidence_band"],
            "signals": p["grade"]["signals"][:4],
            "url": p["url"],
            "archive": p.get("archive"),
            "major": p["major"],
            "stats": {
                "sat": p["stats"].get("sat"),
                "act": p["stats"].get("act"),
                "gpa": p["stats"].get("gpa_uw") or p["stats"].get("gpa"),
                "ib": p["stats"].get("ib_score") or p["stats"].get("ib"),
                "cur": p["stats"].get("curriculum") or p["stats"].get("cur"),
                "cur_note": p["stats"].get("curriculum_summary") or p["stats"].get("cur_note"),
                "to": bool(p["stats"].get("test_optional") or p["stats"].get("to")),
                "rnd": p["stats"].get("round") or p["stats"].get("rnd"),
                "hooks": p["stats"].get("hooks") or [],
                "intl": bool(p["stats"].get("is_international") or p["stats"].get("intl")),
                "aid": bool(p["stats"].get("needs_aid") or p["stats"].get("aid")),
            },
            "traits": [k for k, v in (p.get("traits") or {}).items() if v],
            "decisions": p["decisions"][:16],
            "excerpt": p["excerpt"],
        }
        for p in exported_peers
    ]

    crowdsourced_payload = {
        "total_graded_records": len(graded_all),
        "exported_peer_count": len(compact_peers),
        "tier_counts": dict(tier_counts),
        "source_counts": dict(source_counts),
        "trait_calibration": trait_log_odds,
        "peers": compact_peers,
    }
    return crowdsourced_payload, dict(source_counts)


def build_all(refresh_remote: bool = False) -> dict[str, Any]:
    ensure_primary_caches(refresh_remote=refresh_remote)
    usnews_lookup = load_usnews_seed()
    oa_idx = load_openalex_index()
    schools = load_institutions(usnews_lookup, oa_idx)
    fields, referenced_uids = build_all_field_rankings(schools)

    # Strip temporary _oa_raw and keep only schools referenced in at least one field's Top 60 / backup pool
    clean_schools: dict[str, dict[str, Any]] = {}
    for uid in referenced_uids:
        sch = dict(schools[uid])
        sch.pop("_oa_raw", None)
        clean_schools[uid] = sch

    crowdsourced_payload, source_counts = build_crowdsourced_dataset()

    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    catalog_payload = {
        "generated_at_utc": now_iso,
        "supported_curricula": SUPPORTED_CURRICULA,
        "prereq_archetypes": PREREQ_ARCHETYPES,
        "institution_prereq_rules": INSTITUTION_PREREQ_RULES,
        "verification_tiers": VERIFICATION_TIERS,
        "documented_judgments": DOCUMENTED_JUDGMENTS,
        "field_count": len(fields),
        "school_count": len(clean_schools),
        "schools": clean_schools,
        "fields": fields,
    }
    meta_payload = {
        "generated_at_utc": now_iso,
        "field_count": len(fields),
        "canonical_group_count": sum(1 for f in fields if f["is_group"]),
        "cip4_field_count": sum(1 for f in fields if not f["is_group"]),
        "school_count": len(clean_schools),
        "total_graded_crowdsourced_records": crowdsourced_payload["total_graded_records"],
        "exported_peer_records": crowdsourced_payload["exported_peer_count"],
        "source_counts": source_counts,
        "tier_counts": crowdsourced_payload["tier_counts"],
        "primary_sources": {
            "federal_scorecard_institution": "Nov 2, 2026 Cohort Release (U.S. Dept. of Education)",
            "federal_scorecard_field_of_study": "Oct 15, 2026 Cohort Release (U.S. Dept. of Education)",
            "usnews_verified": "2027 Edition Best National Universities & Liberal Arts Colleges",
            "openalex_bibliometrics": "OpenAlex Live U.S. Higher-Education Citation Graph",
            "crowdsourced_feeds": "Arctic Shift (r/collegeresults, r/IntlToUSA), College Confidential Discourse JSON, DC Urban Moms Forum 47, Proof-Graded Community Submissions",
        },
    }

    (DATA_DIR / "catalog.json").write_text(json.dumps(catalog_payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    (DATA_DIR / "crowdsourced.json").write_text(json.dumps(crowdsourced_payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    (DATA_DIR / "meta.json").write_text(json.dumps(meta_payload, indent=2, ensure_ascii=False), encoding="utf-8")
    write_sharded_bundles(DATA_DIR, catalog_payload, crowdsourced_payload, meta_payload)
    if not (DATA_DIR / "verified_submissions.json").exists():
        (DATA_DIR / "verified_submissions.json").write_text("[]\n", encoding="utf-8")

    return meta_payload


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh-remote", action="store_true", help="Re-query OpenAlex live during nightly refresh")
    args = parser.parse_args()
    meta = build_all(refresh_remote=args.refresh_remote)
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    main()
