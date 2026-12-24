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
from pipeline.prerequisites import PREREQ_ARCHETYPES, resolve_prereq_archetype_for_field
from pipeline.process_issue_submission import process_submission_event


class CollegeChancesEndToEndTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.catalog = json.loads((DATA_DIR / "catalog.json").read_text(encoding="utf-8"))
        cls.crowdsourced = json.loads((DATA_DIR / "crowdsourced.json").read_text(encoding="utf-8"))
        cls.meta = json.loads((DATA_DIR / "meta.json").read_text(encoding="utf-8"))

    def test_catalog_coverage_and_no_em_dashes(self) -> None:
        self.assertGreaterEqual(self.catalog["field_count"], 331)
        self.assertGreaterEqual(self.catalog["school_count"], 1100)
        self.assertGreaterEqual(len(self.catalog.get("supported_curricula", [])), 14)
        self.assertEqual(len(self.catalog.get("prereq_archetypes", {})), 19)
        judgment_ids = {j["id"] for j in self.catalog.get("documented_judgments", [])}
        self.assertIn("J6_MULTI_CURRICULUM_CONCORDANCE", judgment_ids)
        self.assertIn("J7_SUBJECT_PREREQUISITE_GATES", judgment_ids)

        # Every single one of the 331 selectable fields (including UNDECIDED) must have a valid prerequisite archetype
        arch_keys = set(self.catalog["prereq_archetypes"].keys())
        for f in self.catalog["fields"]:
            self.assertIn(f.get("prereq_key"), arch_keys, f"Missing valid prereq_key on {f['code']}")

        field_prereqs = {f["code"]: f["prereq_key"] for f in self.catalog["fields"]}
        self.assertEqual(field_prereqs["UNDECIDED"], "undecided_core")
        self.assertEqual(field_prereqs["GRP_ENG_ALL"], "eng_phys_core")
        self.assertEqual(field_prereqs["CIP_1407"], "eng_chem_bio")
        self.assertEqual(field_prereqs["GRP_CS"], "cs_data_comp")
        self.assertEqual(field_prereqs["GRP_BUS"], "econ_quant_bus")
        self.assertEqual(field_prereqs["GRP_ECON"], "econ_quant_bus")
        self.assertEqual(field_prereqs["CIP_5138"], "nursing_clinical")
        self.assertEqual(field_prereqs["CIP_0402"], "arch_studio")
        self.assertEqual(field_prereqs["CIP_0403"], "policy_social_hum")
        self.assertEqual(field_prereqs["CIP_5009"], "arts_audition")
        self.assertEqual(field_prereqs["CIP_5007"], "arts_portfolio")
        self.assertEqual(field_prereqs["CIP_5010"], "applied_business")
        self.assertEqual(field_prereqs["CIP_4509"], "foreign_lang_ir")

        for uid, sch in self.catalog["schools"].items():
            self.assertNotIn("--", sch["name"], f"Double hyphen in {uid} {sch['name']}")
            self.assertNotIn("—", sch["name"], f"Em-dash in {uid} {sch['name']}")

        for rel in (
            "index.html",
            "README.md",
            "PRODUCT.md",
            "DESIGN.md",
            "assets/app.js",
            "assets/app_data.js",
            "assets/engine.js",
            "assets/engine_core.js",
            "assets/parser.js",
            "assets/proof_grader.js",
            "assets/styles.css",
            ".github/ISSUE_TEMPLATE/submit_profile.yml",
            "pipeline/curricula.py",
            "pipeline/prerequisites.py",
            "pipeline/config.py",
        ):
            content = (ROOT_DIR / rel).read_text(encoding="utf-8")
            self.assertNotIn("—", content, f"Em-dash found in {rel}")

        # Verify UI defaults to unseeded INITIAL_SEED_PROFILE (zero holistic signals seeded), separates Step 5 Distinction from Step 6 Holistic Signals & Step 7 Weights,
        # renames Submit Proof -> Submit a New Acceptance with Proof, and validates all DOM element bindings
        html = (ROOT_DIR / "index.html").read_text(encoding="utf-8")
        app_js = (ROOT_DIR / "assets/app.js").read_text(encoding="utf-8")
        app_data_js = (ROOT_DIR / "assets/app_data.js").read_text(encoding="utf-8")
        self.assertIn('id="curFields_ib_diploma" class="cur-field-group grid-2 hidden"', html)
        self.assertIn("applyPresetObject(INITIAL_SEED_PROFILE);", app_js)
        self.assertNotIn("applyPresetObject(PRESETS.ib_econ_policy);", app_js)
        self.assertNotIn('id="summaryBanner"', html)
        self.assertNotIn("kpiLeadProb", app_js)
        self.assertIn("Submit a New Acceptance with Proof", html)
        self.assertNotIn(">Submit Proof<", html)
        self.assertNotIn("Unattended Nightly Refresh", html)
        self.assertNotIn('id="btnTogglePaste"', html)
        self.assertNotIn('id="pasteBoxWrap"', html)
        self.assertIn('id="btnParseIntoSubmit"', html)
        self.assertIn("SAVED_DRAFT_KEY", app_js)

        # Verify ZERO holistic unit checkboxes and ZERO institutional hook checkboxes are pre-checked in HTML seed
        for chk_id in (
            "unitResearchCheck", "unitLeadershipCheck", "unitProjectCheck",
            "unitWorkCheck", "unitTeamCheck", "unitCoherenceCheck",
            "hookFirstGen", "hookLegacy", "hookAthlete", "hookQuestbridge", "hookFaculty",
        ):
            tag_line = [ln for ln in html.splitlines() if f'id="{chk_id}"' in ln][0]
            self.assertNotIn("checked", tag_line, f"{chk_id} must not be pre-checked in HTML seed")

        idx_s1 = html.index('id="secDemographics" data-step="1"')
        idx_s2 = html.index('id="secField" data-step="2"')
        idx_s3 = html.index('id="secAcademics" data-step="3"')
        idx_s4 = html.index('id="secPrereqs" data-step="4"')
        idx_s5 = html.index('id="secDistinction" data-step="5"')
        idx_s6 = html.index('id="secHolistic" data-step="6"')
        idx_s7 = html.index('id="secWeights" data-step="7"')
        self.assertTrue(idx_s1 < idx_s2 < idx_s3 < idx_s4 < idx_s5 < idx_s6 < idx_s7, "7-step wizard order mismatch")

        # Verify Institutional Hooks live inside Step 1 (Residency & Round) and NOT inside Step 6 (Holistic Portfolio)
        idx_hook_fg = html.index('id="hookFirstGen"')
        idx_hook_leg = html.index('id="hookLegacy"')
        self.assertTrue(idx_s1 < idx_hook_fg < idx_s2, "hookFirstGen must live inside Step 1 Residency & Round")
        self.assertTrue(idx_s1 < idx_hook_leg < idx_s2, "hookLegacy must live inside Step 1 Residency & Round")

        # Verify Wizard page inline samples, UChicago ED0/SSEN round option, up to 3 distinctions, and multi-major clarity banners exist
        self.assertIn('id="wizardSamplesStrip"', html)
        self.assertIn('data-wiz-preset="uchicago_ssen_policy"', html)
        self.assertIn('value="ED0_SSEN"', html)
        self.assertIn('id="distSlot1"', html)
        self.assertIn('id="distSlot2"', html)
        self.assertIn('id="distSlot3"', html)
        self.assertIn('id="holisticParagraphInput"', html)
        self.assertIn('id="multiFieldCanvasNotice"', html)
        self.assertIn('id="multiSelectionRulesBox"', html)
        self.assertIn("J8_UCHICAGO_SSEN_ED0", judgment_ids)

        # Verify every Reddit peer points to the Arctic Shift archive reader and carries a captured archive snapshot
        reddit_peers = [p for p in self.crowdsourced["peers"] if p["source"] in ("reddit_close_read", "collegeresults", "intltousa")]
        self.assertGreater(len(reddit_peers), 500)
        for rp in reddit_peers:
            self.assertIn("ihsoyct.github.io", rp["url"])
            self.assertIsInstance(rp.get("archive"), dict)
            self.assertTrue(rp["archive"].get("post_id"))
            self.assertIn("arctic-shift.photon-reddit.com/api/posts/ids?ids=", rp["archive"].get("arctic_api_url", ""))

        # Verify every static el("...") call in assets/app.js binds to an existing id in index.html or dynamic drawer button
        import re
        html_ids = set(re.findall(r'id="([^"]+)"', html))
        dynamic_ids = {"btnSwitchMergedGroup", "btnApplyCombinedWitPath", "witLeverListWrap"}
        js_ids = set(re.findall(r'\bel\("([A-Za-z0-9_\-]+)"\)', app_js + "\n" + app_data_js))
        missing_ids = js_ids - html_ids - dynamic_ids
        self.assertEqual(missing_ids, set(), f"Unbound DOM IDs in app.js: {missing_ids}")

        award_block = html.split('id="awardTierSelect"')[1].split("</select>")[0]
        for stem_contest in ("USAMO", "USACO", "AIME", "ISEF"):
            self.assertNotIn(stem_contest, award_block)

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
        for must_have in ("University of Pennsylvania", "New York University", "University of California, Berkeley", "Cornell University", "Massachusetts Institute of Technology", "University of Michigan, Ann Arbor", "University of Virginia", "Georgetown University"):
            self.assertIn(must_have, bus_top20)
        self.assertNotIn("University of Maryland, College Park", bus_top20)

        eng_top20 = {schools[r[0]]["name"] for r in fields["GRP_ENG_ALL"]["programs"][:20]}
        for must_have in ("Massachusetts Institute of Technology", "Stanford University", "California Institute of Technology", "Georgia Institute of Technology", "University of Illinois Urbana-Champaign", "University of Michigan, Ann Arbor"):
            self.assertIn(must_have, eng_top20)
        self.assertNotIn("University of Maryland, College Park", eng_top20)
        self.assertNotIn("Northeastern University", eng_top20)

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

        // 7. All-Majors Subject-Prerequisite Gates & Practitioner Traps
        // 7a. Engineering without Physics or without Calculus must disqualify all Engineering backups
        const engNoPhys = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_ENG_ALL', gpaUw: 3.98, sat: 1570, mathLevel: 'advanced_calc', hasPhysics: false, hasChemistry: true });
        if (engNoPhys.qualifiedBackups.length !== 0 || engNoPhys.fieldPrereqReadiness.status !== 'deficit') {
          throw new Error('Engineering without Physics should have 0 backups and deficit status');
        }
        const chemEngNoChem = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'CIP_1407', gpaUw: 3.98, sat: 1570, mathLevel: 'advanced_calc', hasPhysics: true, hasChemistry: false });
        if (chemEngNoChem.qualifiedBackups.length !== 0 || chemEngNoChem.fieldPrereqReadiness.status !== 'deficit') {
          throw new Error('Chemical Engineering without Chemistry should have 0 backups');
        }

        // 7b. Caltech (110404) & Harvey Mudd (115409) strict institutional STEM core gate
        const caltechMissingChem = chemEngNoChem.top20ByRank.find(x => x.unitid === '110404');
        if (caltechMissingChem && caltechMissingChem.eligible !== false) {
          throw new Error('Caltech must be ineligible when Chemistry is missing');
        }

        // 7c. Computer Science practitioner trap: Advanced Calculus + Physics (no HS CS) beats Pre-Calculus + HS CS (no Physics)
        const csCalcPhys = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_CS', gpaUw: 3.96, sat: 1560, mathLevel: 'advanced_calc', hasPhysics: true, hasCsCourse: false });
        const csCodingNoCalc = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_CS', gpaUw: 3.96, sat: 1560, mathLevel: 'precalc_trig', hasPhysics: false, hasCsCourse: true });
        const mitCalc = csCalcPhys.top20ByRank.find(x => x.unitid === '166683').prob;
        const mitNoCalc = csCodingNoCalc.top20ByRank.find(x => x.unitid === '166683').prob;
        if (!(mitCalc > mitNoCalc * 3.0)) {
          throw new Error('MIT CS Calculus+Physics advantage failed: ' + mitCalc + ' vs ' + mitNoCalc);
        }

        // 7d. Wharton (215062) Business Calculus expectation
        const busCalc = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_BUS', gpaUw: 3.97, sat: 1560, mathLevel: 'advanced_calc' });
        const busNoCalc = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_BUS', gpaUw: 3.97, sat: 1560, mathLevel: 'precalc_trig' });
        const whartonCalc = busCalc.top20ByRank.find(x => x.unitid === '215062').prob;
        const whartonNoCalc = busNoCalc.top20ByRank.find(x => x.unitid === '215062').prob;
        if (!(whartonCalc > whartonNoCalc * 1.8)) {
          throw new Error('Wharton Calculus readiness check failed: ' + whartonCalc + ' vs ' + whartonNoCalc);
        }

        // 7e. Direct-Admit Nursing (CIP_5138) Chemistry gate
        const nursNoChem = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'CIP_5138', gpaUw: 3.95, sat: 1510, hasBiology: true, hasChemistry: false });
        const nursFull = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'CIP_5138', gpaUw: 3.95, sat: 1510, hasBiology: true, hasChemistry: true });
        if (nursNoChem.qualifiedBackups.length !== 0 || nursFull.qualifiedBackups.length < 2) {
          throw new Error('Nursing Chemistry prerequisite backup gate failed');
        }

        // 7f. Architecture (CIP_0402) Portfolio gate & Music (CIP_5009) Audition gate
        const archNoPort = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'CIP_0402', gpaUw: 3.94, sat: 1520, artSupplement: 'none' });
        const archWithPort = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'CIP_0402', gpaUw: 3.94, sat: 1520, artSupplement: 'portfolio_ready' });
        if (archNoPort.qualifiedBackups.length !== 0 || archWithPort.qualifiedBackups.length < 1) {
          throw new Error('Architecture portfolio backup gate failed');
        }
        const musNoAud = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'CIP_5009', gpaUw: 3.94, sat: 1500, artSupplement: 'none' });
        const musWithAud = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'CIP_5009', gpaUw: 3.94, sat: 1500, artSupplement: 'audition_ready' });
        if (musNoAud.qualifiedBackups.length !== 0 || musWithAud.qualifiedBackups.length < 1 || !musWithAud.qualifiedBackups[0].backupVerdict.includes('Audition')) {
          throw new Error('Music audition backup gate failed');
        }

        // 7g. University of California A-G Foreign Language / Lab Science deficiency
        const ucFull = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_ECON', gpaUw: 3.98, sat: 1550, citizenship: 'us_domestic', homeState: 'CA', foreignLanguageYears: 3 });
        const ucNoLang = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_ECON', gpaUw: 3.98, sat: 1550, citizenship: 'us_domestic', homeState: 'CA', foreignLanguageYears: 1 });
        const berkFull = ucFull.top20ByRank.find(x => x.unitid === '110635').prob;
        const berkNoLang = ucNoLang.top20ByRank.find(x => x.unitid === '110635').prob;
        if (!(berkFull > berkNoLang * 2.5)) {
          throw new Error('UC Berkeley A-G World Language deficiency check failed: ' + berkFull + ' vs ' + berkNoLang);
        }

        // 7h. Parser coursework extraction: pure-STEM A-Levels applying to History vs Indian PCB applying to Engineering
        const pStemHist = Parser.parseRedditProfile('Residence: UK (International)\nIntended Major: History\nA-Levels: A*A*A in Maths, Further Maths, Physics\nSAT: 1560', catalog.fields);
        if (pStemHist.mathLevel !== 'advanced_calc' || pStemHist.hasHumanitiesCore !== false) {
          throw new Error('Pure-STEM A-Level subject extraction failed: ' + JSON.stringify(pStemHist));
        }
        const histEval = Engine.rankFieldForProfile(catalog, cs, pStemHist);
        if (histEval.fieldPrereqReadiness.status !== 'deficit') {
          throw new Error('History major with zero senior humanities subjects should flag deficit');
        }

        const pPcbEng = Parser.parseRedditProfile('Residence: India (International)\nIntended Major: Mechanical Engineering\nCBSE PCB stream: Class 10 96%, Class 12 95.5%\nSAT: 1540', catalog.fields);
        if (pPcbEng.mathLevel !== 'precalc_trig' || !pPcbEng.hasBiology || !pPcbEng.hasChemistry) {
          throw new Error('Indian PCB stream extraction failed: ' + JSON.stringify(pPcbEng));
        }
        const pcbEngEval = Engine.rankFieldForProfile(catalog, cs, pPcbEng);
        if (pcbEngEval.fieldPrereqReadiness.status !== 'deficit' || pcbEngEval.qualifiedBackups.length !== 0) {
          throw new Error('Indian PCB without Class 12 Maths must flag deficit and 0 Engineering backups');
        }

        // 8. Heuristic Peer Percentage Match & 0/1-Data-Point Lifecycle Tests
        const csProfile = Engine.normalizeProfile({ fieldCode: 'GRP_CS', gpaUw: 3.96, sat: 1550, citizenship: 'us_domestic' });
        const csField = catalog.fields.find(f => f.code === 'GRP_CS');
        const closePeer = {
          major: 'Computer Science',
          conf: 0.78,
          stats: { sat: 1550, gpa: 3.97, intl: false, hooks: [] },
          traits: ['personal_ownership', 'multi_year'],
          decisions: [{ school: 'Cornell University', outcome: 'accepted' }]
        };
        const distantIncompletePeer = {
          major: 'English Literature',
          conf: 0.90,
          stats: { sat: null, gpa: null, intl: true, hooks: ['athlete'] },
          traits: [],
          decisions: [{ school: 'Cornell University', outcome: 'accepted' }]
        };
        const simClose = Engine.computePeerSimilarity(csProfile, csField, closePeer, false);
        const simDistant = Engine.computePeerSimilarity(csProfile, csField, distantIncompletePeer, false);
        if (!(simClose.matchPct >= 90 && simDistant.matchPct <= 35)) {
          throw new Error('Peer heuristic match calibration failed: ' + simClose.matchPct + ' vs ' + simDistant.matchPct);
        }
        if (Engine.findSimilarPeers(csProfile, csField, null, [], 5, false).length !== 0) {
          throw new Error('Zero-peer pool should return empty array');
        }
        const onePool = Engine.findSimilarPeers(csProfile, csField, 'Cornell University', [closePeer], 5, false);
        if (onePool.length !== 1 || onePool[0].matchPct !== simClose.matchPct) {
          throw new Error('Single-peer pool failed');
        }

        // 9. Broad Free-Text Distinctive Activity Assessment & Sentence Truth Tests
        const richCivic = Engine.assessDistinctionText({
          distinctionTitle: 'Investigative Journalism Series on County Transit Contracts',
          distinctionDesc: 'Reported 6-part public-records investigation read by 18,000 residents over 3 years; cited by county board to revise bus contract.',
          awardTier: 'auto'
        });
        const vagueClub = Engine.assessDistinctionText({
          distinctionTitle: 'School History Club Member',
          distinctionDesc: 'Attended meetings.',
          awardTier: 'auto'
        });
        if (richCivic.effectiveTier !== 'national' || !richCivic.domainLabel.includes('Journalism')) {
          throw new Error('Non-STEM civic distinction assessment failed: ' + JSON.stringify(richCivic));
        }
        if (vagueClub.effectiveTier !== 'school_local' || richCivic.coachingHint === vagueClub.coachingHint) {
          throw new Error('Sentence truth test failed for distinction coaching hint');
        }
        const manualOverride = Engine.assessDistinctionText({
          distinctionTitle: richCivic.title,
          distinctionDesc: richCivic.description,
          awardTier: 'school_local'
        });
        if (!manualOverride.isManualOverride || manualOverride.effectiveTier !== 'school_local') {
          throw new Error('Manual distinction scope override failed');
        }

        const evalWithCivic = Engine.rankFieldForProfile(catalog, cs, {
          fieldCode: 'GRP_POLICY',
          gpaUw: 3.95,
          sat: 1550,
          distinctionTitle: richCivic.title,
          distinctionDesc: richCivic.description,
          awardTier: 'auto'
        });
        const evalBlankAct = Engine.rankFieldForProfile(catalog, cs, {
          fieldCode: 'GRP_POLICY',
          gpaUw: 3.95,
          sat: 1550,
          awardTier: 'none',
          traitOwnership: false,
          traitMultiYear: false,
          traitCoherence: false
        });
        const uchCivic = evalWithCivic.top20ByRank.find(x => x.unitid === '144050').prob;
        const uchBlank = evalBlankAct.top20ByRank.find(x => x.unitid === '144050').prob;
        if (!(uchCivic > uchBlank * 1.25)) {
          throw new Error('Free-text civic distinction did not lift selective policy odds: ' + uchCivic + ' vs ' + uchBlank);
        }

        // 10. Undecided & Multi-Field (0, 1, and N candidate fields) + Strict Holistic Signal Separation
        const undecRes = Engine.rankFieldForProfile(catalog, cs, {
          fieldMode: 'undecided',
          gpaUw: 3.94,
          sat: 1520,
          citizenship: 'us_domestic',
          homeState: 'IL',
          distinctionTitle: richCivic.title,
          distinctionDesc: richCivic.description,
          traitOwnership: false,
          traitMultiYear: false,
          traitResponsibility: false,
          traitCoherence: false,
          traitResearch: false,
          traitAdoption: false
        });
        if (undecRes.fieldMeta.code !== 'UNDECIDED' || undecRes.top20ByRank.length !== 20 || undecRes.qualifiedBackups.length < 3) {
          throw new Error('UNDECIDED field evaluation failed');
        }
        // Step 5 Distinction text must NOT override explicit false Step 6 holistic trait checkboxes
        if (undecRes.profile.traits.personal_ownership || undecRes.profile.traits.multi_year || undecRes.profile.traits.thematic_coherence) {
          throw new Error('Step 5 Distinction leaked into explicit false Step 6 holistic traits!');
        }
        // Lifecycle: 0 candidate fields in multi mode falls back gracefully to UNDECIDED; 1 candidate field evaluates that exact single field
        const multiZero = Engine.rankFieldForProfile(catalog, cs, { fieldMode: 'multi', candidateFieldCodes: [], gpaUw: 3.92, sat: 1500 });
        if (multiZero.fieldMeta.code !== 'UNDECIDED') throw new Error('0-field multi mode did not fall back to UNDECIDED');
        const multiOne = Engine.rankFieldForProfile(catalog, cs, { fieldMode: 'multi', candidateFieldCodes: ['GRP_ECON'], gpaUw: 3.92, sat: 1500 });
        if (multiOne.fieldMeta.code !== 'GRP_ECON') throw new Error('1-field multi mode did not resolve to GRP_ECON');

        // Multi-field (N=3: Economics, Computer Science, Engineering) enforces combined prerequisites and blocks UIUC as an unconditional backup due to CS cap
        const multiThree = Engine.rankFieldForProfile(catalog, cs, {
          fieldMode: 'multi',
          candidateFieldCodes: ['GRP_ECON', 'GRP_CS', 'GRP_ENG_ALL'],
          gpaUw: 3.95,
          sat: 1540,
          mathLevel: 'advanced_calc',
          hasPhysics: false,
          citizenship: 'us_domestic',
          homeState: 'IL'
        });
        if (multiThree.fieldMeta.code !== 'MULTI_EXPLORE' || multiThree.fieldPrereqReadiness.status !== 'deficit') {
          throw new Error('Multi-field with Engineering and no Physics must flag prerequisite deficit');
        }
        const multiThreeReady = Engine.rankFieldForProfile(catalog, cs, {
          fieldMode: 'multi',
          candidateFieldCodes: ['GRP_ECON', 'GRP_CS'],
          gpaUw: 3.96,
          sat: 1550,
          mathLevel: 'advanced_calc',
          hasPhysics: true,
          citizenship: 'us_domestic',
          homeState: 'NY'
        });
        if (multiThreeReady.qualifiedBackups.some(b => b.unitid === '145637')) {
          throw new Error('UIUC cannot be an unconditional multi-field backup when Computer Science is one of the N selected fields');
        }
        if (multiThreeReady.qualifiedBackups.length < 2) {
          throw new Error('Expected genuine multi-field backups across Econ + CS');
        }

        // 11. Editable Top-20 Ranking Weights (0-fallback, default parity, and live re-ranking)
        const zeroW = Engine.normalizeRankingWeights({ research: 0, selectivity: 0, resources: 0, earnings: 0 });
        if (!zeroW.isZeroFallback || zeroW.pct.research !== 25) throw new Error('Zero-weight fallback failed');

        const busResHeavy = Engine.rankFieldForProfile(catalog, cs, {
          fieldCode: 'GRP_BUS',
          gpaUw: 3.95,
          sat: 1540,
          rankingWeights: { research: 95, selectivity: 5, resources: 0, earnings: 0 }
        });
        const busPayHeavy = Engine.rankFieldForProfile(catalog, cs, {
          fieldCode: 'GRP_BUS',
          gpaUw: 3.95,
          sat: 1540,
          rankingWeights: { research: 0, selectivity: 5, resources: 0, earnings: 95 }
        });
        const resOrder = busResHeavy.top20ByRank.map(x => x.unitid).join(',');
        const payOrder = busPayHeavy.top20ByRank.map(x => x.unitid).join(',');
        if (resOrder === payOrder) {
          throw new Error('Changing Top-20 pillar weights from 95% Research to 95% Graduate Pay failed to reorder rankings');
        }

        // 12. What It Takes Counterfactual Simulator & Sentence Truth Tests
        // 12a. Test-Optional applicant at Test-Required MIT (166683): testing lever must clear blocker
        const witMitBlocked = Engine.simulateWhatItTakes('166683', {
          fieldCode: 'GRP_CS',
          gpaUw: 3.98,
          testOptional: true,
          mathLevel: 'advanced_calc',
          hasPhysics: true,
          hasChemistry: true
        }, catalog, cs);
        const mitTestLever = witMitBlocked.levers.find(l => l.id === 'testing');
        if (!mitTestLever || !mitTestLever.clearsBlocker || !mitTestLever.newEligible || !(mitTestLever.newProb > 0.02)) {
          throw new Error('What It Takes failed to detect Test-Required blocker clearance at MIT');
        }

        // 12b. Test-Blind UC Berkeley (110635): testing lever must report 0.0 delta
        const witBerk = Engine.simulateWhatItTakes('110635', {
          fieldCode: 'GRP_ECON',
          gpaUw: 3.85,
          sat: 1320
        }, catalog, cs);
        const berkTestLever = witBerk.levers.find(l => l.id === 'testing');
        if (!berkTestLever || berkTestLever.actionable !== false || Math.abs(berkTestLever.delta) > 1e-9) {
          throw new Error('What It Takes must show 0 impact for SAT at Test-Blind UC Berkeley');
        }

        // 12c. Sentence truth test: Strong applicant vs lower-stat applicant at an accessible backup (Purdue First-Year Engineering 243780)
        const witPurdueAlreadyIn = Engine.simulateWhatItTakes('243780', {
          fieldCode: 'GRP_ENG_ALL',
          gpaUw: 3.98,
          sat: 1560,
          apIbCount: 11,
          mathLevel: 'advanced_calc',
          hasPhysics: true,
          hasChemistry: true,
          round: 'EA',
          awardTier: 'state_regional',
          traitOwnership: true,
          traitMultiYear: true,
          traitCoherence: true
        }, catalog, cs);
        const witPurdueNeedsMove = Engine.simulateWhatItTakes('243780', {
          fieldCode: 'GRP_ENG_ALL',
          gpaUw: 3.68,
          sat: 1340,
          apIbCount: 4,
          mathLevel: 'precalc_trig',
          hasPhysics: false,
          hasChemistry: true,
          round: 'RD'
        }, catalog, cs);
        if (!witPurdueAlreadyIn.alreadyMeetsTarget || witPurdueNeedsMove.alreadyMeetsTarget) {
          throw new Error('Sentence truth test failed on Purdue alreadyMeetsTarget: ' + witPurdueAlreadyIn.baseline.prob + ' vs ' + witPurdueNeedsMove.baseline.prob);
        }
        if (!(witPurdueNeedsMove.combinedPath.finalProb > witPurdueNeedsMove.baseline.prob + 0.25)) {
          throw new Error('Combined path at Purdue did not lift probability substantially');
        }

        // 13. Regression Test: Monotonicity at UChicago (144050) across ALL holistic units, legacy traits, SAT steps & up to 3 distinctions
        for (const fCode of ['GRP_CS', 'GRP_ECON', 'GRP_POLICY', 'UNDECIDED']) {
          for (const rnd of ['RD', 'EA', 'ED', 'ED0_SSEN']) {
            const baseP = {
              fieldCode: fCode,
              round: rnd,
              gpaUw: 3.95,
              apIbCount: 9,
              sat: 1530,
              citizenship: 'us_domestic',
              homeState: 'NJ'
            };
            const rBase = Engine.rankFieldForProfile(catalog, cs, baseP).allEvaluated.find(x => x.unitid === '144050');
            if (!rBase) continue;

            // Legacy project ownership and job/coaching responsibility must STRICTLY INCREASE UChicago probability and low80
            const rOwn = Engine.rankFieldForProfile(catalog, cs, { ...baseP, traitOwnership: true }).allEvaluated.find(x => x.unitid === '144050');
            const rResp = Engine.rankFieldForProfile(catalog, cs, { ...baseP, traitResponsibility: true }).allEvaluated.find(x => x.unitid === '144050');
            if (!(rOwn.prob > rBase.prob && rOwn.low80 > rBase.low80)) {
              throw new Error(`UChicago project ownership dropped/stalled [${fCode} ${rnd}]: ${rBase.prob} -> ${rOwn.prob}`);
            }
            if (!(rResp.prob > rBase.prob && rResp.low80 > rBase.low80)) {
              throw new Error(`UChicago job/coaching duty dropped/stalled [${fCode} ${rnd}]: ${rBase.prob} -> ${rResp.prob}`);
            }

            // Unified 6-unit Holistic Portfolio: each unit and higher level must strictly increase probability
            for (const unitKey of Object.keys(Engine.HOLISTIC_PORTFOLIO_UNITS)) {
              const spec = Engine.HOLISTIC_PORTFOLIO_UNITS[unitKey];
              let prevProb = rBase.prob;
              for (const lvlKey of Object.keys(spec.levels)) {
                const rUnit = Engine.rankFieldForProfile(catalog, cs, {
                  ...baseP,
                  holisticMode: 'structured',
                  holisticUnits: { [unitKey]: { enabled: true, level: lvlKey } }
                }).allEvaluated.find(x => x.unitid === '144050');
                if (!(rUnit.prob > prevProb)) {
                  throw new Error(`UChicago holistic unit non-monotonic [${fCode} ${rnd} ${unitKey}:${lvlKey}]: ${prevProb} -> ${rUnit.prob}`);
                }
                prevProb = rUnit.prob;
              }
            }
          }
        }

        // SAT monotonicity at UChicago and yield-sensitive RD colleges (1480 < 1530 < 1560)
        const uch1480 = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'UNDECIDED', round: 'EA', gpaUw: 3.95, sat: 1480 }).allEvaluated.find(x => x.unitid === '144050').prob;
        const uch1530 = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'UNDECIDED', round: 'EA', gpaUw: 3.95, sat: 1530 }).allEvaluated.find(x => x.unitid === '144050').prob;
        const uch1560 = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'UNDECIDED', round: 'EA', gpaUw: 3.95, sat: 1560 }).allEvaluated.find(x => x.unitid === '144050').prob;
        if (!(uch1480 < uch1530 && uch1530 < uch1560)) {
          throw new Error(`UChicago SAT non-monotonic: ${uch1480}, ${uch1530}, ${uch1560}`);
        }

        // 14. UChicago ED0 / SSEN Round Progression & Guidance Check
        const uchRd = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_POLICY', round: 'RD', gpaUw: 3.96, sat: 1560 }).allEvaluated.find(x => x.unitid === '144050');
        const uchEa = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_POLICY', round: 'EA', gpaUw: 3.96, sat: 1560 }).allEvaluated.find(x => x.unitid === '144050');
        const uchEd = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_POLICY', round: 'ED', gpaUw: 3.96, sat: 1560 }).allEvaluated.find(x => x.unitid === '144050');
        const uchSsen = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_POLICY', round: 'ED0_SSEN', gpaUw: 3.96, sat: 1560 }).allEvaluated.find(x => x.unitid === '144050');
        if (!(uchRd.prob < uchEa.prob && uchEa.prob < uchEd.prob && uchEd.prob < uchSsen.prob)) {
          throw new Error(`UChicago round progression failed: RD=${uchRd.prob}, EA=${uchEa.prob}, ED=${uchEd.prob}, SSEN=${uchSsen.prob}`);
        }
        if (!uchSsen.uchicagoSsenGuidance || !uchSsen.uchicagoSsenGuidance.commonAppRule.includes('Early Action')) {
          throw new Error('Missing verified UChicago SSEN Common App Early Action guidance');
        }
        const witUchicago = Engine.simulateWhatItTakes('144050', { fieldCode: 'GRP_POLICY', round: 'EA', gpaUw: 3.96, sat: 1560 }, catalog, cs);
        const uchRoundLever = witUchicago.levers.find(l => l.id === 'round');
        if (!uchRoundLever || !uchRoundLever.proposedMove.includes('ED0 / SSEN') || !(uchRoundLever.delta > 0.04)) {
          throw new Error('What It Takes at UChicago failed to propose ED0 / SSEN');
        }
        const uchHooksLever = witUchicago.levers.find(l => l.id === 'hooks_context');
        if (!uchHooksLever || uchHooksLever.stepNum !== 1) {
          throw new Error('Hooks structural context must belong to Step 1 in What It Takes');
        }

        // 15. Up to 3 Distinctive Qualifications (0 < 1 < 2 < 3 strict progression)
        const d0 = Engine.rankFieldForProfile(catalog, cs, { fieldCode: 'GRP_ECON', gpaUw: 3.95, sat: 1550 }).allEvaluated.find(x => x.unitid === '144050').prob;
        const d1 = Engine.rankFieldForProfile(catalog, cs, {
          fieldCode: 'GRP_ECON', gpaUw: 3.95, sat: 1550,
          distinctionTitle: 'National Policy Brief', distinctionDesc: 'Adopted by municipal transit agency across 12 stations over 2 years.'
        }).allEvaluated.find(x => x.unitid === '144050').prob;
        const d2 = Engine.rankFieldForProfile(catalog, cs, {
          fieldCode: 'GRP_ECON', gpaUw: 3.95, sat: 1550,
          distinctionTitle: 'National Policy Brief', distinctionDesc: 'Adopted by municipal transit agency across 12 stations over 2 years.',
          distinctionTitle2: 'All-State Symphony Principal Cellist', distinctionDesc2: 'Selected 1st chair statewide across 3 seasons.'
        }).allEvaluated.find(x => x.unitid === '144050').prob;
        const d3 = Engine.rankFieldForProfile(catalog, cs, {
          fieldCode: 'GRP_ECON', gpaUw: 3.95, sat: 1550,
          distinctionTitle: 'National Policy Brief', distinctionDesc: 'Adopted by municipal transit agency across 12 stations over 2 years.',
          distinctionTitle2: 'All-State Symphony Principal Cellist', distinctionDesc2: 'Selected 1st chair statewide across 3 seasons.',
          distinctionTitle3: 'Regional Macroeconomics Symposium Founder', distinctionDesc3: 'Organized 14-school contest for 450 students over 2 years.'
        }).allEvaluated.find(x => x.unitid === '144050').prob;
        if (!(d0 < d1 && d1 < d2 && d2 < d3)) {
          throw new Error(`Up-to-3 distinctions non-monotonic: d0=${d0}, d1=${d1}, d2=${d2}, d3=${d3}`);
        }

        // 16. Auto-Sense Holistic Paragraph & Multi-Major Selection Explanation Truth Tests
        const sensedEmpty = Engine.autoSenseHolisticParagraph('', 'Economics');
        const sensedRich = Engine.autoSenseHolisticParagraph(
          'Published an econometric transit research brief adopted by our city transit agency, served 3 years as Economics Club founder and president for 60 students, and worked 12 hrs/wk evening retail shifts.',
          'Economics'
        );
        if (sensedEmpty.activeCount !== 0 || sensedRich.activeCount < 3) {
          throw new Error('Auto-sense paragraph lifecycle test failed');
        }
        if (sensedRich.units.research.level !== 'external_adoption' || sensedRich.units.leadership.level !== 'founder_scaled' || sensedRich.units.work_service.level !== 'heavy_work_family') {
          throw new Error('Auto-sense paragraph unit level accuracy failed: ' + JSON.stringify(sensedRich.units));
        }
        if (!multiThreeReady.fieldMeta.multiSelectionExplain || multiThreeReady.fieldMeta.multiSelectionExplain.selectedCount !== 2) {
          throw new Error('Missing multiSelectionExplain metadata on multi-field evaluation');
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

    def test_sharded_bundles_lossless_and_edge_safe(self) -> None:
        import gzip
        from pipeline.bundle_shards import reassemble_sharded_bundles

        shards_dir = DATA_DIR / "shards"
        self.assertTrue((shards_dir / "manifest.json").exists(), "Missing data/shards/manifest.json")
        for shard_file in shards_dir.glob("*.json"):
            raw = shard_file.read_bytes()
            gz = gzip.compress(raw)
            self.assertLessEqual(
                len(raw),
                135_000,
                f"Shard {shard_file.name} raw size {len(raw)} exceeds 135 KB edge ceiling",
            )
            self.assertLessEqual(
                len(gz),
                22_000,
                f"Shard {shard_file.name} gzip size {len(gz)} exceeds 22 KB HTTP/2 stream ceiling",
            )

        for web_rel in (
            "index.html",
            "assets/styles.css",
            "assets/engine_core.js",
            "assets/engine.js",
            "assets/parser.js",
            "assets/proof_grader.js",
            "assets/app_data.js",
            "assets/app.js",
        ):
            web_gz = gzip.compress((ROOT_DIR / web_rel).read_bytes())
            self.assertLessEqual(
                len(web_gz),
                26_000,
                f"Web asset {web_rel} gzip size {len(web_gz)} exceeds 26 KB HTTP/2 stream ceiling",
            )

        reassembled_cat, reassembled_cs, reassembled_meta = reassemble_sharded_bundles(shards_dir)
        self.assertEqual(reassembled_cat["field_count"], self.catalog["field_count"])
        self.assertEqual(reassembled_cat["school_count"], self.catalog["school_count"])
        self.assertEqual(len(reassembled_cat["fields"]), len(self.catalog["fields"]))
        self.assertEqual(set(reassembled_cat["schools"].keys()), set(self.catalog["schools"].keys()))
        self.assertEqual(len(reassembled_cs["peers"]), len(self.crowdsourced["peers"]))
        self.assertEqual(reassembled_meta["field_count"], self.meta["field_count"])


if __name__ == "__main__":
    unittest.main()
