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
from pipeline.curricula import SUPPORTED_CURRICULA, concord_to_gpa4, extract_any_curriculum_from_text, parse_alevel_string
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
        self.assertGreaterEqual(len(self.catalog.get("supported_curricula", [])), 14)
        judgment_ids = {j["id"] for j in self.catalog.get("documented_judgments", [])}
        self.assertIn("J6_MULTI_CURRICULUM_CONCORDANCE", judgment_ids)

        for uid, sch in self.catalog["schools"].items():
            self.assertNotIn("--", sch["name"], f"Double hyphen in {uid} {sch['name']}")
            self.assertNotIn("—", sch["name"], f"Em-dash in {uid} {sch['name']}")

        for rel in (
            "index.html",
            "README.md",
            "assets/app.js",
            "assets/engine.js",
            "assets/parser.js",
            "assets/proof_grader.js",
            ".github/ISSUE_TEMPLATE/submit_profile.yml",
            "pipeline/curricula.py",
            "pipeline/config.py",
        ):
            content = (ROOT_DIR / rel).read_text(encoding="utf-8")
            self.assertNotIn("—", content, f"Em-dash found in {rel}")

        # Verify UI defaults to curriculum-neutral us_4_0 and hides IB inputs initially
        html = (ROOT_DIR / "index.html").read_text(encoding="utf-8")
        app_js = (ROOT_DIR / "assets/app.js").read_text(encoding="utf-8")
        self.assertIn('id="curFields_ib_diploma" class="cur-field-group grid-2 hidden"', html)
        self.assertIn("applyPresetObject(PRESETS.us_public_cs);", app_js)
        self.assertNotIn("applyPresetObject(PRESETS.ib_econ_policy);", app_js)

    def test_python_multi_curriculum_concordances(self) -> None:
        self.assertEqual(len(SUPPORTED_CURRICULA), 14)

        # UK A-Levels with subject names in parentheses must ignore letters inside subject words
        g_al, rig_al = parse_alevel_string("A* A* A (Maths, Further Maths, Economics)")
        self.assertGreaterEqual(g_al or 0.0, 3.98)
        self.assertGreaterEqual(rig_al, 9)
        g_abb, _ = parse_alevel_string("ABB")
        self.assertLess(g_abb or 4.0, 3.72)

        # Inverted German Abitur: 1.1 beats 2.4 strictly
        g_ab_top, _, _ = concord_to_gpa4("german_abitur", {"abiturScore": 1.1})
        g_ab_mid, _, _ = concord_to_gpa4("german_abitur", {"abiturScore": 2.4})
        self.assertEqual(g_ab_top, 4.00)
        self.assertLess(g_ab_mid, 3.55)

        # French Baccalaureat Mention Tres Bien (16.5/20 -> 3.96, not linear 3.30!)
        g_bac, _, _ = concord_to_gpa4("french_bac", {"bacScore20": 16.5})
        self.assertGreaterEqual(g_bac, 3.95)

        # Indian CBSE / ISC with Class 11 internal deflation
        g_ind, _, _ = concord_to_gpa4("india_board", {"india10Pct": 96.4, "india11Pct": 84.0, "india12Pct": 96.8})
        self.assertGreaterEqual(g_ind, 3.95)

        # IB /42 vs /45
        g_ib42, _, _ = concord_to_gpa4("ib_diploma", {"ibScore": 40, "ibMaxScale": 42})
        self.assertGreaterEqual(g_ib42, 3.96)

        # Canadian CEGEP R-Score, Australian ATAR, Swiss Matura, Gaokao, Custom Inverted
        self.assertEqual(concord_to_gpa4("canada_pct", {"cegepRScore": 35.2})[0], 4.00)
        self.assertEqual(concord_to_gpa4("australia_atar", {"atarScore": 99.35})[0], 4.00)
        self.assertEqual(concord_to_gpa4("swiss_6", {"swissScore6": 5.6})[0], 4.00)
        self.assertEqual(concord_to_gpa4("china_gaokao", {"gaokaoScore": 668, "gaokaoMax": 750})[0], 4.00)
        g_cinv_top, _, _ = concord_to_gpa4("custom_any", {"customScore": 1.15, "customMax": 1.0, "customPass": 5.0, "customInverted": True})
        g_cinv_low, _, _ = concord_to_gpa4("custom_any", {"customScore": 3.4, "customMax": 1.0, "customPass": 5.0, "customInverted": True})
        self.assertGreater(g_cinv_top, 3.93)
        self.assertLess(g_cinv_low, 3.10)

        # Free-text detection across curricula
        self.assertEqual(extract_any_curriculum_from_text("Predicted A-Levels: A*A*A in Maths, Econ, History")["curriculum"], "uk_alevel")
        self.assertEqual(extract_any_curriculum_from_text("German Abitur: 1.2 | SAT 1540")["curriculum"], "german_abitur")
        self.assertEqual(extract_any_curriculum_from_text("French Baccalaureat 17.2/20")["curriculum"], "french_bac")
        self.assertEqual(extract_any_curriculum_from_text("CBSE Class 10: 96%, Class 12: 95.4%")["curriculum"], "india_board")
        self.assertEqual(extract_any_curriculum_from_text("ATAR: 99.45")["curriculum"], "australia_atar")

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
        if (parsed.curriculum !== 'ib_diploma' || parsed.ibScore !== '44' || parsed.sat !== '1580') throw new Error('Academic parse mismatch: ' + JSON.stringify(parsed));
        if (parsed.fieldCode !== 'GRP_POLICY') throw new Error('Expected GRP_POLICY, got ' + parsed.fieldCode);
        if (parsed.activities.length !== 2) throw new Error('Expected 2 activities, got ' + parsed.activities.length);

        // 6. Multi-curriculum JS engine & parser checks (UK A-Levels, Indian CBSE, German Abitur, French Bac, Custom Inverted, Texas Top-5%)
        const alevelTop = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_ECON', curriculum: 'uk_alevel', alevelGrades: 'A*A*A (Maths, Further Maths, Econ)', gcseTopCount: 9, sat: 1550, citizenship: 'international' });
        const alevelMid = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_ECON', curriculum: 'uk_alevel', alevelGrades: 'ABB', sat: 1550, citizenship: 'international' });
        if (!(alevelTop.profile.gpa4 >= 3.98 && alevelMid.profile.gpa4 < 3.72)) {
          throw new Error('A-Level concordance failed: ' + alevelTop.profile.gpa4 + ' vs ' + alevelMid.profile.gpa4);
        }
        const uchTop = alevelTop.top20ByRank.find(x => x.unitid === '144050').prob;
        const uchMid = alevelMid.top20ByRank.find(x => x.unitid === '144050').prob;
        if (!(uchTop > uchMid * 1.4)) throw new Error('UChicago probability did not increase for A*A*A over ABB');

        const abTop = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_CS', curriculum: 'german_abitur', abiturScore: 1.1, sat: 1560 });
        const abLow = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_CS', curriculum: 'german_abitur', abiturScore: 2.5, sat: 1560 });
        if (!(abTop.profile.gpa4 === 4.0 && abLow.profile.gpa4 < 3.45)) throw new Error('German Abitur inverted scale failed');

        const cbseRes = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_ENG_ALL', curriculum: 'india_board', india10Pct: 96.2, india11Pct: 84.5, india12Pct: 96.8, sat: 1540 });
        if (!(cbseRes.profile.gpa4 >= 3.95)) throw new Error('Indian CBSE deflation-adjusted concordance failed: ' + cbseRes.profile.gpa4);

        const customInv = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_BIO', curriculum: 'custom_any', customScore: 1.2, customMax: 1.0, customPass: 5.0, customInverted: true, sat: 1530 });
        if (!(customInv.profile.gpa4 >= 3.93)) throw new Error('Custom inverted scale failed: ' + customInv.profile.gpa4);

        // Texas Resident Top-5% Statutory Rule: open major (Economics) vs restricted direct-admit major (Computer Science) at UT Austin (228778)
        const txEcon = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_ECON', curriculum: 'us_4_0', gpaUw: 3.94, classRankBand: 'top_5', sat: 1490, citizenship: 'us_domestic', homeState: 'TX' });
        const utEcon = txEcon.top20ByRank.find(x => x.unitid === '228778') || txEcon.qualifiedBackups.find(x => x.unitid === '228778');
        if (!utEcon || !utEcon.isBackup) throw new Error('Texas Top-5% resident should qualify UT Austin open-major Economics as a backup');

        const txCs = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_CS', curriculum: 'us_4_0', gpaUw: 3.94, classRankBand: 'top_5', sat: 1490, citizenship: 'us_domestic', homeState: 'TX' });
        if (txCs.qualifiedBackups.some(x => x.unitid === '228778')) {
          throw new Error('UT Austin Computer Science must remain disqualified as a guaranteed backup due to direct-admit CS cap');
        }
        if (!txCs.trapDisqualified.some(x => x.unitid === '228778')) {
          throw new Error('UT Austin Computer Science (#21) should appear in trapDisqualified audit list');
        }

        // Parser tests for UK A-Levels, German Abitur, Indian CBSE, and U.S. Class Rank
        const pUk = Parser.parseRedditProfile('Residence: International (UK)\nIntended Major: Economics\nA-Levels: A*A*A\nIGCSEs: 9 9s\nSAT: 1550', catalog.fields);
        if (pUk.curriculum !== 'uk_alevel' || pUk.citizenship !== 'international') throw new Error('UK parser failed: ' + JSON.stringify(pUk));

        const pDe = Parser.parseRedditProfile('Demographics: Germany\nIntended Major: Physics\nAbitur: 1.1\nSAT: 1560', catalog.fields);
        if (pDe.curriculum !== 'german_abitur' || pDe.abiturScore !== '1.1') throw new Error('Abitur parser failed: ' + JSON.stringify(pDe));

        const pIn = Parser.parseRedditProfile('Residence: India (International)\nIntended Major: Mechanical Engineering\nCBSE Class 10: 96.4%, Class 11: 85%, Class 12 Predicted: 97%\nSAT: 1550', catalog.fields);
        if (pIn.curriculum !== 'india_board' || pIn.india10Pct !== '96.4' || pIn.india12Pct !== '97') throw new Error('CBSE parser failed: ' + JSON.stringify(pIn));

        const pTx = Parser.parseRedditProfile('Residence: Texas\nClass Rank: 12/420\nIntended Major: Computer Science\nGPA: 3.96 UW / 4.52 W (11 APs)\nSAT: 1540', catalog.fields);
        if (pTx.curriculum !== 'us_4_0' || pTx.homeState !== 'TX' || pTx.classRankBand !== 'top_5' || pTx.apIbCount !== 11) {
          throw new Error('U.S. TX parser failed: ' + JSON.stringify(pTx));
        }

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
                # Test 1: Domestic U.S. Citizen taking IB must NOT be marked international
                fake_event = {
                    "issue": {
                        "number": 99999,
                        "html_url": "https://github.com/soham/college-chances/issues/99999",
                        "body": (
                            "### Cohort / Entering Class\nClass of 2030\n\n"
                            "### Intended Major / Field\nEconomics\n\n"
                            "### Citizenship & Residency Context\nU.S. Citizen / Permanent Resident (attending U.S. High School)\n\n"
                            "### High School Curriculum, Transcript Grades & Standardized Scores\nIB: 43/45 | SAT: 1560\n\n"
                            "### Accepted Colleges\nUniversity of Michigan, Ann Arbor\n\n"
                            "### Rejected Colleges\nYale University\n\n"
                            "### Key Activities, Research, Responsibilities & Awards\n"
                            "Varsity debate captain for 3 years and local transit research brief.\n"
                        ),
                    }
                }
                result = process_submission_event(fake_event, comment_out)
                self.assertTrue(result["accepted"])
                saved = json.loads(sub_file.read_text(encoding="utf-8"))
                rec1 = next(x for x in saved if x["id"] == "gh_issue_99999")
                self.assertFalse(rec1["stats"]["intl"], "Domestic IB student falsely marked international")
                self.assertGreaterEqual(rec1["stats"]["gpa"], 3.98)

                # Test 2: Non-U.S. A-Level submission without IB or 4.0 GPA
                fake_event_uk = {
                    "issue": {
                        "number": 99998,
                        "html_url": "https://github.com/soham/college-chances/issues/99998",
                        "body": (
                            "### Cohort / Entering Class\nClass of 2030\n\n"
                            "### Intended Major / Field\nComputer Science\n\n"
                            "### Citizenship & Residency Context\nInternational Non-U.S. Citizen\n\n"
                            "### High School Curriculum, Transcript Grades & Standardized Scores\nA-Levels: A*A*A | SAT: 1550\n\n"
                            "### Accepted Colleges\nGeorgia Institute of Technology\n\n"
                            "### Rejected Colleges\nMassachusetts Institute of Technology\n\n"
                            "### Key Activities, Research, Responsibilities & Awards\n"
                            "Built open-source compiler pass and led school computing society for 3 years.\n"
                        ),
                    }
                }
                res_uk = process_submission_event(fake_event_uk, comment_out)
                self.assertTrue(res_uk["accepted"])
                saved2 = json.loads(sub_file.read_text(encoding="utf-8"))
                rec2 = next(x for x in saved2 if x["id"] == "gh_issue_99998")
                self.assertTrue(rec2["stats"]["intl"])
                self.assertEqual(rec2["stats"]["cur"], "uk_alevel")
                self.assertGreaterEqual(rec2["stats"]["gpa"], 3.98)
                self.assertTrue(comment_out.exists())
                self.assertIn("Automated Forensic Proof & Profile Audit", comment_out.read_text(encoding="utf-8"))
        finally:
            sub_file.write_text(orig_text, encoding="utf-8")


if __name__ == "__main__":
    unittest.main()
