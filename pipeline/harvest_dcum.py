#!/usr/bin/env python3
"""Harvest structured parent admissions outcome posts from DC Urban Moms Forum 47."""

from __future__ import annotations

import argparse
import html
import json
import logging
import re
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

logging.basicConfig(level=logging.WARNING, format="%(levelname)s: %(message)s")
LOGGER = logging.getLogger("harvest_dcum")

BASE_URL = "https://www.dcurbanmom.com"
USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"

SCHOOL_PATTERNS: list[tuple[str, str]] = [
    ("Harvard University", r"\bHarvard\b"),
    ("Princeton University", r"\bPrinceton\b"),
    ("Yale University", r"\bYale\b"),
    ("Stanford University", r"\bStanford\b"),
    ("Massachusetts Institute of Technology", r"\bMIT\b"),
    ("California Institute of Technology", r"\bCaltech\b"),
    ("University of Chicago", r"\b(?:UChicago|U\s*of\s*Chicago|Univ(?:ersity)?\s+of\s+Chicago)\b"),
    ("University of Pennsylvania", r"\b(?:UPenn|Penn|Wharton)\b"),
    ("Columbia University", r"\bColumbia\b"),
    ("Duke University", r"\bDuke\b"),
    ("Northwestern University", r"\bNorthwestern\b"),
    ("Johns Hopkins University", r"\b(?:Johns\s+Hopkins|Hopkins|JHU)\b"),
    ("Dartmouth College", r"\bDartmouth\b"),
    ("Brown University", r"\bBrown\b"),
    ("Cornell University", r"\bCornell\b"),
    ("Vanderbilt University", r"\b(?:Vanderbilt|Vandy)\b"),
    ("Rice University", r"\bRice\b"),
    ("Washington University in St. Louis", r"\b(?:WashU|WUSTL)\b"),
    ("University of Notre Dame", r"\bNotre\s+Dame\b"),
    ("Georgetown University", r"\bGeorgetown\b"),
    ("Carnegie Mellon University", r"\b(?:Carnegie\s+Mellon|CMU)\b"),
    ("Emory University", r"\bEmory\b"),
    ("University of California-Berkeley", r"\b(?:UC\s*Berkeley|Berkeley)\b"),
    ("University of California-Los Angeles", r"\bUCLA\b"),
    ("University of Michigan-Ann Arbor", r"\b(?:UMich|U\s*of\s*Michigan|Michigan)\b"),
    ("University of Virginia-Main Campus", r"\bUVA\b"),
    ("University of North Carolina at Chapel Hill", r"\b(?:UNC|Chapel\s+Hill)\b"),
    ("Georgia Institute of Technology-Main Campus", r"\b(?:Georgia\s+Tech|GA\s+Tech)\b"),
    ("The University of Texas at Austin", r"\b(?:UT\s+Austin|UT-Austin)\b"),
    ("University of Illinois Urbana-Champaign", r"\bUIUC\b"),
    ("New York University", r"\b(?:NYU|Stern)\b"),
    ("University of Southern California", r"\bUSC\b"),
    ("Tufts University", r"\bTufts\b"),
    ("Boston College", r"\bBoston\s+College\b"),
    ("Boston University", r"\b(?:Boston\s+University|\bBU\b)"),
    ("University of Wisconsin-Madison", r"\b(?:UW[\s-]Madison|Wisconsin)\b"),
    ("Purdue University-Main Campus", r"\bPurdue\b"),
    ("University of Washington-Seattle Campus", r"\b(?:UW\s+Seattle|UDub)\b"),
    ("University of Maryland-College Park", r"\bUMD\b"),
    ("Virginia Polytechnic Institute and State University", r"\b(?:Virginia\s+Tech|\bVT\b)"),
    ("William & Mary", r"\b(?:William\s*(?:&|and)\s*Mary|W&M)\b"),
    ("Wake Forest University", r"\bWake\s+Forest\b"),
    ("Williams College", r"\bWilliams\b"),
    ("Amherst College", r"\bAmherst\b"),
    ("Swarthmore College", r"\bSwarthmore\b"),
    ("Pomona College", r"\bPomona\b"),
    ("Bowdoin College", r"\bBowdoin\b"),
    ("Claremont McKenna College", r"\b(?:Claremont\s+McKenna|CMC)\b"),
    ("Wellesley College", r"\bWellesley\b"),
    ("Middlebury College", r"\bMiddlebury\b"),
]

TITLE_KEYWORDS = re.compile(
    r"\b(ED|EA|REA|RD|results?|accepted|admitted|deferred|waitlisted|rejected|SAT|ACT|GPA|stats|"
    r"Class\s+of\s+202[4-9]|Class\s+of\s+203[0-2]|UVA|UMD|VT|W&M|Ivy|Duke|Chicago|"
    r"Cornell|Penn|Princeton|Yale|Harvard|Stanford|MIT|Michigan|Tech)\b",
    re.IGNORECASE,
)

# Require genuine admissions decision phrasing rather than conversational "admit that..."
OUTCOME_RE = re.compile(
    r"\b(accepted(?:\s+(?:to|at|into|ED|EA|RD))?|admitted(?:\s+(?:to|at|into|ED|EA|RD))|"
    r"got\s+in(?:to)?|offered\s+admission|deferred(?:\s+(?:from|at|by|ED|EA))?|"
    r"waitlisted(?:\s+(?:at|by|from))?|rejected(?:\s+(?:from|at|by|ED|EA|RD))?|denied(?:\s+(?:at|by|from))?)\b",
    re.IGNORECASE,
)

APPLICANT_CONTEXT_RE = re.compile(
    r"\b(my\s+(?:son|daughter|kid|child|DS|DD|DC)|DS\d?|DD\d?|DC\d?|SAT|ACT|GPA|unweighted|weighted|ED[12I]?|EA|REA|RD)\b"
)


def fetch_html(path: str, retries: int = 2) -> str:
    url = path if path.startswith("http") else BASE_URL + path
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=15) as resp:
                return resp.read().decode("utf-8", errors="ignore")
        except (urllib.error.URLError, TimeoutError) as exc:
            if attempt == retries:
                LOGGER.warning("Failed fetching %s: %s", url, exc)
                return ""
            time.sleep(1.0 * (attempt + 1))
    return ""


def strip_tags(raw_html: str) -> str:
    cleaned = re.sub(r"<blockquote[^>]*>.*?</blockquote>", " ", raw_html, flags=re.S | re.I)
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = html.unescape(cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def extract_stats(text: str) -> dict[str, Any]:
    sat_m = re.search(r"\b(1[2-5]\d0|1600)\s*(?:SAT)\b", text, re.I)
    if not sat_m:
        sat_m = re.search(r"\bSAT\s*[:=of]*\s*(1[1-5]\d0|1600)\b", text, re.I)
    act_m = re.search(r"\b(?:ACT\s*[:=of]*\s*(2[4-9]|3[0-6])|(2[8-9]|3[0-6])\s*ACT)\b", text, re.I)
    gpa_m = re.search(r"\b([34]\.\d{1,2})\s*(?:UW|unweighted|GPA)\b", text, re.I)
    if not gpa_m:
        gpa_m = re.search(r"\b(?:UW\s*GPA|GPA)\s*[:=]?\s*([34]\.\d{1,2})\b", text, re.I)
    sat_val = int(sat_m.group(1)) if sat_m else None
    act_val = int(act_m.group(1) or act_m.group(2)) if act_m else None
    gpa_val = float(gpa_m.group(1)) if gpa_m else None
    if gpa_val and gpa_val > 4.0:
        gpa_val = None
    return {
        "sat": sat_val,
        "act": act_val,
        "gpa_uw": gpa_val,
        "test_optional": bool(re.search(r"\btest[\s-]optional\b", text, re.I) or re.search(r"\bwent\s+TO\b", text)),
        "legacy": bool(re.search(r"\blegacy\b", text, re.I) and not re.search(r"\bno(?:t)?\s+legacy\b", text, re.I)),
        "athlete": bool(re.search(r"\b(recruited\s+athlete|athletic\s+recruit)\b", text, re.I)),
        "in_state": bool(re.search(r"\b(in[\s-]state|NOVA|FCPS|MCPS)\b", text, re.I)),
        "out_of_state": bool(re.search(r"\b(out[\s-]of[\s-]state|\bOOS\b)\b", text)),
        "early_round": "ED" if re.search(r"\bED[12I]*\b", text) else ("EA" if re.search(r"\b(EA|REA|SCEA)\b", text) else "RD"),
    }


def extract_decisions(text: str, thread_title: str = "") -> list[dict[str, str]]:
    if not APPLICANT_CONTEXT_RE.search(text):
        return []
    decisions: list[dict[str, str]] = []
    title_schools = [canonical for canonical, pat in SCHOOL_PATTERNS if re.search(pat, thread_title, re.I)]
    sentences = re.split(r"[.;!\n]+", text)
    seen: set[tuple[str, str]] = set()
    for sent in sentences:
        out_m = OUTCOME_RE.search(sent)
        if not out_m:
            continue
        if re.search(r"\badmit(?:ted)?\s+(?:that|it|they|he|she|we)\b", sent, re.I):
            continue
        word = out_m.group(1).lower()
        if any(k in word for k in ("accept", "admit", "got in", "offered")):
            outcome = "accepted"
        elif "defer" in word:
            outcome = "deferred"
        elif "waitlist" in word:
            outcome = "waitlisted"
        else:
            outcome = "rejected"
        matched_any = False
        for canonical, pat in SCHOOL_PATTERNS:
            if re.search(pat, sent, re.I):
                matched_any = True
                key = (canonical, outcome)
                if key not in seen:
                    seen.add(key)
                    decisions.append({"school": canonical, "outcome": outcome})
        if not matched_any and len(title_schools) == 1:
            key = (title_schools[0], outcome)
            if key not in seen:
                seen.add(key)
                decisions.append({"school": title_schools[0], "outcome": outcome})
    return decisions


def parse_thread(topic_id: str, title: str) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for offset in (0, 15, 30, 45):
        path = f"/jforum/posts/list/{topic_id}.page" if offset == 0 else f"/jforum/posts/list/{offset}/{topic_id}.page"
        page_html = fetch_html(path)
        if not page_html:
            break
        blocks = re.findall(
            r'id="post_text_(\d+)".*?<table[^>]*class="postbody"[^>]*>(.*?)</table>',
            page_html,
            flags=re.S | re.I,
        )
        for post_id, raw_body in blocks:
            text = strip_tags(raw_body)
            if len(text) < 35 or len(text) > 3500:
                continue
            decisions = extract_decisions(text, title)
            if not decisions:
                continue
            stats = extract_stats(text)
            records.append({
                "id": f"dcum_{topic_id}_{post_id}",
                "source": "dcurbanmom",
                "thread_id": topic_id,
                "thread_title": title,
                "url": f"{BASE_URL}/jforum/posts/list/{topic_id}.page",
                "author": "Anonymous",
                "stats": stats,
                "decisions": decisions,
                "excerpt": text[:420],
            })
        if f"/jforum/posts/list/{offset + 15}/{topic_id}.page" not in page_html:
            break
        time.sleep(0.35)
    return records


def harvest(output_path: Path, index_pages: int = 16, max_threads: int = 38) -> list[dict[str, Any]]:
    discovered: dict[str, str] = {}
    for page_idx in range(index_pages):
        offset = page_idx * 25
        path = "/jforum/forums/show/47.page" if offset == 0 else f"/jforum/forums/show/{offset}/47.page"
        page_html = fetch_html(path)
        if not page_html:
            break
        for tid, raw_title in re.findall(r'/jforum/posts/list/(\d+)\.page[^>]*>([^<]+)<', page_html):
            title = html.unescape(raw_title).strip()
            if title and title.lower() != "anonymous" and not title.isdigit() and len(title) > 6:
                if TITLE_KEYWORDS.search(title):
                    discovered.setdefault(tid, title)
        time.sleep(0.30)

    all_records: dict[str, dict[str, Any]] = {}
    for tid, title in list(discovered.items())[:max_threads]:
        for rec in parse_thread(tid, title):
            all_records[rec["id"]] = rec
        time.sleep(0.35)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8") as fh:
        for rec in all_records.values():
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    return list(all_records.values())


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default="/Users/soham/ibdp/college-chances/.cache/dcum_harvest.jsonl")
    parser.add_argument("--index-pages", type=int, default=16)
    parser.add_argument("--max-threads", type=int, default=38)
    args = parser.parse_args()
    rows = harvest(Path(args.output), args.index_pages, args.max_threads)
    with_stats = sum(1 for r in rows if r["stats"]["sat"] or r["stats"]["act"] or r["stats"]["gpa_uw"])
    print(json.dumps({"dcum_records": len(rows), "with_numeric_stats": with_stats, "output": args.output}))


if __name__ == "__main__":
    main()
