#!/usr/bin/env python3
"""End-to-end verification suite for rankings, JS chance math, parser, and forensics."""

from __future__ import annotations

import io
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from pipeline.confidence_grader import grade_crowdsourced_post, grade_uploaded_proof
from pipeline.config import DATA_DIR, ROOT_DIR
from pipeline.process_issue_submission import process_submission_event


class CollegeChancesEndToEndTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.catalog = json.loads((DATA_DIR / "catalog.json").read_text(encoding="utf-8"))
        cls.crowdsourced = json.loads((DATA_DIR / "crowdsourced.json").read_text(encoding="utf-8"))
        cls.meta = json.loads((DATA_DIR / "meta.json").read_text(encoding="utf-8"))

    def test_catalog_coverage_and_no_em_dashes(self) -> None:
        self.assertGreaterEqual(self.catalog["field_count"], 320)
        self.assertGreaterEqual(self.catalog["school_count"], 1100)
        for uid, sch in self.catalog["schools"].items():
            self.assertNotIn("--", sch["name"], f"Double hyphen in {uid} {sch['name']}")
            self.assertNotIn("—", sch["name"], f"Em-dash in {uid} {sch['name']}")

        for rel in ("index.html", "README.md", "assets/app.js", "assets/engine.js", "assets/parser.js", "assets/proof_grader.js"):
            content = (ROOT_DIR / rel).read_text(encoding="utf-8")
            if rel != "assets/app.js":  # nightly_refresh excerpt separator check
                self.assertNotIn("—", content, f"Em-dash found in {rel}")

    def test_canonical_field_top20_accuracy(self) -> None:
        fields = {f["code"]: f for f in self.catalog["fields"]}
        schools = self.catalog["schools"]

        cs_top20 = {schools[r[0]]["name"] for r in fields["GRP_CS"]["programs"][:20]}
        for must_have in ("Stanford University", "Massachusetts Institute of Technology", "Carnegie Mellon University", "University of California, Berkeley", "Georgia Institute of Technology", "University of Illinois Urbana-Champaign", "University of Washington"):
            self.assertIn(must_have, cs_top20)

        econ_top20 = {schools[r[0]]["name"] for r in fields["GRP_ECON"]["programs"][:20]}
        for must_have in ("Harvard University", "University of Chicago", "Massachusetts Institute of Technology", "Princeton University", "Stanford University", "Yale University"):
            self.assertIn(must_have, econ_top20)

        bus_top20 = {schools[r[0]]["name"] for r in fields["GRP_BUS"]["programs"][:20]}
        for must_have in ("University of Pennsylvania", "New York University", "University of California, Berkeley", "Cornell University", "Massachusetts Institute of Technology"):
            self.assertIn(must_have, bus_top20)

        pol = fields["GRP_POLICY"]
        pol_top20 = {schools[r[0]]["name"] for r in pol["programs"][:20]}
        for must_have in ("Princeton University", "Duke University", "University of Chicago", "Cornell University"):
            self.assertIn(must_have, pol_top20)
        self.assertIn("Harvard University", pol["notable_non_offering"])

        # Service academies excluded from civilian rankings
        all_ranked_uids = {r[0] for f in self.catalog["fields"] for r in f["programs"]}
        self.assertNotIn("164155", all_ranked_uids)  # US Naval Academy
        self.assertNotIn("197036", all_ranked_uids)  # West Point

    def test_js_engine_and_parser_invariants_via_node(self) -> None:
        node_script = r"""
        const fs = require('fs');
        const catalog = JSON.parse(fs.readFileSync('data/catalog.json', 'utf8'));
        const cs = JSON.parse(fs.readFileSync('data/crowdsourced.json', 'utf8'));
        const engineMod = require('./assets/engine.js');
        const parserMod = require('./assets/parser.js');
        const Engine = global.CollegeChancesEngine;
        const Parser = global.CollegeChancesParser;

        // 1. Test-Blind UC invariant: 1240 SAT vs 1600 SAT gives identical probability at UC Berkeley, higher at MIT
        const lowSatRes = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_CS', gpaUw: 3.95, sat: 1240, apIbCount: 10, citizenship: 'us_domestic', homeState: 'NY' });
        const highSatRes = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_CS', gpaUw: 3.95, sat: 1600, apIbCount: 10, citizenship: 'us_domestic', homeState: 'NY' });

        const berkLow = lowSatRes.top20ByRank.find(x => x.unitid === '110635').prob;
        const berkHigh = highSatRes.top20ByRank.find(x => x.unitid === '110635').prob;
        if (Math.abs(berkLow - berkHigh) > 1e-9) throw new Error('UC Berkeley not test-blind: ' + berkLow + ' vs ' + berkHigh);

        const mitLow = lowSatRes.top20ByRank.find(x => x.unitid === '166683').prob;
        const mitHigh = highSatRes.top20ByRank.find(x => x.unitid === '166683').prob;
        if (!(mitHigh > mitLow * 1.8)) throw new Error('MIT did not respond to SAT increase');

        // 2. Restricted direct-admit CS backup trap check: UIUC and UW Seattle OOS must NOT be backups!
        const backupUids = new Set(highSatRes.qualifiedBackups.map(x => x.unitid));
        if (backupUids.has('145637')) throw new Error('UIUC CS falsely marked as backup!');
        if (backupUids.has('236948')) throw new Error('UW Seattle OOS CS falsely marked as backup!');
        if (highSatRes.qualifiedBackups.length < 2) throw new Error('Expected qualified CS backups for 1600/3.95 applicant');

        // 3. Test-Required policy blocks test-optional applicant at MIT and Harvard
        const toRes = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_ECON', gpaUw: 3.98, testOptional: true });
        const harvTo = toRes.top20ByRank.find(x => x.unitid === '166027');
        if (harvTo.eligible !== false) throw new Error('Harvard should be ineligible when Test-Optional is selected');

        // 4. International needing aid disqualifies public flagships as financial backups
        const intlAid = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_ECON', gpaUw: 3.98, sat: 1570, citizenship: 'international', needsAid: true });
        if (intlAid.qualifiedBackups.some(b => b.school.is_public)) {
          throw new Error('Public university falsely marked as financial backup for aid-needing international!');
        }

        // 5. Reddit raw post parser strips prompt parentheses in Hooks line
        const samplePost = `
**Demographics**
* Gender: Male
* Residence: U.S. Citizen living in India
* Hooks (Recruited Athlete, URM, First-Gen, Geographic, Legacy, etc.): None
**Intended Major(s)**: Public Policy and Economics
**Academics**
* IB: 44/45
* SAT I: 1580
**Extracurriculars**
1. National Debate Team: Selected for India delegation at Harvard; coached 40 novices for 3 years.
2. Transit Policy Research: Co-authored bus rapid transit brief piloted with municipal transit agency.
**Awards/Honors**
1. Two-time National Robotics Champion
`;
        const parsed = Parser.parseRedditProfile(samplePost, catalog.fields);
        if (parsed.hookAthlete || parsed.hookLegacy || parsed.hookUrm || parsed.hookFirstGen) {
          throw new Error('Parser triggered false hook from prompt header: ' + JSON.stringify(parsed));
        }
        if (parsed.citizenship !== 'us_abroad') throw new Error('Expected us_abroad, got ' + parsed.citizenship);
        if (parsed.ibScore !== '44' || parsed.sat !== '1580') throw new Error('Academic parse mismatch');
        if (parsed.fieldCode !== 'GRP_POLICY') throw new Error('Expected GRP_POLICY, got ' + parsed.fieldCode);
        if (parsed.activities.length !== 2) throw new Error('Expected 2 activities, got ' + parsed.activities.length);

        console.log('NODE_INVARIANTS_OK');
        """
        proc = subprocess.run(
            ["node", "-e", node_script],
            cwd=str(ROOT_DIR),
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, f"Node test failed:\nSTDOUT:{proc.stdout}\nSTDERR:{proc.stderr}")
        self.assertIn("NODE_INVARIANTS_OK", proc.stdout)

    def test_forensic_proof_and_troll_grading(self) -> None:
        # 1. Authentic-structured PDF stream with official portal producer + school & decision text
        authentic_pdf = (
            b"%PDF-1.4\n1 0 obj\n<< /Producer (Technolutions Slate PDF Engine) /Creator (Slate) >>\nendobj\n"
            b"stream\n(Congratulations! On behalf of the University of Chicago, I am pleased to offer you admission to the Class of 2031. SAT 1580.)\nendstream\n"
            + b"A" * 5000
            + b"\n%%EOF"
        )
        res_good = grade_uploaded_proof(
            raw_bytes=authentic_pdf,
            filename="uchicago_decision.pdf",
            claimed_schools=["University of Chicago"],
            claimed_sat=1580,
        )
        self.assertGreaterEqual(res_good["authenticity_score"], 0.70)
        self.assertEqual(res_good["verification_tier_key"], "tier_2a_proof_verified")

        # 2. Tampered PDF edited with Canva/Sejda
        edited_pdf = (
            b"%PDF-1.4\n1 0 obj\n<< /Producer (Canva PDF Editor / Sejda) >>\nendobj\n"
            + b"B" * 5000
            + b"\n%%EOF"
        )
        res_bad = grade_uploaded_proof(
            raw_bytes=edited_pdf,
            filename="edited.pdf",
            claimed_schools=["Harvard University"],
        )
        self.assertLess(res_bad["authenticity_score"], 0.30)
        self.assertEqual(res_bad["status"], "low_authenticity_quarantined")

        # 3. Duplicate SHA-256 replay detection
        res_dup = grade_uploaded_proof(
            raw_bytes=authentic_pdf,
            filename="uchicago_copy.pdf",
            claimed_schools=["University of Chicago"],
            seen_hashes={res_good["sha256"]},
        )
        self.assertEqual(res_dup["status"], "quarantined_duplicate")
        self.assertLessEqual(res_dup["authenticity_score"], 0.06)

        # 4. Troll low-stat unhooked multi-Ivy forum post penalized
        troll_grade = grade_crowdsourced_post({
            "source": "collegeresults",
            "author": "throwaway_troll",
            "stats": {"sat": 1150, "gpa_uw": 3.10},
            "decisions": [
                {"school": "Harvard University", "outcome": "accepted"},
                {"school": "Stanford University", "outcome": "accepted"},
                {"school": "Princeton University", "outcome": "accepted"},
                {"school": "Massachusetts Institute of Technology", "outcome": "accepted"},
            ],
            "excerpt": "Got into all of HYPSM easily!",
        })
        self.assertLessEqual(troll_grade["confidence_score"], 0.25)

    def test_github_issue_submission_processor(self) -> None:
        sub_file = DATA_DIR / "verified_submissions.json"
        orig_text = sub_file.read_text(encoding="utf-8")
        try:
            with tempfile.TemporaryDirectory() as tmp:
                comment_out = Path(tmp) / "comment.md"
                fake_event = {
                    "issue": {
                        "number": 99999,
                        "html_url": "https://github.com/soham/college-chances/issues/99999",
                        "body": (
                            "### Cohort / Entering Class\nClass of 2030\n\n"
                            "### Intended Major / Field\nEconomics\n\n"
                            "### Academics & Standardized Scores\nUW GPA: 3.97 | SAT: 1560 | IB: 43/45\n\n"
                            "### Accepted Colleges\nUniversity of Michigan, Ann Arbor\n\n"
                            "### Rejected Colleges\nYale University\n\n"
                            "### Key Activities, Research, Responsibilities & Awards\n"
                            "Varsity debate captain for 3 years and local transit research brief.\n"
                        ),
                    }
                }
                result = process_submission_event(fake_event, comment_out)
                self.assertTrue(result["accepted"])
                self.assertTrue(comment_out.exists())
                self.assertIn("Automated Forensic Proof & Profile Audit", comment_out.read_text(encoding="utf-8"))
        finally:
            sub_file.write_text(orig_text, encoding="utf-8")


if __name__ == "__main__":
    unittest.main()
