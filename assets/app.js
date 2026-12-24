/* Interactive Dashboard Controller for College Chances & Verifiable Backups. */

(function () {
  "use strict";

  const GITHUB_REPO = "soham/college-chances";
  const LOCAL_SUBS_KEY = "college_chances_local_submissions_v1";

  const EXT_LINK_SVG = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;
  const CLOSE_CHIP_SVG = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

  let CATALOG = null;
  let CROWDSOURCED = null;
  let META = null;
  let VERIFIED_SUBS = [];
  let DATA_LOADING = false;
  let DATA_LOAD_FAILED = false;
  const ASSET_CACHE_TAG = "20261224b";
  let HOLISTIC_MODE = "structured"; // "structured" | "paragraph"
  let VISIBLE_DISTINCTIONS = 1; // 1..3
  let ACTIVE_WIZ_SAMPLE = null;
  let FIELD_MODE = "single"; // "single" | "undecided" | "multi"
  let CANDIDATE_FIELDS = ["GRP_CS", "GRP_ECON"];
  let RANKING_WEIGHTS = { research: 48, selectivity: 30, resources: 10, earnings: 12 };
  let TOP20_SORT = "chance"; // "chance" | "rank"
  let CHART_SCOPE = "all"; // "all" | "top20"
  let ACTIVE_VIEW = "top20"; // "top20" | "backups" | "targets_traps" | "peers"
  let WORKBENCH_MODE = "wizard"; // "wizard" | "results"
  let WIZARD_STEP = 1; // 1..7
  let ACTIVE_EDIT_STEP = null; // null | 1..7 in results mode
  let LAST_EVAL = null;
  let EVAL_BY_UID = {};
  let OPEN_DRAWER_UID = null;
  let DRAWER_TAB = "audit"; // "audit" | "what_it_takes"
  let OPEN_ARCHIVE_PEER_ID = null;
  let LAST_PROOF_AUDIT = null;

  // Instant-subsequent-tooltip timer (Emil Kowalski pattern)
  let tooltipWarm = false;
  let tooltipWarmResetTimer = null;

  // Redaction canvas state
  let redactImg = null;
  let redactRects = [];
  let isDrawingRedact = false;
  let dragStart = null;

  const CURRICULUM_UI_META = {
    us_4_0: {
      group: "curFields_us_4_0",
      rigorLabel: "Advanced Courses (AP/DE)",
      defaultRigor: 8,
      showRank: true,
      subLabel: "Unweighted GPA (4.00)",
      subPlaceholder: "3.95",
      hint: "Standard 4.00 unweighted scale."
    },
    us_100: {
      group: "curFields_pct",
      pctLabel: "Numeric Average (0-100)",
      rigorLabel: "Advanced Courses (AP/Honors)",
      defaultRigor: 8,
      showRank: true,
      subLabel: "100-Point Average",
      subPlaceholder: "96.4",
      hint: "95.0+ maps to 4.00."
    },
    us_custom_scale: {
      group: "curFields_custom",
      advancedCustom: false,
      rigorLabel: "Advanced Courses (AP/Honors)",
      defaultRigor: 8,
      showRank: true,
      subLabel: "Score / Scale Max",
      subPlaceholder: "4.88/5.0",
      hint: "Unweighted scales out of 4.33, 5.0, 6.0, or 12.0."
    },
    uk_alevel: {
      group: "curFields_uk_alevel",
      rigorLabel: "A-Level Rigor Units (3 A-Levels = 9)",
      defaultRigor: 9,
      showRank: false,
      subLabel: "A-Level Grades",
      subPlaceholder: "A*A*A",
      hint: "Enter 3-5 predicted or final A-Level grades."
    },
    india_board: {
      group: "curFields_india_board",
      rigorLabel: "Stream Rigor Units (5 subjects = 8-10)",
      defaultRigor: 8,
      showRank: false,
      subLabel: "Class 10 / 12 Board %",
      subPlaceholder: "96.2%",
      hint: "Adjusts for internal Class 11 exam deflation."
    },
    canada_pct: {
      group: "curFields_pct",
      pctLabel: "Grade 12 U/M Average (%)",
      showCegep: true,
      rigorLabel: "# of Grade 12 U/M or AP Courses",
      defaultRigor: 8,
      showRank: false,
      subLabel: "Grade 12 % or R-Score",
      subPlaceholder: "95.5% or 34.8",
      hint: "Provincial senior % or Quebec CEGEP Cote R."
    },
    ib_diploma: {
      group: "curFields_ib_diploma",
      rigorLabel: "IB Rigor Units (3 HLs = 10; 4 HLs = 12)",
      defaultRigor: 10,
      showRank: false,
      subLabel: "IB Score (/45 or /42)",
      subPlaceholder: "43/45",
      hint: "Total out of 45 or 6-subject total out of 42."
    },
    french_bac: {
      group: "curFields_french_bac",
      rigorLabel: "Specialites Rigor (Bac = 9; BFI = 11)",
      defaultRigor: 9,
      showRank: false,
      subLabel: "Baccalaureat (/20)",
      subPlaceholder: "16.8/20",
      hint: "16.0+/20 Mention Tres Bien maps to 3.96-4.00."
    },
    german_abitur: {
      group: "curFields_german_abitur",
      rigorLabel: "Leistungskurse Rigor (Full Abitur = 9-10)",
      defaultRigor: 9,
      showRank: false,
      subLabel: "Abitur (1.0-4.0)",
      subPlaceholder: "1.1",
      hint: "Inverted scale: 1.0 highest, 4.0 passing."
    },
    china_gaokao: {
      group: "curFields_pct",
      pctLabel: "3-Yr High School Avg (%)",
      showGaokao: true,
      rigorLabel: "National Track + AP Rigor",
      defaultRigor: 9,
      showRank: false,
      subLabel: "HS % or Gaokao (/750)",
      subPlaceholder: "94% or 665/750",
      hint: "3-year transcript % and/or Gaokao score."
    },
    australia_atar: {
      group: "curFields_australia_atar",
      rigorLabel: "Senior Extension Subject Rigor",
      defaultRigor: 8,
      showRank: false,
      subLabel: "ATAR (0.00-99.95)",
      subPlaceholder: "99.30",
      hint: "99.0+ maps to 4.00; 97.5 maps to 3.95."
    },
    scale_10: {
      group: "curFields_scale_10",
      rigorLabel: "National Track Rigor Units",
      defaultRigor: 8,
      showRank: false,
      subLabel: "Average (/10.0)",
      subPlaceholder: "9.6/10",
      hint: "9.5-10.0 maps to 4.00; 9.0-9.4 maps to 3.90."
    },
    swiss_6: {
      group: "curFields_swiss_6",
      rigorLabel: "Federal Matura Rigor Units",
      defaultRigor: 9,
      showRank: false,
      subLabel: "Matura (/6.0)",
      subPlaceholder: "5.55/6.0",
      hint: "6.0 best, 5.5+ top honors, 4.0 passing."
    },
    custom_any: {
      group: "curFields_custom",
      advancedCustom: true,
      rigorLabel: "Advanced Course Units",
      defaultRigor: 8,
      showRank: true,
      subLabel: "Native Score & Scale",
      subPlaceholder: "18.2/20",
      hint: "Universal converter for any normal or inverted grading scale."
    }
  };

  const UNIT_DOM_MAP = [
    ["research", "unitResearchCheck", "unitResearchLevel"],
    ["leadership", "unitLeadershipCheck", "unitLeadershipLevel"],
    ["project", "unitProjectCheck", "unitProjectLevel"],
    ["work_service", "unitWorkCheck", "unitWorkLevel"],
    ["team", "unitTeamCheck", "unitTeamLevel"],
    ["coherence", "unitCoherenceCheck", "unitCoherenceLevel"]
  ];

  const SAMPLE_LABELS = {
    us_public_cs: "U.S. 4.0 + AP (Computer Science)",
    uchicago_ssen_policy: "UChicago ED0 / SSEN (Policy & Econ)",
    undecided_explore: "Exploring 3 Majors (Econ, Policy, CS)",
    us_to_polisci: "U.S. Test-Optional (First-Gen PoliSci)",
    uk_alevel_econ: "British GCE A-Levels (Economics)",
    india_cbse_eng: "Indian CBSE Board (Engineering)",
    euro_abitur_policy: "German Abitur 1.1 (Public Policy)",
    ib_biomed: "IB Diploma 43/45 (Biological Sciences)"
  };

  const PRESETS = {
    us_public_cs: {
      fieldMode: "single",
      fieldCode: "GRP_CS",
      citizenship: "us_domestic",
      homeState: "NJ",
      gender: "unspecified",
      schoolType: "public",
      round: "EA",
      needsAid: false,
      curriculum: "us_4_0",
      gpaUw: 3.96,
      gpaW: 4.52,
      apIbCount: 11,
      classRankBand: "top_5",
      mathLevel: "advanced_calc",
      hasPhysics: true,
      hasChemistry: true,
      hasBiology: true,
      hasCsCourse: true,
      hasHumanitiesCore: true,
      foreignLanguageYears: 3,
      artSupplement: "none",
      sat: 1550,
      act: "",
      testOptional: false,
      hookFirstGen: false,
      hookLegacy: false,
      legacySchool: "",
      hookAthlete: false,
      hookQuestbridge: false,
      hookFaculty: false,
      awardTier: "auto",
      distinctionTitle: "University Computer Vision Dataset Research & Workshop Co-Author",
      distinctionDesc: "Built Python dataset curation pipeline at state university vision lab over 2 years; co-authored peer-reviewed workshop poster.",
      awardTier2: "auto",
      distinctionTitle2: "USACO Gold Division & High School Algorithms Workshop Founder",
      distinctionDesc2: "Qualified for national computing Gold division and led weekly algorithms workshops for 45 students across 3 years.",
      holisticMode: "structured",
      holisticParagraph: "Co-authored a computer vision dataset workshop poster at a state university lab over 2 years, served 3 years as Computing Club president running weekly algorithms sessions for 45 students, and worked 8 hrs/wk as a paid middle-school math instructor.",
      holisticUnits: {
        research: { enabled: true, level: "published_mentored" },
        leadership: { enabled: true, level: "founder_scaled" },
        project: { enabled: true, level: "multi_year_users" },
        work_service: { enabled: true, level: "heavy_work_family" },
        team: { enabled: false, level: "multi_year_member" },
        coherence: { enabled: true, level: "deep_thread" }
      }
    },
    uchicago_ssen_policy: {
      fieldMode: "multi",
      fieldCode: "GRP_POLICY",
      candidateFieldCodes: ["GRP_POLICY", "GRP_ECON"],
      citizenship: "us_domestic",
      homeState: "IL",
      gender: "unspecified",
      schoolType: "public",
      round: "ED0_SSEN",
      needsAid: false,
      curriculum: "us_4_0",
      gpaUw: 3.96,
      gpaW: 4.48,
      apIbCount: 11,
      classRankBand: "top_5",
      mathLevel: "advanced_calc",
      hasPhysics: true,
      hasChemistry: true,
      hasBiology: true,
      hasCsCourse: false,
      hasHumanitiesCore: true,
      foreignLanguageYears: 4,
      artSupplement: "none",
      sat: 1560,
      act: "",
      testOptional: false,
      hookFirstGen: false,
      hookLegacy: false,
      legacySchool: "",
      hookAthlete: false,
      hookQuestbridge: false,
      hookFaculty: false,
      awardTier: "auto",
      distinctionTitle: "Municipal Bus Rapid Transit Wayfinding Audit Adopted by City Agency",
      distinctionDesc: "Conducted commuter station audit and GTFS headway brief over 2 years; recommendations piloted by municipal transit authority across 12 stations.",
      awardTier2: "auto",
      distinctionTitle2: "National Public Forum Debate Elimination Finalist & Youth Coach",
      distinctionDesc2: "Reached national elimination rounds and coached 35 middle- and high-school debaters weekly for 3 years.",
      holisticMode: "paragraph",
      holisticParagraph: "Completed UChicago Pre-College Summer Session in Public Policy, co-authored a municipal bus wayfinding research brief piloted by our city transit agency, founded a civic policy essay newsletter read by 1,600 subscribers over 2 years, and coached 35 novice debaters weekly for 3 years.",
      holisticUnits: {
        research: { enabled: true, level: "external_adoption" },
        leadership: { enabled: true, level: "founder_scaled" },
        project: { enabled: true, level: "multi_year_users" },
        work_service: { enabled: true, level: "multi_year_mentor" },
        team: { enabled: true, level: "captain_principal" },
        coherence: { enabled: true, level: "deep_thread" }
      }
    },
    us_to_polisci: {
      fieldMode: "single",
      fieldCode: "GRP_POLISCI",
      citizenship: "us_domestic",
      homeState: "VA",
      gender: "female",
      schoolType: "public",
      round: "RD",
      needsAid: true,
      curriculum: "us_4_0",
      gpaUw: 3.92,
      gpaW: 4.35,
      apIbCount: 9,
      classRankBand: "top_10",
      mathLevel: "precalc_trig",
      hasPhysics: false,
      hasChemistry: true,
      hasBiology: true,
      hasCsCourse: false,
      hasHumanitiesCore: true,
      foreignLanguageYears: 4,
      artSupplement: "none",
      sat: "",
      act: "",
      testOptional: true,
      hookFirstGen: true,
      hookLegacy: false,
      legacySchool: "",
      hookAthlete: false,
      hookQuestbridge: false,
      hookFaculty: false,
      awardTier: "auto",
      distinctionTitle: "Elected County School Board Student Advisory Delegate",
      distinctionDesc: "Elected to represent 14,000 high school students on county district policy reviews across 2 academic years.",
      awardTier2: "auto",
      distinctionTitle2: "15 hr/wk Grocery Cashier & Evening Sibling Caregiver",
      distinctionDesc2: "Worked 15 hours per week across 3 years while managing weekday evening household care for younger siblings.",
      holisticMode: "structured",
      holisticParagraph: "Represented 14,000 students for 2 years on the county school board advisory committee while working 15 hrs/wk evening grocery shifts and caring for younger siblings.",
      holisticUnits: {
        research: { enabled: false, level: "published_mentored" },
        leadership: { enabled: true, level: "multi_year_officer" },
        project: { enabled: false, level: "multi_year_users" },
        work_service: { enabled: true, level: "heavy_work_family" },
        team: { enabled: false, level: "multi_year_member" },
        coherence: { enabled: true, level: "connected" }
      }
    },
    uk_alevel_econ: {
      fieldMode: "single",
      fieldCode: "GRP_ECON",
      citizenship: "international",
      homeState: "",
      gender: "unspecified",
      schoolType: "private",
      round: "RD",
      needsAid: false,
      curriculum: "uk_alevel",
      alevelGrades: "A*A*A*A",
      gcseTopCount: 10,
      apIbCount: 11,
      classRankBand: "unranked",
      mathLevel: "advanced_calc",
      hasPhysics: true,
      hasChemistry: false,
      hasBiology: false,
      hasCsCourse: false,
      hasHumanitiesCore: true,
      foreignLanguageYears: 3,
      artSupplement: "none",
      sat: 1560,
      act: "",
      testOptional: false,
      hookFirstGen: false,
      hookLegacy: false,
      legacySchool: "",
      hookAthlete: false,
      hookQuestbridge: false,
      hookFaculty: false,
      awardTier: "auto",
      distinctionTitle: "Royal Economic Society Shortlisted UK Rail Elasticity Paper",
      distinctionDesc: "Analyzed Office of Rail and Road fare series in R over 2 years; shortlisted nationally in Royal Economic Society essay competition.",
      awardTier2: "auto",
      distinctionTitle2: "Founder of 12-School Sixth-Form Macroeconomics Symposium",
      distinctionDesc2: "Founded annual inter-school macroeconomics policy competition reaching 280 sixth-form students across 3 years.",
      holisticMode: "structured",
      holisticParagraph: "Shortlisted nationally for an empirical R paper on UK regional rail fare elasticity and founded a 12-school sixth-form macroeconomics symposium over 3 years.",
      holisticUnits: {
        research: { enabled: true, level: "published_mentored" },
        leadership: { enabled: true, level: "founder_scaled" },
        project: { enabled: false, level: "multi_year_users" },
        work_service: { enabled: true, level: "weekly_service" },
        team: { enabled: false, level: "multi_year_member" },
        coherence: { enabled: true, level: "deep_thread" }
      }
    },
    india_cbse_eng: {
      fieldMode: "single",
      fieldCode: "GRP_ENG_ALL",
      citizenship: "international",
      homeState: "",
      gender: "unspecified",
      schoolType: "private",
      round: "EA",
      needsAid: false,
      curriculum: "india_board",
      india10Pct: 96.6,
      india11Pct: 86.5,
      india12Pct: 96.2,
      apIbCount: 9,
      classRankBand: "unranked",
      mathLevel: "advanced_calc",
      hasPhysics: true,
      hasChemistry: true,
      hasBiology: false,
      hasCsCourse: true,
      hasHumanitiesCore: true,
      foreignLanguageYears: 3,
      artSupplement: "none",
      sat: 1550,
      act: "",
      testOptional: false,
      hookFirstGen: false,
      hookLegacy: false,
      legacySchool: "",
      hookAthlete: false,
      hookQuestbridge: false,
      hookFaculty: false,
      awardTier: "auto",
      distinctionTitle: "National Autonomous Robotics Competition Winner",
      distinctionDesc: "Led embedded motor-control PCB and sensor-fusion subsystem across 3 seasons to win national autonomous robotics finals.",
      awardTier2: "auto",
      distinctionTitle2: "14-Node Solar Air-Quality Network Adopted by Resident Association",
      distinctionDesc2: "Engineered and calibrated 14 low-cost particulate sensors piloted across 1,200 neighborhood households.",
      holisticMode: "structured",
      holisticParagraph: "Designed embedded PCBs as 3-year robotics subsystem captain, deployed a 14-node solar PM2.5 sensor research network adopted by a municipal resident association, and mentored junior robotics teams weekly.",
      holisticUnits: {
        research: { enabled: true, level: "external_adoption" },
        leadership: { enabled: true, level: "multi_year_officer" },
        project: { enabled: true, level: "external_adoption" },
        work_service: { enabled: true, level: "multi_year_mentor" },
        team: { enabled: true, level: "captain_principal" },
        coherence: { enabled: true, level: "deep_thread" }
      }
    },
    euro_abitur_policy: {
      fieldMode: "single",
      fieldCode: "GRP_POLICY",
      citizenship: "us_abroad",
      homeState: "",
      gender: "unspecified",
      schoolType: "public",
      round: "ED",
      needsAid: false,
      curriculum: "german_abitur",
      abiturScore: 1.1,
      apIbCount: 10,
      classRankBand: "unranked",
      mathLevel: "calc_1",
      hasPhysics: true,
      hasChemistry: true,
      hasBiology: true,
      hasCsCourse: false,
      hasHumanitiesCore: true,
      foreignLanguageYears: 4,
      artSupplement: "none",
      sat: 1560,
      act: "",
      testOptional: false,
      hookFirstGen: false,
      hookLegacy: false,
      legacySchool: "",
      hookAthlete: false,
      hookQuestbridge: false,
      hookFaculty: false,
      awardTier: "auto",
      distinctionTitle: "Regional Transit Headway Audit Adopted by Transport Authority",
      distinctionDesc: "Built open GTFS transit headway audit piloted with regional transport authority over 2 years.",
      awardTier2: "auto",
      distinctionTitle2: "3-Year Youth Debate Coach & Regional Tournament Director",
      distinctionDesc2: "Mentored 35 younger bilingual debaters weekly across 3 school years.",
      holisticMode: "structured",
      holisticParagraph: "Published an open GTFS transit audit piloted by our regional transport authority and coached 35 younger students weekly in debate for 3 years.",
      holisticUnits: {
        research: { enabled: true, level: "external_adoption" },
        leadership: { enabled: true, level: "multi_year_officer" },
        project: { enabled: true, level: "multi_year_users" },
        work_service: { enabled: true, level: "multi_year_mentor" },
        team: { enabled: true, level: "captain_principal" },
        coherence: { enabled: true, level: "deep_thread" }
      }
    },
    ib_biomed: {
      fieldMode: "single",
      fieldCode: "GRP_BIO",
      citizenship: "us_domestic",
      homeState: "CA",
      gender: "unspecified",
      schoolType: "public",
      round: "RD",
      needsAid: false,
      curriculum: "ib_diploma",
      ibScore: 43,
      ibMaxScale: 45,
      apIbCount: 10,
      classRankBand: "unranked",
      mathLevel: "calc_1",
      hasPhysics: false,
      hasChemistry: true,
      hasBiology: true,
      hasCsCourse: false,
      hasHumanitiesCore: true,
      foreignLanguageYears: 4,
      artSupplement: "none",
      sat: 1540,
      act: "",
      testOptional: false,
      hookFirstGen: false,
      hookLegacy: false,
      legacySchool: "",
      hookAthlete: false,
      hookQuestbridge: false,
      hookFaculty: false,
      awardTier: "auto",
      distinctionTitle: "Antimicrobial Peptide Wet-Lab Assay & Open Protocol",
      distinctionDesc: "Ran 2-year inhibition-zone replicates and published open wet-lab assay repository.",
      awardTier2: "auto",
      distinctionTitle2: "240-Hour Hospital Emergency Triage & Transport Volunteer",
      distinctionDesc2: "Completed weekly hospital emergency patient transport shifts across 3 years.",
      holisticMode: "structured",
      holisticParagraph: "Conducted a 2-year wet-lab antimicrobial peptide study, led school biology olympiad study group for 2 years, and completed 240 hours of weekly hospital emergency shifts.",
      holisticUnits: {
        research: { enabled: true, level: "published_mentored" },
        leadership: { enabled: true, level: "multi_year_officer" },
        project: { enabled: false, level: "multi_year_users" },
        work_service: { enabled: true, level: "multi_year_mentor" },
        team: { enabled: false, level: "multi_year_member" },
        coherence: { enabled: true, level: "connected" }
      }
    },
    undecided_explore: {
      fieldMode: "multi",
      fieldCode: "GRP_ECON",
      candidateFieldCodes: ["GRP_ECON", "GRP_POLICY", "GRP_CS"],
      citizenship: "us_domestic",
      homeState: "IL",
      gender: "unspecified",
      schoolType: "public",
      round: "RD",
      needsAid: false,
      curriculum: "us_4_0",
      gpaUw: 3.94,
      gpaW: 4.42,
      apIbCount: 10,
      classRankBand: "top_10",
      mathLevel: "advanced_calc",
      hasPhysics: true,
      hasChemistry: true,
      hasBiology: true,
      hasCsCourse: true,
      hasHumanitiesCore: true,
      foreignLanguageYears: 3,
      artSupplement: "none",
      sat: 1530,
      act: "",
      testOptional: false,
      hookFirstGen: false,
      hookLegacy: false,
      legacySchool: "",
      hookAthlete: false,
      hookQuestbridge: false,
      hookFaculty: false,
      awardTier: "auto",
      distinctionTitle: "City Youth Budget Survey Lead (1,400 Student Respondents)",
      distinctionDesc: "Designed and analyzed municipal youth transit and budget survey covering 1,400 students presented to city youth commission.",
      awardTier2: "auto",
      distinctionTitle2: "2-Year High School Newspaper Editor-in-Chief",
      distinctionDesc2: "Led 22-student editorial staff and investigative local reporting section for 2 years.",
      holisticMode: "structured",
      holisticParagraph: "Led a 22-student high school newspaper for 2 years and built an open data dashboard for a 1,400-student municipal youth budget survey.",
      holisticUnits: {
        research: { enabled: false, level: "working_paper" },
        leadership: { enabled: true, level: "founder_scaled" },
        project: { enabled: true, level: "multi_year_users" },
        work_service: { enabled: false, level: "weekly_service" },
        team: { enabled: false, level: "multi_year_member" },
        coherence: { enabled: true, level: "connected" }
      }
    }
  };

  // Clean unseeded initial profile: zero holistic units, zero paragraph text, zero distinctions, and zero hooks pre-filled.
  const INITIAL_SEED_PROFILE = {
    fieldMode: "single",
    fieldCode: "GRP_CS",
    candidateFieldCodes: ["GRP_CS", "GRP_ECON"],
    citizenship: "us_domestic",
    homeState: "NJ",
    gender: "unspecified",
    schoolType: "public",
    round: "EA",
    needsAid: false,
    curriculum: "us_4_0",
    gpaUw: 3.95,
    gpaW: 4.45,
    apIbCount: 9,
    classRankBand: "unranked",
    mathLevel: "calc_1",
    hasPhysics: true,
    hasChemistry: true,
    hasBiology: true,
    hasCsCourse: false,
    hasHumanitiesCore: true,
    foreignLanguageYears: 3,
    artSupplement: "none",
    sat: 1530,
    act: "",
    testOptional: false,
    hookFirstGen: false,
    hookLegacy: false,
    legacySchool: "",
    hookAthlete: false,
    hookQuestbridge: false,
    hookFaculty: false,
    awardTier: "auto",
    distinctionTitle: "",
    distinctionDesc: "",
    awardTier2: "auto",
    distinctionTitle2: "",
    distinctionDesc2: "",
    awardTier3: "auto",
    distinctionTitle3: "",
    distinctionDesc3: "",
    holisticMode: "structured",
    holisticParagraph: "",
    holisticUnits: {
      research: { enabled: false, level: "published_mentored" },
      leadership: { enabled: false, level: "multi_year_officer" },
      project: { enabled: false, level: "multi_year_users" },
      work_service: { enabled: false, level: "multi_year_mentor" },
      team: { enabled: false, level: "multi_year_member" },
      coherence: { enabled: false, level: "connected" }
    }
  };

  function el(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function loadLocalSubmissions() {
    try {
      const raw = localStorage.getItem(LOCAL_SUBS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (_e) {
      return [];
    }
  }

  function saveLocalSubmissions(list) {
    try {
      localStorage.setItem(LOCAL_SUBS_KEY, JSON.stringify(list));
    } catch (_e) {
      // ignore storage quota failure
    }
  }

  function mergeAllPeers() {
    if (!CROWDSOURCED) return;
    const localSubs = loadLocalSubmissions();
    const existingIds = new Set((CROWDSOURCED.basePeers || CROWDSOURCED.peers).map((p) => p.id));
    if (!CROWDSOURCED.basePeers) {
      CROWDSOURCED.basePeers = [...CROWDSOURCED.peers];
    }
    const merged = [...CROWDSOURCED.basePeers];
    [...VERIFIED_SUBS, ...localSubs].forEach((s) => {
      if (s && s.id && !existingIds.has(s.id)) {
        existingIds.add(s.id);
        merged.unshift(s);
      }
    });
    CROWDSOURCED.peers = merged;
  }

  function populateFieldSelector(filterText) {
    const sel = el("fieldSelect");
    if (!sel || !CATALOG) return;
    const currentVal = sel.value || "GRP_CS";
    const q = (filterText || "").toLowerCase().trim();
    const fields = CATALOG.fields || [];

    const groups = fields.filter((f) => f.is_group && (!q || f.title.toLowerCase().includes(q) || f.family.toLowerCase().includes(q)));
    const cips = fields.filter((f) => !f.is_group && (!q || f.title.toLowerCase().includes(q) || f.family.toLowerCase().includes(q)));

    let html = "";
    if (groups.length) {
      html += `<optgroup label="Merged Core Disciplines">`;
      groups.forEach((f) => {
        html += `<option value="${escapeHtml(f.code)}">${escapeHtml(f.title)} (${f.total_us_colleges_offering})</option>`;
      });
      html += `</optgroup>`;
    }
    if (cips.length) {
      html += `<optgroup label="Federal 4-Digit CIP Majors (${cips.length})">`;
      cips.forEach((f) => {
        html += `<option value="${escapeHtml(f.code)}">${escapeHtml(f.title)} (${f.total_us_colleges_offering})</option>`;
      });
      html += `</optgroup>`;
    }
    sel.innerHTML = html;

    const allVisibleCodes = [...groups, ...cips].map((f) => f.code);
    if (allVisibleCodes.includes(currentVal)) {
      sel.value = currentVal;
    } else if (allVisibleCodes.length > 0) {
      sel.value = allVisibleCodes[0];
    }
    updateSelectedFieldNote();
  }

  function populateMultiFieldSelector(filterText) {
    const sel = el("multiFieldSelect");
    if (!sel || !CATALOG) return;
    const prev = sel.value;
    const q = (filterText || "").toLowerCase().trim();
    const fields = (CATALOG.fields || []).filter((f) => f.code !== "UNDECIDED");
    const groups = fields.filter((f) => f.is_group && (!q || f.title.toLowerCase().includes(q) || f.family.toLowerCase().includes(q)));
    const cips = fields.filter((f) => !f.is_group && (!q || f.title.toLowerCase().includes(q) || f.family.toLowerCase().includes(q)));

    let html = "";
    if (groups.length) {
      html += `<optgroup label="Merged Core Disciplines">`;
      groups.forEach((f) => {
        html += `<option value="${escapeHtml(f.code)}">${escapeHtml(f.title.split("(")[0].trim())} (${f.total_us_colleges_offering})</option>`;
      });
      html += `</optgroup>`;
    }
    if (cips.length) {
      html += `<optgroup label="Federal 4-Digit CIP Majors (${cips.length})">`;
      cips.forEach((f) => {
        html += `<option value="${escapeHtml(f.code)}">${escapeHtml(f.title)} (${f.total_us_colleges_offering})</option>`;
      });
      html += `</optgroup>`;
    }
    sel.innerHTML = html;
    const visibleCodes = [...groups, ...cips].map((f) => f.code);
    if (visibleCodes.includes(prev)) sel.value = prev;
    else if (visibleCodes.length) sel.value = visibleCodes[0];
  }

  function setFieldMode(mode, skipRecalc) {
    FIELD_MODE = ["single", "undecided", "multi"].includes(mode) ? mode : "single";
    if (FIELD_MODE === "undecided" && el("fieldSelect")) {
      el("fieldSelect").value = "UNDECIDED";
      updateSelectedFieldNote();
    } else if (FIELD_MODE === "single" && el("fieldSelect") && el("fieldSelect").value === "UNDECIDED") {
      el("fieldSelect").value = "GRP_CS";
      updateSelectedFieldNote();
    } else if (FIELD_MODE === "multi" && CANDIDATE_FIELDS.length === 0) {
      const cur = el("fieldSelect") && el("fieldSelect").value !== "UNDECIDED" ? el("fieldSelect").value : "GRP_CS";
      CANDIDATE_FIELDS = Array.from(new Set([cur, cur === "GRP_ECON" ? "GRP_POLICY" : "GRP_ECON"]));
    }

    ["single", "undecided", "multi"].forEach((m) => {
      const btn = el(m === "single" ? "btnFieldModeSingle" : (m === "undecided" ? "btnFieldModeUndecided" : "btnFieldModeMulti"));
      const panel = el(m === "single" ? "fieldPanelSingle" : (m === "undecided" ? "fieldPanelUndecided" : "fieldPanelMulti"));
      if (btn) btn.classList.toggle("active", FIELD_MODE === m);
      if (panel) panel.classList.toggle("hidden", FIELD_MODE !== m);
    });
    renderMultiFieldChips();
    if (!skipRecalc) recalculate();
  }

  function renderMultiFieldChips() {
    const wrap = el("multiSelectedChips");
    const cntEl = el("multiFieldCountBadge");
    if (!wrap || !CATALOG) return;
    if (cntEl) cntEl.textContent = String(CANDIDATE_FIELDS.length);

    if (!CANDIDATE_FIELDS.length) {
      wrap.innerHTML = `<span class="micro-note">0 fields selected (currently evaluates as Undecided until you pick 1+ fields below).</span>`;
    } else {
      wrap.innerHTML = CANDIDATE_FIELDS.map((code) => {
        const f = (CATALOG.fields || []).find((x) => x.code === code);
        const label = f ? f.title.split("(")[0].trim() : code;
        return `
          <span class="multi-selected-pill">
            <span>${escapeHtml(label)}</span>
            <button type="button" class="multi-remove-btn" data-remove-multi="${escapeHtml(code)}" aria-label="Remove ${escapeHtml(label)}">${CLOSE_CHIP_SVG}</button>
          </span>
        `;
      }).join("");
      wrap.querySelectorAll("[data-remove-multi]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const code = btn.dataset.removeMulti;
          CANDIDATE_FIELDS = CANDIDATE_FIELDS.filter((c) => c !== code);
          renderMultiFieldChips();
          recalculate();
        });
      });
    }

    document.querySelectorAll("[data-multi-toggle]").forEach((chip) => {
      chip.classList.toggle("is-selected", CANDIDATE_FIELDS.includes(chip.dataset.multiToggle));
    });
  }

  function syncWeightControlsUI(normWeights) {
    const nw = normWeights || window.CollegeChancesEngine.normalizeRankingWeights(RANKING_WEIGHTS);
    const pairs = [
      ["Research", nw.raw.research, nw.pct.research],
      ["Selectivity", nw.raw.selectivity, nw.pct.selectivity],
      ["Resources", nw.raw.resources, nw.pct.resources],
      ["Earnings", nw.raw.earnings, nw.pct.earnings]
    ];
    pairs.forEach(([key, rawVal, pctVal]) => {
      const wSlider = el(`wizWeight${key}`);
      const cSlider = el(`chartWeight${key}`);
      const wPct = el(`wizPct${key}`);
      const cPct = el(`chartPct${key}`);
      if (wSlider && Number(wSlider.value) !== rawVal) wSlider.value = String(rawVal);
      if (cSlider && Number(cSlider.value) !== rawVal) cSlider.value = String(rawVal);
      if (wPct) wPct.textContent = `${pctVal}%`;
      if (cPct) cPct.textContent = `${pctVal}%`;
    });

    const presets = window.CollegeChancesEngine.RANKING_WEIGHT_PRESETS || {};
    let matchedKey = null;
    Object.entries(presets).forEach(([k, pr]) => {
      if (
        nw.pct.research === pr.research &&
        nw.pct.selectivity === pr.selectivity &&
        nw.pct.resources === pr.resources &&
        nw.pct.earnings === pr.earnings
      ) {
        matchedKey = k;
      }
    });

    document.querySelectorAll("[data-weight-preset]").forEach((btn) => {
      btn.classList.toggle("is-selected", btn.dataset.weightPreset === matchedKey);
    });

    const ratioStr = `${nw.pct.research} / ${nw.pct.selectivity} / ${nw.pct.resources} / ${nw.pct.earnings}`;
    if (el("btnToggleTop20Def")) {
      el("btnToggleTop20Def").textContent = `Top-20 Weights: ${ratioStr} (Edit)`;
    }
    if (el("badgeWeights")) {
      const tag = matchedKey === "balanced" ? "Balanced" : (matchedKey ? presets[matchedKey].label.split(" ")[0] : "Custom");
      el("badgeWeights").textContent = `${ratioStr} · ${tag}`;
    }
  }

  function updateSelectedFieldNote() {
    if (!CATALOG) return;
    const code = el("fieldSelect").value;
    const f = (CATALOG.fields || []).find((x) => x.code === code);
    const noteEl = el("selectedFieldNote");
    if (!f) {
      noteEl.textContent = "";
      return;
    }
    const earnTxt = f.median_field_earnings ? ` · Median 5-yr pay $${Math.round(Number(f.median_field_earnings) / 1000)}k` : "";
    noteEl.textContent = `${f.total_us_colleges_offering} U.S. colleges · ${Number(f.total_2yr_bachelors).toLocaleString()} 2-yr grads${earnTxt}`;
  }

  function syncDistinctionSlotsVisibility() {
    if (el("distSlot2")) el("distSlot2").classList.toggle("hidden", VISIBLE_DISTINCTIONS < 2);
    if (el("distSlot3")) el("distSlot3").classList.toggle("hidden", VISIBLE_DISTINCTIONS < 3);
    const addBtn = el("btnAddDistinction");
    if (addBtn) {
      addBtn.classList.toggle("hidden", VISIBLE_DISTINCTIONS >= 3);
      addBtn.textContent = `+ Add Another Distinction (${VISIBLE_DISTINCTIONS} of 3 shown)`;
    }
  }

  function setHolisticMode(mode, skipRecalc) {
    HOLISTIC_MODE = mode === "paragraph" ? "paragraph" : "structured";
    if (el("btnHolisticModeStructured")) el("btnHolisticModeStructured").classList.toggle("active", HOLISTIC_MODE === "structured");
    if (el("btnHolisticModeParagraph")) el("btnHolisticModeParagraph").classList.toggle("active", HOLISTIC_MODE === "paragraph");
    if (el("holisticPanelStructured")) el("holisticPanelStructured").classList.toggle("hidden", HOLISTIC_MODE !== "structured");
    if (el("holisticPanelParagraph")) el("holisticPanelParagraph").classList.toggle("hidden", HOLISTIC_MODE !== "paragraph");
    syncHolisticUnitSelectStates();
    if (!skipRecalc) recalculate();
  }

  function syncHolisticUnitSelectStates() {
    UNIT_DOM_MAP.forEach(([_uk, chkId, selId]) => {
      const chk = el(chkId);
      const sel = el(selId);
      if (chk && sel) {
        sel.disabled = !chk.checked;
      }
    });
  }

  function readHolisticUnitsFromDom() {
    const out = {};
    UNIT_DOM_MAP.forEach(([uk, chkId, selId]) => {
      const chk = el(chkId);
      const sel = el(selId);
      out[uk] = {
        enabled: Boolean(chk && chk.checked),
        level: sel ? sel.value : ""
      };
    });
    return out;
  }

  function writeHolisticUnitsToDom(unitsObj) {
    const u = unitsObj || {};
    UNIT_DOM_MAP.forEach(([uk, chkId, selId]) => {
      const chk = el(chkId);
      const sel = el(selId);
      const spec = (window.CollegeChancesEngine.HOLISTIC_PORTFOLIO_UNITS || {})[uk];
      const item = u[uk] || {};
      if (chk) chk.checked = Boolean(item.enabled);
      if (sel) {
        const nextLvl = (spec && spec.levels[item.level]) ? item.level : (spec ? spec.defaultLevel : sel.value);
        sel.value = nextLvl;
      }
    });
    syncHolisticUnitSelectStates();
  }

  function syncRoundSsenVisibility() {
    const isSsen = el("roundSelect") && el("roundSelect").value === "ED0_SSEN";
    if (el("roundSsenNote")) {
      el("roundSsenNote").classList.toggle("hidden", !isSsen);
    }
  }

  function syncCurriculumFieldVisibility(resetRigorToDefault) {
    const cur = el("curriculumSelect").value || "us_4_0";
    const meta = CURRICULUM_UI_META[cur] || CURRICULUM_UI_META.us_4_0;

    document.querySelectorAll(".cur-field-group").forEach((grp) => {
      grp.classList.toggle("hidden", grp.id !== meta.group);
    });
    if (meta.pctLabel) {
      el("percentGradeLabel").textContent = meta.pctLabel;
    }
    el("cegepWrap").classList.toggle("hidden", !meta.showCegep);
    el("gaokaoWrap").classList.toggle("hidden", !meta.showGaokao);
    el("customAdvancedWrap").classList.toggle("hidden", !meta.advancedCustom);
    el("customMaxLabel").textContent = el("customInvertedCheck").checked
      ? "Best Score (e.g. 1.0)"
      : "Scale Max";
    el("rigorCountLabel").textContent = meta.rigorLabel;
    el("curriculumHintText").textContent = meta.hint;
    el("classRankWrap").classList.toggle("hidden", !meta.showRank);
    if (resetRigorToDefault) {
      el("apIbCountInput").value = meta.defaultRigor;
    }
  }

  function syncSubCurriculumLabels() {
    const cur = el("subCurriculumSelect").value || "us_4_0";
    const meta = CURRICULUM_UI_META[cur] || CURRICULUM_UI_META.us_4_0;
    el("subNativeGradeLabel").textContent = meta.subLabel;
    el("subNativeGradeInput").placeholder = meta.subPlaceholder;
  }

  function clearAllGradeInputs() {
    [
      "gpaUwInput", "gpaWInput", "percentGradeInput", "cegepRScoreInput",
      "gaokaoScoreInput", "alevelGradesInput", "gcseTopCountInput",
      "india10Input", "india11Input", "india12Input", "ibScoreInput",
      "bacScore20Input", "abiturScoreInput", "atarScoreInput",
      "score10Input", "swissScore6Input", "customScoreInput",
      "customMaxInput", "customPassInput", "customTopDecileInput"
    ].forEach((id) => {
      if (el(id)) el(id).value = "";
    });
    el("ibMaxScaleSelect").value = "45";
    el("customInvertedCheck").checked = false;
  }

  function applyPresetObject(p) {
    if (p.fieldCode) {
      el("fieldSearchInput").value = "";
      populateFieldSelector("");
      el("fieldSelect").value = p.fieldCode;
      updateSelectedFieldNote();
    }
    if (Array.isArray(p.candidateFieldCodes) && p.candidateFieldCodes.length) {
      CANDIDATE_FIELDS = Array.from(new Set(p.candidateFieldCodes));
    }
    const nextMode = p.fieldMode || (p.fieldCode === "UNDECIDED" ? "undecided" : "single");
    setFieldMode(nextMode, true);
    if (p.rankingWeights) {
      RANKING_WEIGHTS = { ...RANKING_WEIGHTS, ...p.rankingWeights };
      syncWeightControlsUI();
    }
    clearAllGradeInputs();
    el("citizenshipSelect").value = p.citizenship || "us_domestic";
    el("homeStateInput").value = p.homeState || "";
    el("genderSelect").value = p.gender || "unspecified";
    el("schoolTypeSelect").value = p.schoolType || "public";
    el("roundSelect").value = p.round || "RD";
    syncRoundSsenVisibility();
    el("needsAidCheck").checked = Boolean(p.needsAid);

    const normCur = p.curriculum === "us_ap" ? "us_4_0" : (p.curriculum === "ib" ? "ib_diploma" : (p.curriculum === "cbse_isc" ? "india_board" : (p.curriculum === "alevel" ? "uk_alevel" : (p.curriculum || "us_4_0"))));
    el("curriculumSelect").value = normCur;
    if (p.gpaUw !== undefined && p.gpaUw !== "") el("gpaUwInput").value = p.gpaUw;
    if (p.gpaW !== undefined && p.gpaW !== "") el("gpaWInput").value = p.gpaW;
    if (p.percentGrade !== undefined && p.percentGrade !== "") el("percentGradeInput").value = p.percentGrade;
    if (p.cegepRScore !== undefined && p.cegepRScore !== "") el("cegepRScoreInput").value = p.cegepRScore;
    if (p.gaokaoScore !== undefined && p.gaokaoScore !== "") el("gaokaoScoreInput").value = p.gaokaoScore;
    if (p.alevelGrades !== undefined && p.alevelGrades !== "") el("alevelGradesInput").value = p.alevelGrades;
    if (p.gcseTopCount !== undefined && p.gcseTopCount !== "") el("gcseTopCountInput").value = p.gcseTopCount;
    if (p.india10Pct !== undefined && p.india10Pct !== "") el("india10Input").value = p.india10Pct;
    if (p.india11Pct !== undefined && p.india11Pct !== "") el("india11Input").value = p.india11Pct;
    if (p.india12Pct !== undefined && p.india12Pct !== "") el("india12Input").value = p.india12Pct;
    if (p.ibScore !== undefined && p.ibScore !== "") el("ibScoreInput").value = p.ibScore;
    if (p.ibMaxScale) el("ibMaxScaleSelect").value = String(p.ibMaxScale);
    if (p.bacScore20 !== undefined && p.bacScore20 !== "") el("bacScore20Input").value = p.bacScore20;
    if (p.abiturScore !== undefined && p.abiturScore !== "") el("abiturScoreInput").value = p.abiturScore;
    if (p.atarScore !== undefined && p.atarScore !== "") el("atarScoreInput").value = p.atarScore;
    if (p.score10 !== undefined && p.score10 !== "") el("score10Input").value = p.score10;
    if (p.swissScore6 !== undefined && p.swissScore6 !== "") el("swissScore6Input").value = p.swissScore6;
    if (p.customScore !== undefined && p.customScore !== "") el("customScoreInput").value = p.customScore;
    if (p.customMax !== undefined && p.customMax !== "") el("customMaxInput").value = p.customMax;
    if (p.customPass !== undefined && p.customPass !== "") el("customPassInput").value = p.customPass;
    if (p.customTopDecile !== undefined && p.customTopDecile !== "") el("customTopDecileInput").value = p.customTopDecile;
    el("customInvertedCheck").checked = Boolean(p.customInverted);

    syncCurriculumFieldVisibility(false);
    el("apIbCountInput").value = p.apIbCount !== undefined ? p.apIbCount : (CURRICULUM_UI_META[normCur] ? CURRICULUM_UI_META[normCur].defaultRigor : 8);
    el("classRankSelect").value = p.classRankBand || "unranked";
    el("mathLevelSelect").value = p.mathLevel || "calc_1";
    el("hasPhysicsCheck").checked = p.hasPhysics !== undefined ? Boolean(p.hasPhysics) : true;
    el("hasChemistryCheck").checked = p.hasChemistry !== undefined ? Boolean(p.hasChemistry) : true;
    el("hasBiologyCheck").checked = p.hasBiology !== undefined ? Boolean(p.hasBiology) : true;
    el("hasCsCourseCheck").checked = Boolean(p.hasCsCourse);
    el("hasHumanitiesCoreCheck").checked = p.hasHumanitiesCore !== undefined ? Boolean(p.hasHumanitiesCore) : true;
    el("foreignLangSelect").value = String(p.foreignLanguageYears !== undefined ? p.foreignLanguageYears : 3);
    el("artSupplementSelect").value = p.artSupplement || "none";
    el("satInput").value = p.sat !== undefined ? p.sat : "";
    el("actInput").value = p.act !== undefined ? p.act : "";
    el("testOptionalCheck").checked = Boolean(p.testOptional);
    el("hookFirstGen").checked = Boolean(p.hookFirstGen);
    el("hookLegacy").checked = Boolean(p.hookLegacy);
    el("legacySchoolInput").value = p.legacySchool || "";
    el("legacySchoolWrap").classList.toggle("hidden", !p.hookLegacy);
    el("hookAthlete").checked = Boolean(p.hookAthlete);
    el("hookQuestbridge").checked = Boolean(p.hookQuestbridge);
    el("hookFaculty").checked = Boolean(p.hookFaculty);
    el("distinctionTitleInput").value = p.distinctionTitle || "";
    el("distinctionDescInput").value = p.distinctionDesc || "";
    el("awardTierSelect").value = p.awardTier || "auto";
    el("distinctionTitle2Input").value = p.distinctionTitle2 || "";
    el("distinctionDesc2Input").value = p.distinctionDesc2 || "";
    el("awardTier2Select").value = p.awardTier2 || "auto";
    el("distinctionTitle3Input").value = p.distinctionTitle3 || "";
    el("distinctionDesc3Input").value = p.distinctionDesc3 || "";
    el("awardTier3Select").value = p.awardTier3 || "auto";

    if (p.distinctionTitle3 || p.distinctionDesc3 || (p.awardTier3 && p.awardTier3 !== "auto" && p.awardTier3 !== "none")) {
      VISIBLE_DISTINCTIONS = 3;
    } else if (p.distinctionTitle2 || p.distinctionDesc2 || (p.awardTier2 && p.awardTier2 !== "auto" && p.awardTier2 !== "none")) {
      VISIBLE_DISTINCTIONS = 2;
    } else {
      VISIBLE_DISTINCTIONS = 1;
    }
    syncDistinctionSlotsVisibility();

    el("holisticParagraphInput").value = p.holisticParagraph || "";
    if (p.holisticUnits) {
      writeHolisticUnitsToDom(p.holisticUnits);
    } else {
      const derivedHol = window.CollegeChancesEngine.evaluateHolisticPortfolio(p, p.fieldCode || "");
      writeHolisticUnitsToDom(derivedHol.units);
    }
    setHolisticMode(p.holisticMode || "structured", true);
    recalculate();
  }

  function applyPartialProfilePatch(patch) {
    if (!patch || typeof patch !== "object") return;
    const merged = { ...readFormProfile(), ...patch };
    applyPresetObject(merged);
  }

  function readFormProfile() {
    const selectedSingle = el("fieldSelect").value;
    const effectiveMode = FIELD_MODE === "single" && selectedSingle === "UNDECIDED" ? "undecided" : FIELD_MODE;
    return {
      fieldMode: effectiveMode,
      fieldCode: effectiveMode === "undecided" ? "UNDECIDED" : selectedSingle,
      candidateFieldCodes: CANDIDATE_FIELDS.slice(),
      rankingWeights: { ...RANKING_WEIGHTS },
      citizenship: el("citizenshipSelect").value,
      homeState: el("homeStateInput").value,
      gender: el("genderSelect").value,
      schoolType: el("schoolTypeSelect").value,
      round: el("roundSelect").value,
      needsAid: el("needsAidCheck").checked,
      curriculum: el("curriculumSelect").value,
      gpaUw: el("gpaUwInput").value,
      gpaW: el("gpaWInput").value,
      percentGrade: el("percentGradeInput").value,
      cegepRScore: el("cegepRScoreInput").value,
      gaokaoScore: el("gaokaoScoreInput").value,
      gaokaoMax: 750,
      alevelGrades: el("alevelGradesInput").value,
      gcseTopCount: el("gcseTopCountInput").value,
      india10Pct: el("india10Input").value,
      india11Pct: el("india11Input").value,
      india12Pct: el("india12Input").value,
      ibScore: el("ibScoreInput").value,
      ibMaxScale: el("ibMaxScaleSelect").value,
      bacScore20: el("bacScore20Input").value,
      abiturScore: el("abiturScoreInput").value,
      atarScore: el("atarScoreInput").value,
      score10: el("score10Input").value,
      swissScore6: el("swissScore6Input").value,
      customScore: el("customScoreInput").value,
      customMax: el("customMaxInput").value,
      customPass: el("customPassInput").value,
      customTopDecile: el("customTopDecileInput").value,
      customInverted: el("customInvertedCheck").checked,
      apIbCount: el("apIbCountInput").value,
      classRankBand: el("classRankSelect").value,
      mathLevel: el("mathLevelSelect").value,
      hasPhysics: el("hasPhysicsCheck").checked,
      hasChemistry: el("hasChemistryCheck").checked,
      hasBiology: el("hasBiologyCheck").checked,
      hasCsCourse: el("hasCsCourseCheck").checked,
      hasHumanitiesCore: el("hasHumanitiesCoreCheck").checked,
      foreignLanguageYears: Number(el("foreignLangSelect").value),
      artSupplement: el("artSupplementSelect").value,
      sat: el("satInput").value,
      act: el("actInput").value,
      testOptional: el("testOptionalCheck").checked,
      hookFirstGen: el("hookFirstGen").checked,
      hookLegacy: el("hookLegacy").checked,
      legacySchool: el("legacySchoolInput").value,
      hookAthlete: el("hookAthlete").checked,
      hookQuestbridge: el("hookQuestbridge").checked,
      hookFaculty: el("hookFaculty").checked,
      distinctionTitle: el("distinctionTitleInput").value,
      distinctionDesc: el("distinctionDescInput").value,
      awardTier: el("awardTierSelect").value,
      distinctionTitle2: VISIBLE_DISTINCTIONS >= 2 ? el("distinctionTitle2Input").value : "",
      distinctionDesc2: VISIBLE_DISTINCTIONS >= 2 ? el("distinctionDesc2Input").value : "",
      awardTier2: VISIBLE_DISTINCTIONS >= 2 ? el("awardTier2Select").value : "auto",
      distinctionTitle3: VISIBLE_DISTINCTIONS >= 3 ? el("distinctionTitle3Input").value : "",
      distinctionDesc3: VISIBLE_DISTINCTIONS >= 3 ? el("distinctionDesc3Input").value : "",
      awardTier3: VISIBLE_DISTINCTIONS >= 3 ? el("awardTier3Select").value : "auto",
      holisticMode: HOLISTIC_MODE,
      holisticParagraph: el("holisticParagraphInput").value,
      holisticUnits: readHolisticUnitsFromDom()
    };
  }

  function categoryPillClass(cat) {
    if (cat === "Strong Safety Backup" || cat === "Realistic Backup") return "pill-green";
    if (cat === "Target / Match") return "pill-blue";
    if (cat === "High Target / Reach") return "pill-amber";
    return "pill-red";
  }

  function shortCategoryLabel(cat) {
    if (cat === "Strong Safety Backup") return "Strong Backup";
    if (cat === "Realistic Backup") return "Backup";
    if (cat === "Target / Match") return "Target";
    if (cat === "High Target / Reach") return "High Target";
    if (cat.startsWith("Ineligible")) return "Ineligible";
    return cat;
  }

  const WIZARD_TOTAL_STEPS = 7;
  const WIZARD_NEXT_LABELS = {
    1: "Next: Undergraduate Field",
    2: "Next: Academics & Testing",
    3: "Next: Subject Prerequisites",
    4: "Next: Standout Distinctions",
    5: "Next: Holistic Portfolio",
    6: "Next: Define Top 20 Weights",
    7: "See My Field Chances & Backups"
  };

  function setWorkbenchMode(mode) {
    WORKBENCH_MODE = mode === "results" ? "results" : "wizard";
    const tabEval = el("tab-evaluator");
    if (!tabEval) return;
    tabEval.classList.toggle("is-wizard-mode", WORKBENCH_MODE === "wizard");
    if (WORKBENCH_MODE === "results") {
      toggleInlineStepEdit(null);
      if (LAST_EVAL) renderLandscapeChart(LAST_EVAL);
    } else {
      setWizardStep(WIZARD_STEP);
    }
  }

  function setWizardStep(stepNum) {
    WIZARD_STEP = Math.max(1, Math.min(WIZARD_TOTAL_STEPS, Number(stepNum) || 1));
    document.querySelectorAll(".profile-step-block").forEach((blk) => {
      const s = Number(blk.dataset.step);
      blk.classList.toggle("is-wiz-current", s === WIZARD_STEP);
    });
    document.querySelectorAll(".wizard-step-pill").forEach((pill) => {
      const s = Number(pill.dataset.wizStep);
      const active = s === WIZARD_STEP;
      pill.classList.toggle("is-active", active);
      pill.classList.toggle("is-complete", s < WIZARD_STEP);
      pill.setAttribute("aria-selected", active ? "true" : "false");
    });
    if (el("btnWizardBack")) {
      el("btnWizardBack").style.visibility = WIZARD_STEP === 1 ? "hidden" : "visible";
    }
    if (el("wizardStepCounter")) {
      el("wizardStepCounter").textContent = `Step ${WIZARD_STEP} of ${WIZARD_TOTAL_STEPS}`;
    }
    if (el("btnWizardNext")) {
      el("btnWizardNext").textContent = WIZARD_NEXT_LABELS[WIZARD_STEP] || "See Results";
    }
  }

  function toggleInlineStepEdit(stepNum) {
    const target = stepNum === ACTIVE_EDIT_STEP ? null : stepNum;
    ACTIVE_EDIT_STEP = target;
    document.querySelectorAll(".profile-step-block").forEach((blk) => {
      const s = Number(blk.dataset.step);
      const editing = ACTIVE_EDIT_STEP === s;
      blk.classList.toggle("is-editing", editing);
      const sumBtn = blk.querySelector(".step-summary-row");
      const tag = blk.querySelector(".step-edit-tag");
      if (sumBtn) sumBtn.setAttribute("aria-expanded", editing ? "true" : "false");
      if (tag) tag.textContent = editing ? "Close" : "Edit";
    });
  }

  function peerMatchBadgeClass(pct) {
    if (pct >= 84) return "pill-green";
    if (pct >= 70) return "pill-blue";
    return "pill-neutral";
  }

  function resolveMergedGroupForCip2(cip2) {
    const map = {
      "11": "GRP_CS",
      "14": "GRP_ENG_ALL",
      "52": "GRP_BUS",
      "44": "GRP_POLICY",
      "26": "GRP_BIO",
      "27": "GRP_MATH_STAT"
    };
    return map[cip2] || null;
  }

  function renderSingleSlotPreview(de, domainId, badgeId, sigId, coachId) {
    if (!de || !el(domainId)) return;
    el(domainId).textContent = de.domainLabel;
    const badge = el(badgeId);
    const shortTier = {
      international: "Global / Tier-1 Selective",
      national: "National / Adopted Impact",
      state_regional: "State / Regional Impact",
      school_local: "School / Community Initiative",
      none: "No External Distinction Yet"
    }[de.effectiveTier] || de.tierLabel;
    badge.textContent = de.isManualOverride ? `${shortTier} (Manual)` : shortTier;
    badge.className = "pill " + (
      de.effectiveTier === "international" || de.effectiveTier === "national"
        ? "pill-green"
        : (de.effectiveTier === "state_regional" ? "pill-blue" : "pill-neutral")
    );
    const sigWrap = el(sigId);
    if (sigWrap) {
      if (de.detectedSignals && de.detectedSignals.length) {
        sigWrap.innerHTML = de.detectedSignals
          .slice(0, 5)
          .map((s) => `<span class="pill pill-neutral">${escapeHtml(s)}</span>`)
          .join("");
      } else {
        sigWrap.innerHTML = `<span class="micro-note">Enter a title and concrete details above to preview detected signals.</span>`;
      }
    }
    if (coachId && el(coachId)) {
      el(coachId).textContent = de.coachingHint || "";
    }
  }

  function renderDistinctionPreview(res) {
    const dl = res.profile.distinctionsEval;
    if (!dl || !Array.isArray(dl.slots)) return;
    renderSingleSlotPreview(dl.slots[0], "distDomainText", "distTierBadge", "distSignalsWrap", "distCoachingNote");
    renderSingleSlotPreview(dl.slots[1], "distDomain2Text", "distTier2Badge", "distSignals2Wrap", null);
    renderSingleSlotPreview(dl.slots[2], "distDomain3Text", "distTier3Badge", "distSignals3Wrap", null);

    // Also update live Auto-Sensed Holistic Paragraph preview card
    const paraTxt = el("holisticParagraphInput") ? el("holisticParagraphInput").value : "";
    const sensed = window.CollegeChancesEngine.autoSenseHolisticParagraph(paraTxt, res.fieldMeta ? res.fieldMeta.title : "");
    if (el("holisticAutoCountBadge")) {
      el("holisticAutoCountBadge").textContent = `${sensed.activeCount} ${sensed.activeCount === 1 ? "unit" : "units"} sensed`;
      el("holisticAutoCountBadge").className = "pill tabular " + (sensed.activeCount > 0 ? "pill-green" : "pill-neutral");
    }
    if (el("holisticAutoPillsWrap")) {
      if (sensed.activeSummaries.length > 0) {
        el("holisticAutoPillsWrap").innerHTML = sensed.activeSummaries
          .map((u) => `<span class="pill pill-blue">${escapeHtml(u.shortLabel)}: ${escapeHtml(u.levelShort)}</span>`)
          .join("");
      } else {
        el("holisticAutoPillsWrap").innerHTML = `<span class="micro-note">Write a sentence or two above and we will detect research adoption, multi-year club leadership, builds, work/coaching duties, and major coherence automatically.</span>`;
      }
    }
  }

  function updateRailSummaryBadges(res) {
    const p = res.profile;
    let shortTitle = res.fieldMeta.title.split("(")[0].trim();
    if (p.fieldMode === "undecided" || p.fieldCode === "UNDECIDED") {
      shortTitle = "Undecided / All Open";
    } else if (p.fieldMode === "multi" && Array.isArray(res.fieldMeta.subFields)) {
      const names = res.fieldMeta.subFields.map((sf) => sf.title.split("(")[0].trim().split(" ")[0]);
      shortTitle = `${res.fieldMeta.subFields.length} Fields (${names.slice(0, 3).join(", ")}${names.length > 3 ? "..." : ""})`;
    }
    if (el("badgeField")) {
      el("badgeField").textContent = shortTitle;
    }
    document.querySelectorAll("[data-field-pick]").forEach((chip) => {
      const activeCode = p.fieldMode === "undecided" ? "UNDECIDED" : p.fieldCode;
      chip.classList.toggle("is-selected", p.fieldMode !== "multi" && chip.dataset.fieldPick === activeCode);
    });

    const testShort = p.testOptional ? "Test-Opt" : (p.rawSat ? `${p.rawSat} SAT` : (p.rawAct ? `${p.rawAct} ACT` : `${p.satEq} Eq`));
    el("badgeAcademics").textContent = `${p.gpa4.toFixed(2)} Index · ${testShort}`;

    const citShort = p.citizenship === "international" ? "Intl" : (p.citizenship === "us_abroad" ? "US Abroad" : (p.homeState ? `US (${p.homeState})` : "US"));
    const rndShort = p.round === "ED0_SSEN" ? "ED0/SSEN" : p.round;
    const activeHooks = [
      p.athlete ? "Athlete" : null,
      p.legacy ? "Legacy" : null,
      p.firstGen ? "First-Gen" : null,
      p.questbridge ? "QB" : null,
      p.facultyChild ? "Faculty" : null
    ].filter(Boolean);
    const hookPart = activeHooks.length ? ` · ${activeHooks.join(",")}` : "";
    el("badgeDemographics").textContent = `${citShort} · ${rndShort} · ${p.needsAid ? "Need Aid" : "No Aid"}${hookPart}`;
    if (el("homeStateWrap")) {
      el("homeStateWrap").style.opacity = p.citizenship === "us_domestic" ? "1" : "0.45";
    }

    // Step 5 badge: Up to 3 Standout Distinctions ONLY
    const awMap = { none: "0 of 3 entered", school_local: "Community", state_regional: "Regional", national: "National", international: "Global Tier-1" };
    const dl = p.distinctionsEval || { count: 0, topTier: "none" };
    if (el("badgeDistinction")) {
      if (dl.count > 0) {
        el("badgeDistinction").textContent = `${dl.count}/3 entered · ${awMap[dl.topTier] || "Assessed"}`;
      } else {
        el("badgeDistinction").textContent = "0 of 3 entered";
      }
    }

    // Step 6 badge: Unified Holistic Portfolio ONLY (no hooks here!)
    const hol = p.holisticEval || { activeCount: 0, mode: "structured" };
    const modeTag = hol.mode === "paragraph" ? "Auto-Sensed" : "Selected";
    el("badgeHolistic").textContent = hol.activeCount > 0
      ? `${hol.activeCount}/6 units (${modeTag})`
      : "0 of 6 units";

    // Step 7 badge & wizard live Top-8 preview
    syncWeightControlsUI(p.rankingWeights);
    if (el("wizTopPreviewList")) {
      el("wizTopPreviewList").innerHTML = (res.top20ByRank || []).slice(0, 8).map((ev) => {
        const shortNm = ev.school.name
          .replace(/^Massachusetts Institute of Technology$/, "MIT")
          .replace(/^California Institute of Technology$/, "Caltech")
          .replace(/^University of California,\s*/, "UC ")
          .replace(/^University of Pennsylvania$/, "UPenn")
          .replace(/^University of Chicago$/, "UChicago")
          .replace(/^Carnegie Mellon University$/, "CMU")
          .replace(/^University of Illinois Urbana-Champaign$/, "UIUC")
          .replace(/^Georgia Institute of Technology$/, "Georgia Tech")
          .replace(/\s+University$/, "")
          .replace(/\s+College$/, "");
        return `<span class="pill pill-neutral tabular">#${ev.fieldRank} ${escapeHtml(shortNm)} (${ev.fieldScore.toFixed(1)})</span>`;
      }).join("");
    }

    el("mobileMajorLabel").textContent = shortTitle;
    el("mobileStatsLabel").textContent = `${citShort} · ${rndShort} · ${p.gpa4.toFixed(2)} Index · ${testShort}`;
  }

  function renderPrereqReadiness(res) {
    const pr = res.fieldPrereqReadiness;
    if (!pr) return;
    const box = el("prereqReadinessBox");
    const badge = el("prereqStatusBadge");
    const rowSummary = el("badgePrereqsRow");
    const missingEl = el("prereqMissingList");

    box.className = "prereq-callout " + (pr.status === "deficit" ? "prereq-deficit" : (pr.status === "caution" ? "prereq-caution" : "prereq-ready"));
    el("prereqArchetypeTitle").textContent = pr.archetype.label;
    el("prereqSummaryText").textContent = pr.archetype.summary;
    el("prereqTrapNote").textContent = pr.archetype.trap_note ? `Note: ${pr.archetype.trap_note}` : "";

    const mathShort = {
      advanced_calc: "Adv Calc",
      calc_1: "Calc I",
      precalc_trig: "Pre-Calc",
      alg2_or_lower: "Alg II"
    }[res.profile.mathLevel] || "Math";

    if (pr.status === "deficit") {
      badge.className = "pill pill-red";
      badge.textContent = "Missing Prereq";
      if (rowSummary) rowSummary.textContent = `Missing Prereq · ${mathShort}`;
      missingEl.classList.remove("hidden");
      const items = [
        ...pr.missingRequired.map((m) => `Mandatory gap: ${m}`),
        ...pr.missingRecommended.map((m) => `Recommended gap: ${m}`)
      ];
      missingEl.innerHTML = `<ul style="margin:4px 0 0 16px;padding:0;">${items.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`;
    } else if (pr.status === "caution") {
      badge.className = "pill pill-amber";
      badge.textContent = `${pr.missingRecommended.length} Advisory`;
      if (rowSummary) rowSummary.textContent = `${pr.missingRecommended.length} Advisory · ${mathShort}`;
      missingEl.classList.remove("hidden");
      missingEl.innerHTML = `<ul style="margin:4px 0 0 16px;padding:0;">${pr.missingRecommended.map((m) => `<li>Recommended: ${escapeHtml(m)}</li>`).join("")}</ul>`;
    } else {
      badge.className = "pill pill-green";
      badge.textContent = pr.hasAdvCalcEdge ? "Ready (+Edge)" : "Ready";
      if (rowSummary) rowSummary.textContent = `${pr.hasAdvCalcEdge ? "Ready (+Edge)" : "Ready"} · ${mathShort}`;
      missingEl.classList.add("hidden");
      missingEl.innerHTML = "";
    }
  }

  function renderSummary(res) {
    const f = res.fieldMeta;
    const backups = res.qualifiedBackups;
    const shortField = f.title.split("(")[0].trim();

    el("top20Title").textContent = `${shortField}: Chance vs. Field Score`;
    el("countTop20").textContent = String(res.top20ByRank.length);
    el("countBackups").textContent = String(backups.length);
    el("countTargetsTraps").textContent = String(res.targetsOutsideTop20.length + res.trapDisqualified.length);
    el("countPeers").textContent = String(res.globalPeers.length);

    // Multi-Major selection transparency banner on both Wizard Step 2 and Dashboard Canvas
    const multiBanner = el("multiFieldCanvasNotice");
    const multiExplain = f.multiSelectionExplain;
    if (multiExplain && el("multiRulesList")) {
      el("multiRulesList").innerHTML = multiExplain.rulesSummary
        .map((line) => {
          const [head, ...rest] = line.split(":");
          return `<li><strong>${escapeHtml(head)}:</strong>${escapeHtml(rest.join(":"))}</li>`;
        })
        .join("");
    }
    if (multiBanner) {
      if (multiExplain) {
        multiBanner.classList.remove("hidden");
        multiBanner.innerHTML = `
          <div style="font-weight:700;color:var(--primary-deep);margin-bottom:3px;">How Colleges Are Selected Across Your ${multiExplain.selectedCount} Candidate Majors (${escapeHtml(multiExplain.selectedTitles.join(", "))})</div>
          <div><strong>1. Pool &amp; Coverage:</strong> Evaluates the top <span class="tabular">${multiExplain.evaluatedPoolSize}</span> campuses out of <span class="tabular">${multiExplain.totalCollegesAny}</span> U.S. colleges offering at least one selected major (<span class="tabular">${multiExplain.evaluatedOfferingAll}</span> in this pool offer all <span class="tabular">${multiExplain.selectedCount}/${multiExplain.selectedCount}</span>). Campuses missing a major receive a <span class="tabular">-4.5 &times; (missing/${multiExplain.selectedCount})</span> breadth deduction and an <em>Offers k/${multiExplain.selectedCount} fields</em> tag. <strong>2. Chances &amp; Strictest-Major Backup Gate:</strong> Each major is scored separately with its own direct-admit caps; a college qualifies under <em>Qualified Backups</em> only when it offers <span class="tabular">${multiExplain.minBackupCoverage}/${multiExplain.selectedCount}</span> majors and <strong>every</strong> offered major clears &gt;=52% and prerequisite gates (mixed safe/capped campuses appear in <em>Targets &amp; Trap Audit</em>).</div>
        `;
      } else {
        multiBanner.classList.add("hidden");
        multiBanner.innerHTML = "";
      }
    }

    // Explain standalone 4-digit federal CIP scope when major flagships report under a merged core group
    const cipNotice = el("narrowCipNotice");
    if (cipNotice) {
      const mergedCode = !f.is_group ? resolveMergedGroupForCip2(f.cip2) : null;
      const mergedField = (mergedCode && CATALOG) ? (CATALOG.fields || []).find((x) => x.code === mergedCode) : null;
      if (!f.is_group && (f.notable_non_offering || []).length >= 2 && mergedField) {
        const examples = f.notable_non_offering.slice(0, 3).join(", ");
        cipNotice.classList.remove("hidden");
        cipNotice.innerHTML = `
          <span><strong>Standalone Federal Code (${escapeHtml(f.cips.join(", "))}):</strong> Ranks only universities filing a separate degree under this exact code (${escapeHtml(examples)} report under the broader discipline).</span>
          <button type="button" class="btn btn-secondary btn-xs" id="btnSwitchMergedGroup">Switch to ${escapeHtml(mergedField.title.split("(")[0].trim())}</button>
        `;
        const swBtn = el("btnSwitchMergedGroup");
        if (swBtn) {
          swBtn.addEventListener("click", () => {
            el("fieldSearchInput").value = "";
            populateFieldSelector("");
            el("fieldSelect").value = mergedField.code;
            updateSelectedFieldNote();
            recalculate();
          });
        }
      } else {
        cipNotice.classList.add("hidden");
        cipNotice.innerHTML = "";
      }
    }

    const blindNotes = [];
    if (res.fieldPrereqReadiness && res.fieldPrereqReadiness.status === "deficit") {
      blindNotes.push(`Subject prerequisite deficit: Missing ${res.fieldPrereqReadiness.missingRequired.join("; ")} penalizes odds and disqualifies direct-major backups.`);
    } else if (res.fieldPrereqReadiness && res.fieldPrereqReadiness.status === "caution") {
      blindNotes.push(`Selective coursework gap: Completing ${res.fieldPrereqReadiness.missingRecommended.join("; ")} strengthens Top-20 readiness.`);
    }
    if (res.trapDisqualified.some((t) => t.hasRestrictedMajorGate)) {
      blindNotes.push("Restricted direct-admit major caps: Public flagships with 35%-50% campus acceptance rates enforce 2%-18% caps in this major and appear in Targets & Trap Audit rather than Backups.");
    }
    if (res.top20ByRank.some((t) => t.school.test_policy === "test_blind") && res.profile.satEq >= 1500) {
      blindNotes.push(`Test-Blind campuses: Your ${res.profile.satEq} test equivalent gives zero lift at University of California campuses.`);
    }
    if (res.profile.citizenship === "international" && res.profile.needsAid) {
      blindNotes.push("International need-aware cliff: Only 10 U.S. colleges are need-blind for non-U.S. citizens, and public universities offer near-zero institutional grant aid to internationals.");
    }
    blindNotes.push("Unobserved holistic factors: High-school-specific counselor scattergrams, individual subject marks, and essay execution remain unobserved in public filings and routinely swing sub-15% decisions.");
    el("summaryBlindspots").innerHTML = `<ul style="margin:4px 0 0 18px;padding:0;">${blindNotes.map((n) => `<li style="margin-bottom:4px;">${escapeHtml(n)}</li>`).join("")}</ul>`;
  }

  /* SIGNATURE INTERACTIVE SVG FIELD LANDSCAPE PLOT */
  function renderLandscapeChart(res) {
    const svg = el("landscapeSvg");
    const tooltip = el("chartTooltip");
    if (!svg) return;

    const poolMap = new Map();
    res.top20ByRank.forEach((e) => poolMap.set(e.unitid, e));
    if (CHART_SCOPE === "all") {
      res.qualifiedBackups.slice(0, 10).forEach((e) => poolMap.set(e.unitid, e));
      res.targetsOutsideTop20.slice(0, 5).forEach((e) => poolMap.set(e.unitid, e));
      res.trapDisqualified.slice(0, 3).forEach((e) => poolMap.set(e.unitid, e));
    }
    const items = Array.from(poolMap.values());
    if (!items.length) {
      svg.innerHTML = "";
      return;
    }

    const W = 820;
    const H = 250;
    const padL = 44;
    const padR = 24;
    const padT = 16;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const scores = items.map((d) => d.fieldScore);
    const minS = Math.max(40, Math.floor((Math.min(...scores) - 3) / 5) * 5);
    const maxS = Math.min(100, Math.ceil((Math.max(...scores) + 2) / 5) * 5);
    const spanS = Math.max(5, maxS - minS);

    const xOf = (sc) => padL + ((sc - minS) / spanS) * plotW;
    const yOf = (p) => padT + (1 - Math.max(0, Math.min(1, p))) * plotH;

    let out = "";

    // Horizontal probability gridlines + 52% Backup Gate line
    [0, 0.25, 0.52, 0.75, 1.0].forEach((yv) => {
      const y = yOf(yv).toFixed(1);
      const isGate = Math.abs(yv - 0.52) < 0.001;
      out += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${isGate ? "#157347" : "#e6e3da"}" stroke-width="${isGate ? "1.25" : "1"}" ${isGate ? 'stroke-dasharray="4 4"' : ""} />`;
      out += `<text x="${padL - 8}" y="${Number(y) + 4}" text-anchor="end" font-size="10.5" fill="${isGate ? "#157347" : "#616b78"}" font-weight="${isGate ? "700" : "500"}">${Math.round(yv * 100)}%</text>`;
      if (isGate) {
        out += `<text x="${W - padR - 4}" y="${Number(y) - 6}" text-anchor="end" font-size="10" font-weight="600" fill="#157347">52% Realistic Backup Threshold</text>`;
      }
    });

    // Vertical composite score ticks
    const step = spanS <= 20 ? 5 : 10;
    for (let s = minS; s <= maxS; s += step) {
      const x = xOf(s).toFixed(1);
      out += `<line x1="${x}" y1="${H - padB}" x2="${x}" y2="${H - padB + 4}" stroke="#c6c0b3" />`;
      out += `<text x="${x}" y="${H - padB + 16}" text-anchor="middle" font-size="10.5" fill="#616b78">${s}</text>`;
    }
    const wp = res.profile.rankingWeights ? res.profile.rankingWeights.pct : { research: 48, selectivity: 30, resources: 10, earnings: 12 };
    out += `<text x="${padL + plotW / 2}" y="${H - 4}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#616b78">Field Composite Score (${wp.research}% Research · ${wp.selectivity}% Caliber · ${wp.resources}% Resources · ${wp.earnings}% Pay)</text>`;

    // Choose up to 4 non-overlapping callout labels (Rank #1, Best Top-20 Chance, Top Backup)
    const labelUids = new Set();
    if (res.top20ByRank[0]) labelUids.add(res.top20ByRank[0].unitid);
    const bestElig = res.top20ByChance.find((e) => e.eligible);
    if (bestElig) labelUids.add(bestElig.unitid);
    if (res.qualifiedBackups[0]) labelUids.add(res.qualifiedBackups[0].unitid);
    if (res.qualifiedBackups[1]) labelUids.add(res.qualifiedBackups[1].unitid);

    const placedBoxes = [];

    items.forEach((ev) => {
      const cx = xOf(ev.fieldScore);
      const cy = yOf(ev.eligible ? ev.prob : 0.01);
      const yLo = yOf(ev.eligible ? ev.low80 : 0);
      const yHi = yOf(ev.eligible ? ev.high80 : 0.02);

      let fill = "#9a5306";
      let r = 5;
      if (!ev.eligible || ev.hasPrereqDisqualification) {
        fill = "#b42318";
        r = 4.5;
      } else if (ev.isBackup) {
        fill = "#157347";
        r = 6;
      } else if (ev.prob >= 0.30) {
        fill = "#1d4ed8";
        r = 5.5;
      } else if (ev.prob < 0.10) {
        fill = "#b42318";
        r = 4.8;
      }

      out += `<g class="chart-node" tabindex="0" role="button" data-uid="${escapeHtml(ev.unitid)}" aria-label="#${ev.fieldRank} ${escapeHtml(ev.school.name)}: ${ev.eligible ? (ev.prob * 100).toFixed(1) + "%" : "Ineligible"}">`;
      if (ev.eligible) {
        out += `<line x1="${cx.toFixed(1)}" y1="${yHi.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yLo.toFixed(1)}" stroke="${fill}" stroke-opacity="0.32" stroke-width="2" stroke-linecap="round" />`;
      }
      out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${fill}" stroke="#ffffff" stroke-width="1.5" />`;

      if (labelUids.has(ev.unitid)) {
        const SHORT_NAMES = {
          "243744": "Stanford",
          "166683": "MIT",
          "110404": "Caltech",
          "166027": "Harvard",
          "186131": "Princeton",
          "130794": "Yale",
          "144050": "UChicago",
          "215062": "UPenn",
          "190150": "Columbia",
          "190415": "Cornell",
          "211440": "Carnegie Mellon",
          "110635": "UC Berkeley",
          "110662": "UCLA",
          "123961": "USC",
          "139755": "Georgia Tech",
          "145637": "UIUC",
          "236948": "UW Seattle",
          "170976": "UMich",
          "228778": "UT Austin",
          "201645": "Case Western",
          "186380": "Rutgers",
          "243780": "Purdue",
          "240444": "UW-Madison",
          "163286": "UMD"
        };
        let shortNm = SHORT_NAMES[ev.unitid] || ev.school.name
          .replace(/^University of California,\s*/, "UC ")
          .replace(/^University of /, "U ")
          .replace(/\s+University$/, "")
          .replace(/\s+College$/, "");
        if (shortNm.length > 18) shortNm = shortNm.slice(0, 17).trim() + ".";
        const lx = Math.min(W - padR - 42, Math.max(padL + 28, cx));
        const ly = cy > padT + 22 ? cy - 10 : cy + 16;
        const collides = placedBoxes.some((b) => Math.abs(b.x - lx) < 76 && Math.abs(b.y - ly) < 16);
        if (!collides) {
          placedBoxes.push({ x: lx, y: ly });
          out += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="10" font-weight="600" fill="#141c24" pointer-events="none">${escapeHtml(shortNm)}</text>`;
        }
      }
      out += `</g>`;
    });

    svg.innerHTML = out;

    const stage = el("landscapeChartStage");
    svg.querySelectorAll(".chart-node").forEach((node) => {
      const uid = node.dataset.uid;
      const showTip = () => {
        const ev = EVAL_BY_UID[uid];
        if (!ev) return;
        clearTimeout(tooltipWarmResetTimer);
        tooltip.dataset.instant = tooltipWarm ? "true" : "false";
        tooltipWarm = true;

        const circle = node.querySelector("circle");
        circle.setAttribute("r", "8");
        const stageRect = stage.getBoundingClientRect();
        const cRect = circle.getBoundingClientRect();
        const relX = Math.min(stageRect.width - 110, Math.max(110, cRect.left - stageRect.left + cRect.width / 2));
        const relY = Math.max(12, cRect.top - stageRect.top - 8);

        tooltip.style.left = `${relX}px`;
        tooltip.style.top = `${relY}px`;
        const chanceLine = ev.eligible
          ? `<strong>${(ev.prob * 100).toFixed(1)}%</strong> (80% band: ${Math.round(ev.low80 * 100)}%-${Math.round(ev.high80 * 100)}%)`
          : `<strong>Ineligible</strong>`;
        tooltip.innerHTML = `
          <div style="font-weight:700;">#${ev.fieldRank} ${escapeHtml(ev.school.name)}</div>
          <div class="tabular">${chanceLine}</div>
          <div style="color:#cbd5e1;font-size:11px;">Score ${ev.fieldScore} · Base ${ev.eligible ? (ev.effBaseRate * 100).toFixed(1) + "%" : "N/A"} · Click to audit</div>
        `;
        tooltip.classList.remove("hidden");
      };

      const hideTip = () => {
        const ev = EVAL_BY_UID[uid];
        const circle = node.querySelector("circle");
        if (circle && ev) {
          circle.setAttribute("r", ev.isBackup ? "6" : (ev.prob >= 0.30 ? "5.5" : "5"));
        }
        tooltip.classList.add("hidden");
        clearTimeout(tooltipWarmResetTimer);
        tooltipWarmResetTimer = setTimeout(() => {
          tooltipWarm = false;
        }, 420);
      };

      node.addEventListener("mouseenter", showTip);
      node.addEventListener("focus", showTip);
      node.addEventListener("mouseleave", hideTip);
      node.addEventListener("blur", hideTip);
      node.addEventListener("click", () => openSchoolDrawer(uid));
      node.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openSchoolDrawer(uid);
        }
      });
    });
  }

  /* CLEAN SCANNABLE PROGRAM TABLE */
  function renderProgramTable(list, emptyMsg) {
    const q = (el("schoolTableSearch") ? el("schoolTableSearch").value : "").toLowerCase().trim();
    const filtered = q
      ? list.filter((ev) => ev.school.name.toLowerCase().includes(q) || (ev.school.state || "").toLowerCase().includes(q) || ev.category.toLowerCase().includes(q))
      : list;

    if (!filtered.length) {
      return `<div class="empty-state-box">${escapeHtml(q ? "No universities in this view match your search filter." : emptyMsg)}</div>`;
    }

    const rowsHtml = filtered.map((ev) => {
      const s = ev.school;
      const pct = (ev.prob * 100).toFixed(1);
      const lo = Math.round(ev.low80 * 100);
      const hi = Math.round(ev.high80 * 100);
      const earnTxt = ev.fieldEarn ? `$${Math.round(Number(ev.fieldEarn) / 1000)}k` : "N/R";
      const tpTag = s.test_policy === "test_blind"
        ? `<span class="pill pill-amber">Test-Blind</span>`
        : (s.test_policy === "test_required" ? `<span class="pill pill-neutral">Test-Req</span>` : "");
      const capTag = ev.hasRestrictedMajorGate ? `<span class="pill pill-neutral" title="Restricted direct-admit major cap">Capped Major</span>` : "";
      const prereqTag = ev.hasPrereqDisqualification ? `<span class="pill pill-red">Prereq Gap</span>` : "";
      const satRange = s.sat_25 && s.sat_75
        ? `SAT ${s.sat_25}-${s.sat_75}`
        : (s.test_policy === "test_blind" ? "Test-Blind" : "SAT Not Reported");
      const multiSub = ev.totalSelectedFields
        ? ` · Offers ${ev.offeredFieldCount}/${ev.totalSelectedFields} fields${Math.abs((ev.maxFieldProb || 0) - (ev.minFieldProb || 0)) >= 0.04 ? ` (${Math.round(ev.minFieldProb * 100)}%-${Math.round(ev.maxFieldProb * 100)}%)` : ""}`
        : "";

      return `
        <tr class="program-row ${!ev.eligible ? "is-ineligible" : ""}" tabindex="0" role="button" data-uid="${escapeHtml(ev.unitid)}" aria-label="Inspect ${escapeHtml(s.name)}">
          <td class="rank-cell">#${ev.fieldRank}</td>
          <td>
            <div class="school-cell-main">
              <span class="school-row-name">${escapeHtml(s.name)}</span>
              ${tpTag}${capTag}${prereqTag}
            </div>
            <div class="school-cell-sub">${s.is_public ? "Public" : "Private"} · ${escapeHtml(s.state)} · ${escapeHtml(satRange)}${s.usnews_display ? " · USN " + escapeHtml(s.usnews_display) : ""}${escapeHtml(multiSub)}</div>
          </td>
          <td class="num-col hide-mobile" title="Research &amp; Peer Rep ${ev.resScore} · Selectivity ${ev.selScore}${ev.resrcScore !== null ? " · Resources " + ev.resrcScore : ""}${ev.earnScore !== null ? " · Earnings " + ev.earnScore : ""}">${ev.fieldScore.toFixed(1)}</td>
          <td class="num-col hide-mobile">${ev.eligible ? (ev.effBaseRate * 100).toFixed(1) + "%" : "N/A"}</td>
          <td class="num-col hide-mobile">${escapeHtml(earnTxt)}</td>
          <td><span class="pill ${categoryPillClass(ev.category)}">${escapeHtml(shortCategoryLabel(ev.category))}</span></td>
          <td class="chance-cell">
            <div class="chance-top-line">
              <span class="chance-pct">${ev.eligible ? pct + "%" : "Ineligible"}</span>
              <span class="chance-band-txt">${ev.eligible ? `${lo}%-${hi}%` : "Blocked"}</span>
            </div>
            <div class="whisker-track" aria-hidden="true">
              <div class="whisker-range ${ev.isBackup ? "range-green" : ""}" style="left:${lo}%;width:${Math.max(2, hi - lo)}%;"></div>
              <div class="whisker-dot ${ev.isBackup ? "dot-green" : ""}" style="left:calc(${Math.min(98, Math.round(ev.prob * 100))}% - 1.5px);"></div>
            </div>
          </td>
          <td class="action-col">
            <button type="button" class="btn btn-secondary btn-xs btn-what-it-takes" data-what-uid="${escapeHtml(ev.unitid)}" aria-label="What it takes to get into ${escapeHtml(s.name)}">What It Takes</button>
          </td>
        </tr>
      `;
    }).join("");

    return `
      <table class="program-table">
        <thead>
          <tr>
            <th>Rank</th>
            <th>University</th>
            <th class="num-col hide-mobile">Field Score</th>
            <th class="num-col hide-mobile">Eff. Base Rate</th>
            <th class="num-col hide-mobile">5-Yr Pay</th>
            <th>Tier</th>
            <th class="num-col">Chance (80% Band)</th>
            <th class="action-col">Path In</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }

  function wireProgramRowClicks(container) {
    if (!container) return;
    container.querySelectorAll("[data-what-uid]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openSchoolDrawer(btn.dataset.whatUid, "what_it_takes");
      });
    });
    container.querySelectorAll("[data-uid]").forEach((row) => {
      const uid = row.dataset.uid;
      row.addEventListener("click", () => openSchoolDrawer(uid, "audit"));
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          if (e.target && e.target.dataset && e.target.dataset.whatUid) return;
          e.preventDefault();
          openSchoolDrawer(uid, "audit");
        }
      });
    });
  }

  function formatCredibilityBadgeText(peer) {
    const pct = peer.conf_pct !== undefined ? peer.conf_pct : Math.round((peer.conf || 0.5) * 100);
    if (peer.tier && String(peer.tier).startsWith("tier_2")) {
      return `${pct}% Proof-Verified`;
    }
    return `${pct}% Credibility`;
  }

  function formatCredibilityTooltip(peer) {
    const sigs = Array.isArray(peer.signals) && peer.signals.length ? peer.signals.join(" · ") : (peer.tier_label || "");
    const capNote = (peer.tier && String(peer.tier).startsWith("tier_2"))
      ? "Forensically audited proof attachment (up to 90% weight)."
      : "Self-reported post completeness & plausibility score (capped at 78% without uploaded admission letter).";
    return `${capNote} Signals: ${sigs}`;
  }

  function renderPeerActionLinks(peer) {
    if (peer && peer.archive && peer.archive.post_id) {
      return `
        <button type="button" class="btn btn-ghost btn-xs btn-open-archive" data-archive-id="${escapeHtml(peer.id)}">Archive Snapshot</button>
        <a class="ext-link" href="${escapeHtml(peer.archive.archive_ui_url)}" target="_blank" rel="noopener" title="Open archived post in Arctic Shift reader">Arctic Shift ${EXT_LINK_SVG}</a>
      `;
    }
    return `<a class="ext-link" href="${escapeHtml((peer && peer.url) || "#")}" target="_blank" rel="noopener">Forum Post ${EXT_LINK_SVG}</a>`;
  }

  function wireArchiveButtons(container) {
    if (!container) return;
    container.querySelectorAll("[data-archive-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openArchiveSnapshotDrawer(btn.dataset.archiveId);
      });
    });
  }

  function openArchiveSnapshotDrawer(peerId) {
    if (!CROWDSOURCED || !Array.isArray(CROWDSOURCED.peers)) return;
    const peer = CROWDSOURCED.peers.find((p) => p.id === peerId);
    if (!peer) return;
    OPEN_DRAWER_UID = null;
    OPEN_ARCHIVE_PEER_ID = peerId;

    const arch = peer.archive || {};
    const st = peer.stats || {};
    const statItems = [
      st.sat ? `SAT ${st.sat}` : null,
      st.act ? `ACT ${st.act}` : null,
      st.cur_note ? st.cur_note : (st.gpa ? `4.0-Index ${st.gpa}` : null),
      (!st.cur_note && st.ib) ? `IB ${st.ib}/45` : null,
      st.to ? "Test-Optional" : null,
      st.intl ? "International" : "U.S. Pool",
      st.aid ? "Requested Aid" : null
    ].filter(Boolean).join(" · ");

    el("drawerBadges").innerHTML = `
      <span class="pill pill-blue">Captured Reddit Archive</span>
      <span class="pill pill-neutral">r/${escapeHtml(arch.sub || "collegeresults")}</span>
      <span class="pill ${peer.conf >= 0.70 ? "pill-green" : "pill-amber"} tabular">${escapeHtml(formatCredibilityBadgeText(peer))}</span>
    `;
    el("drawerSchoolName").textContent = arch.title || `${peer.major || "Applicant"} Archived Outcome Dossier`;
    el("drawerSubmeta").textContent = `Post ID ${arch.post_id || peer.id} · Captured author u/${arch.author || "[deleted]"} · Posted ${arch.date || "2021-2026 window"}`;

    const decPills = (peer.decisions || []).map((d) => {
      const cls = d.outcome === "accepted" ? "pill-green" : (d.outcome === "rejected" ? "pill-red" : "pill-amber");
      return `<span class="pill ${cls}">${escapeHtml(d.school)}: ${escapeHtml(d.outcome)}</span>`;
    }).join("");

    const tagPills = (arch.tags || peer.traits || []).map((t) =>
      `<span class="pill pill-neutral">${escapeHtml(String(t).replace(/_/g, " "))}</span>`
    ).join("");

    el("drawerBodyContent").innerHTML = `
      <div class="archive-dossier-box">
        <div style="font-weight:700;color:var(--ink);margin-bottom:4px;">Captured Pre-Deletion Archive Snapshot</div>
        <div class="micro-note" style="color:var(--ink-2);">
          Applicants on <code>r/collegeresults</code> and <code>r/IntlToUSA</code> routinely delete live posts after enrolling to prevent doxxing. We preserved this structured dossier from the Project Arctic Shift snapshot at harvest time so peer evidence remains auditable even when Reddit pages are deleted or upstream archive mirrors undergo maintenance.
        </div>
        ${arch.quote ? `<div class="archive-quote-block"><strong>Verbatim Archived Excerpt:</strong> &ldquo;${escapeHtml(arch.quote)}&rdquo;</div>` : ""}
        <div style="font-size:0.8125rem;color:var(--ink);margin-top:8px;"><strong>Close-Read Summary:</strong> ${escapeHtml(arch.note || peer.excerpt || "")}</div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:10px;">
          ${arch.archive_ui_url ? `<a class="ext-link" href="${escapeHtml(arch.archive_ui_url)}" target="_blank" rel="noopener">Arctic Shift Web Reader ${EXT_LINK_SVG}</a>` : ""}
          ${arch.arctic_api_url ? `<a class="ext-link" href="${escapeHtml(arch.arctic_api_url)}" target="_blank" rel="noopener">Arctic Shift Raw JSON API ${EXT_LINK_SVG}</a>` : ""}
          ${arch.reddit_url ? `<a class="ext-link" href="${escapeHtml(arch.reddit_url)}" target="_blank" rel="noopener">Original Reddit URL (may be deleted) ${EXT_LINK_SVG}</a>` : ""}
        </div>
      </div>

      <div class="drawer-section-title">Extracted Academic &amp; Hook Profile</div>
      <div class="micro-note" style="color:var(--ink);font-size:0.8125rem;">
        <strong>Intended Major:</strong> ${escapeHtml(peer.major || "Undecided")} · <strong>Metrics:</strong> ${escapeHtml(statItems || "Partial stats")}
        ${arch.hooks ? ` · <strong>Reported Hooks:</strong> ${escapeHtml(arch.hooks)}` : ""}
      </div>
      ${tagPills ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;">${tagPills}</div>` : ""}

      <div class="drawer-section-title">Recorded College Decisions (${(peer.decisions || []).length})</div>
      <div class="peer-decisions">${decPills}</div>

      <div class="drawer-section-title">Why This Record Scored ${peer.conf_pct}% Credibility</div>
      <div class="micro-note" style="color:var(--ink-2);margin-bottom:6px;">
        Self-reported Reddit records cap at <strong>78%</strong> (Tier 3A max weight 0.78) because no official portal PDF or screenshot was uploaded. Uploaded admission letters in <em>Submit a New Acceptance with Proof</em> reach <strong>90%</strong> (Tier 2A).
      </div>
      <ul style="margin:4px 0 0 18px;padding:0;font-size:0.78125rem;color:var(--ink);">
        ${(peer.signals || []).map((sig) => `<li style="margin-bottom:3px;">${escapeHtml(sig)}</li>`).join("")}
      </ul>
    `;

    el("drawerBackdrop").classList.remove("hidden");
    const drawer = el("schoolDetailDrawer");
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
  }

  function renderWhatItTakesHtml(uid) {
    const sim = window.CollegeChancesEngine.simulateWhatItTakes(uid, readFormProfile(), CATALOG, CROWDSOURCED);
    if (!sim) return `<div class="micro-note">Unable to simulate levers for this institution.</div>`;

    const basePct = sim.baseline.eligible ? `${(sim.baseline.prob * 100).toFixed(1)}%` : "Ineligible (0%)";
    const targetPct = `${Math.round(sim.targetProb * 100)}%`;

    let verdictInner = "";
    if (sim.alreadyMeetsTarget) {
      verdictInner = `
        <div class="wit-verdict-title">Your Current Profile Already Meets ${escapeHtml(sim.targetLabel)}</div>
        <div class="micro-note" style="color:var(--ink);">
          Estimated chance is <strong class="tabular">${basePct}</strong> (80% band: ${Math.round(sim.baseline.low80 * 100)}%-${Math.round(sim.baseline.high80 * 100)}%). Review the wizard rows below to see which factors protect or further raise your odds.
        </div>
      `;
    } else if (sim.singleWinningLevers.length > 0) {
      const names = sim.singleWinningLevers.map((l) => `<strong>${escapeHtml(l.proposedMove)}</strong> (reaches ${(l.newProb * 100).toFixed(1)}%)`).join(" or ");
      verdictInner = `
        <div class="wit-verdict-title">1 Wizard Move Alone Unlocks ${escapeHtml(sim.targetLabel)}</div>
        <div class="micro-note" style="color:var(--ink);">
          Moving from <strong class="tabular">${basePct}</strong>: ${names}. Click <strong>Apply Move</strong> on any highlighted green card below to test it live.
        </div>
      `;
    } else if (sim.combinedPath.steps.length > 0) {
      const finalPct = (sim.combinedPath.finalProb * 100).toFixed(1);
      const headerTxt = sim.combinedPath.reachesTarget
        ? `Shortest Combined Path to ${sim.targetLabel}: ${sim.combinedPath.steps.length} Moves (${basePct} to ${finalPct}%)`
        : `Maximum Actionable Unhooked Path (${basePct} to ${finalPct}% across ${sim.combinedPath.steps.length} moves)`;
      const stepsLi = sim.combinedPath.steps.map((st) =>
        `<li><strong>${escapeHtml(st.proposedMove)}</strong> <span class="tabular" style="color:var(--primary-deep);">(reaches ${(st.cumProb * 100).toFixed(1)}%)</span></li>`
      ).join("");
      verdictInner = `
        <div class="wit-verdict-title">${escapeHtml(headerTxt)}</div>
        <ol class="wit-path-steps">${stepsLi}</ol>
        ${sim.lotteryCeilingNote ? `<div class="micro-note" style="margin-bottom:8px;color:var(--ink-2);">${escapeHtml(sim.lotteryCeilingNote)}</div>` : ""}
        <button type="button" class="btn btn-primary btn-xs" id="btnApplyCombinedWitPath">Apply Combined Path to My Profile</button>
      `;
    } else {
      verdictInner = `
        <div class="wit-verdict-title">Actionable Wizard Levers Already Maxed (${basePct} vs ${targetPct} Target)</div>
        <div class="micro-note" style="color:var(--ink-2);">
          ${escapeHtml(sim.lotteryCeilingNote || sim.baseline.ineligibleReason || "All self-editable academic and holistic levers are already at their ceiling for this institution.")}
        </div>
      `;
    }

    const cardsHtml = sim.levers.map((lv, idx) => {
      const deltaPts = (lv.delta * 100);
      const sign = deltaPts > 0.05 ? "+" : "";
      let badgeHtml = `<span class="pill pill-neutral tabular">0.0 pts</span>`;
      if (lv.unlocksTargetAlone) {
        badgeHtml = `<span class="pill pill-green tabular">Unlocks ${targetPct}+ Alone (${(lv.newProb * 100).toFixed(1)}%)</span>`;
      } else if (lv.clearsBlocker) {
        badgeHtml = `<span class="pill pill-amber tabular">Clears Blocker (${(lv.newProb * 100).toFixed(1)}%)</span>`;
      } else if (lv.isStructuralContext) {
        badgeHtml = deltaPts > 0.1
          ? `<span class="pill pill-neutral tabular">Context: ${sign}${deltaPts.toFixed(1)} pts</span>`
          : `<span class="pill pill-neutral">Context Only</span>`;
      } else if (deltaPts >= 0.1) {
        badgeHtml = `<span class="pill pill-blue tabular">${sign}${deltaPts.toFixed(1)} pts (to ${(lv.newProb * 100).toFixed(1)}%)</span>`;
      }

      return `
        <div class="wit-lever-card ${lv.unlocksTargetAlone ? "is-winner" : ""} ${lv.isStructuralContext ? "is-context" : ""}">
          <div class="wit-lever-top">
            <span class="wit-lever-q">${escapeHtml(lv.wizardQuestion)}</span>
            ${badgeHtml}
          </div>
          <div class="micro-note" style="margin-top:0;margin-bottom:3px;"><strong>Your Current Input:</strong> ${escapeHtml(lv.currentValue)}</div>
          <div class="wit-lever-move">${escapeHtml(lv.proposedMove)}</div>
          <div class="wit-lever-foot">
            <span class="micro-note" style="margin:0;flex:1;">${escapeHtml(lv.note)}</span>
            ${lv.actionable && lv.patch && (lv.delta > 0.001 || lv.clearsBlocker)
              ? `<button type="button" class="btn btn-secondary btn-xs btn-apply-single-wit" data-wit-idx="${idx}">Apply Move</button>`
              : ""}
          </div>
        </div>
      `;
    }).join("");

    return `
      <div class="wit-verdict-box ${sim.alreadyMeetsTarget || sim.singleWinningLevers.length ? "wit-verdict-pass" : ""}">
        ${verdictInner}
      </div>
      <div class="drawer-section-title">All Wizard Inputs &amp; Exact Impact at ${escapeHtml(sim.school.name)}</div>
      <div class="wit-lever-list" id="witLeverListWrap">${cardsHtml}</div>
    `;
  }

  /* SLIDE-OVER UNIVERSITY AUDIT & WHAT-IT-TAKES DRAWER */
  function openSchoolDrawer(uid, requestedTab) {
    const ev = EVAL_BY_UID[uid];
    if (!ev) return;
    OPEN_ARCHIVE_PEER_ID = null;
    OPEN_DRAWER_UID = uid;
    if (requestedTab === "what_it_takes" || requestedTab === "audit") {
      DRAWER_TAB = requestedTab;
    }
    const s = ev.school;
    const pct = (ev.prob * 100).toFixed(1);
    const lo = Math.round(ev.low80 * 100);
    const hi = Math.round(ev.high80 * 100);
    const wp = LAST_EVAL && LAST_EVAL.profile.rankingWeights ? LAST_EVAL.profile.rankingWeights.pct : { research: 48, selectivity: 30, resources: 10, earnings: 12 };

    el("drawerBadges").innerHTML = `
      <span class="pill pill-neutral">Field Rank #${ev.fieldRank}</span>
      <span class="pill ${categoryPillClass(ev.category)}">${escapeHtml(ev.category)}</span>
      <span class="pill pill-neutral">${s.is_public ? "Public" : "Private"} (${escapeHtml(s.state)})</span>
      <span class="pill ${s.test_policy === "test_blind" ? "pill-amber" : "pill-neutral"}">${s.test_policy === "test_blind" ? "Test-Blind" : (s.test_policy === "test_required" ? "Test-Required" : "Test-Optional")}</span>
    `;
    el("drawerSchoolName").textContent = s.name;
    const earnStr = ev.fieldEarn ? ` · 5-yr median field earnings $${Number(ev.fieldEarn).toLocaleString()}` : "";
    const extraPillars = (ev.resrcScore !== null && ev.earnScore !== null) ? ` / ${wp.resources}% Resources ${ev.resrcScore} / ${wp.earnings}% Pay ${ev.earnScore}` : "";
    el("drawerSubmeta").textContent = `Field Score ${ev.fieldScore} (${wp.research}% Research & Peer Rep ${ev.resScore} / ${wp.selectivity}% Selectivity ${ev.selScore}${extraPillars}) · Reported CIP ${ev.reportedCips}${earnStr}`;

    const modeSwitchHtml = `
      <div class="drawer-mode-bar">
        <div class="seg-control seg-full" role="tablist" aria-label="University inspection views">
          <button type="button" class="seg-btn ${DRAWER_TAB === "what_it_takes" ? "active" : ""}" data-drawer-mode="what_it_takes">What It Takes to Get In</button>
          <button type="button" class="seg-btn ${DRAWER_TAB === "audit" ? "active" : ""}" data-drawer-mode="audit">Factor Math &amp; Peer Outcomes</button>
        </div>
      </div>
    `;

    let tabBodyHtml = "";
    if (DRAWER_TAB === "what_it_takes") {
      tabBodyHtml = renderWhatItTakesHtml(uid);
    } else {
      const warnHtml = (ev.warnings || []).length
        ? `<div class="prereq-callout prereq-caution" style="margin-bottom:14px;">` +
          ev.warnings.map((w) => `<div style="font-size:12px;margin-bottom:3px;"><strong>Policy Note:</strong> ${escapeHtml(w)}</div>`).join("") +
          `</div>`
        : "";

      const multiBreakdownHtml = Array.isArray(ev.perFieldBreakdown) && ev.perFieldBreakdown.length
        ? `<div class="drawer-section-title">Per-Field Breakdown Across Your ${ev.totalSelectedFields} Candidate Fields</div>
           <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">` +
          ev.perFieldBreakdown.map((fb) => {
            const cls = !fb.eligible ? "pill-red" : (fb.isBackup ? "pill-green" : (fb.prob >= 0.30 ? "pill-blue" : "pill-amber"));
            return `<span class="pill ${cls} tabular">${escapeHtml(fb.shortTitle)}: ${fb.eligible ? (fb.prob * 100).toFixed(1) + "%" : "Ineligible"}${fb.hasCap ? " (Capped)" : ""}</span>`;
          }).join("") +
          `</div>`
        : "";

      const factorsHtml = (ev.factors || []).length
        ? `<table class="factors-table"><tbody>` +
          ev.factors.map((f) => `
            <tr>
              <td style="width:32%;font-weight:600;color:var(--ink);">${escapeHtml(f.label)}</td>
              <td style="width:20%;font-weight:600;color:var(--primary);" class="tabular">${escapeHtml(f.impact)}</td>
              <td style="color:var(--ink-2);">${escapeHtml(f.detail)}</td>
            </tr>
          `).join("") +
          `</tbody></table>`
        : `<div class="micro-note">Ineligible before log-odds factor scoring. Switch to <strong>What It Takes to Get In</strong> above to see which requirement unblocks eligibility.</div>`;

      const peersHtml = (ev.matchedPeers || []).length
        ? `<div class="compact-audit-list">` +
          ev.matchedPeers.map((mp) => {
            const p = mp.peer;
            const stTxt = [
              p.stats.sat ? `${p.stats.sat} SAT` : null,
              p.stats.act ? `${p.stats.act} ACT` : null,
              p.stats.cur_note ? p.stats.cur_note : (p.stats.gpa ? `${p.stats.gpa} GPA` : null),
              (!p.stats.cur_note && p.stats.ib) ? `${p.stats.ib}/45 IB` : null
            ].filter(Boolean).join(", ") || "Test-opt / partial stats";
            const mPct = mp.matchPct !== undefined ? mp.matchPct : Math.round((mp.sim || 0.7) * 100);
            const mTip = (mp.matchReasons && mp.matchReasons.length) ? `Matched on: ${mp.matchReasons.join(" · ")}` : "Heuristic profile similarity";
            return `
              <div class="audit-row">
                <div class="audit-row-head">
                  <span>
                    <span class="pill ${mp.outcome === "accepted" ? "pill-green" : "pill-red"}">${escapeHtml(mp.outcome)}</span>
                    <strong style="font-size:12px;margin-left:4px;" title="${escapeHtml(formatCredibilityTooltip(p))}">${escapeHtml(p.major || p.source)} · ${escapeHtml(formatCredibilityBadgeText(p))}</strong>
                  </span>
                  <span class="peer-link-group">
                    <span class="pill ${peerMatchBadgeClass(mPct)} tabular" title="${escapeHtml(mTip)}">${mPct}% Match</span>
                    ${renderPeerActionLinks(p)}
                  </span>
                </div>
                <div class="micro-note"><strong>Stats:</strong> ${escapeHtml(stTxt)}${mp.matchReasons && mp.matchReasons.length ? " · " + escapeHtml(mp.matchReasons.slice(0, 3).join(", ")) : ""}</div>
                <div class="micro-note">${escapeHtml((p.excerpt || "").slice(0, 170))}</div>
              </div>
            `;
          }).join("") +
          `</div>`
        : `<div class="micro-note">No school-specific peer row matched closely; estimate uses Tier 1 institutional baseline plus 3,901-profile global trait calibration.</div>`;

      const ssenHtml = ev.uchicagoSsenGuidance
        ? `<div class="uchicago-ssen-box">
             <div style="font-weight:700;color:var(--primary-deep);margin-bottom:4px;">${escapeHtml(ev.uchicagoSsenGuidance.headline)}</div>
             <div style="margin-bottom:3px;"><strong>Eligibility &amp; Window:</strong> ${escapeHtml(ev.uchicagoSsenGuidance.eligibility)}</div>
             <div style="margin-bottom:3px;"><strong>Turnaround &amp; Release:</strong> ${escapeHtml(ev.uchicagoSsenGuidance.turnaroundAndRelease)}</div>
             <div style="margin-bottom:3px;"><strong>${escapeHtml(ev.uchicagoSsenGuidance.commonAppRule)}</strong></div>
             <div><strong>Recs &amp; Essays:</strong> ${escapeHtml(ev.uchicagoSsenGuidance.recAndEssayRule)}</div>
           </div>`
        : "";

      tabBodyHtml = `
        ${ssenHtml}
        ${warnHtml}
        ${multiBreakdownHtml}
        <div class="drawer-section-title">Primary Institutional &amp; Field Anchor (Tier 1)</div>
        <div class="micro-note" style="color:var(--ink-2);">
          ${escapeHtml(ev.baseSourceNote || "")} · Effective Major/Residency Base Rate: <strong class="tabular">${ev.eligible ? (ev.effBaseRate * 100).toFixed(1) + "%" : "N/A"}</strong> (Campus <strong class="tabular">${(s.admit_rate * 100).toFixed(1)}%</strong>) · 2-yr Bachelor's Grads: <strong class="tabular">${ev.grads2yr}</strong> · 2-yr PhDs: <strong class="tabular">${ev.phd2yr}</strong> · OpenAlex h-index: <strong class="tabular">${s.openalex.h_index}</strong> (2-yr citedness ${s.openalex.citedness_2yr}).
        </div>

        <div class="drawer-section-title">Calibrated Log-Odds Factor Breakdown</div>
        ${factorsHtml}

        <div class="drawer-section-title">Closest Graded Peer Outcomes at ${escapeHtml(s.name)} (${ev.matchedPeers.length})</div>
        ${peersHtml}
      `;
    }

    el("drawerBodyContent").innerHTML = `
      <div class="drawer-hero-prob">
        <div class="drawer-prob-row">
          <div>
            <div class="kpi-label">Estimated Admission Probability</div>
            <div class="drawer-prob-big">${ev.eligible ? pct + "%" : "Ineligible"}</div>
          </div>
          <div style="text-align:right;">
            <div class="kpi-label">Computed 80% Interval</div>
            <div style="font-weight:700;font-size:0.95rem;" class="tabular">${ev.eligible ? `${lo}% to ${hi}%` : "Blocked"}</div>
          </div>
        </div>
        <div class="whisker-track" style="height:8px;margin-top:10px;">
          <div class="whisker-range ${ev.isBackup ? "range-green" : ""}" style="left:${lo}%;width:${Math.max(2, hi - lo)}%;"></div>
          <div class="whisker-dot ${ev.isBackup ? "dot-green" : ""}" style="left:calc(${Math.min(98, Math.round(ev.prob * 100))}% - 1.5px);"></div>
        </div>
        <div class="micro-note" style="margin-top:8px;color:var(--ink);">${escapeHtml(ev.backupVerdict)}</div>
      </div>

      ${modeSwitchHtml}
      ${tabBodyHtml}
    `;

    el("drawerBodyContent").querySelectorAll("[data-drawer-mode]").forEach((btn) => {
      btn.addEventListener("click", () => openSchoolDrawer(uid, btn.dataset.drawerMode));
    });
    wireArchiveButtons(el("drawerBodyContent"));

    if (DRAWER_TAB === "what_it_takes") {
      const sim = window.CollegeChancesEngine.simulateWhatItTakes(uid, readFormProfile(), CATALOG, CROWDSOURCED);
      const combBtn = el("btnApplyCombinedWitPath");
      if (combBtn && sim && sim.combinedPath && sim.combinedPath.patch) {
        combBtn.addEventListener("click", () => {
          applyPartialProfilePatch(sim.combinedPath.patch);
        });
      }
      el("drawerBodyContent").querySelectorAll(".btn-apply-single-wit").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.witIdx);
          if (sim && sim.levers[idx] && sim.levers[idx].patch) {
            applyPartialProfilePatch(sim.levers[idx].patch);
          }
        });
      });
    }

    el("drawerBackdrop").classList.remove("hidden");
    const drawer = el("schoolDetailDrawer");
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
  }

  function closeSchoolDrawer() {
    OPEN_DRAWER_UID = null;
    OPEN_ARCHIVE_PEER_ID = null;
    el("drawerBackdrop").classList.add("hidden");
    const drawer = el("schoolDetailDrawer");
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
  }

  function switchExplorerView(viewName) {
    ACTIVE_VIEW = viewName;
    document.querySelectorAll(".view-tab").forEach((btn) => {
      const active = btn.dataset.view === viewName;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    ["top20", "backups", "targets_traps", "peers"].forEach((v) => {
      const panel = el(`view-${v}`);
      if (panel) panel.classList.toggle("hidden", v !== viewName);
    });
    el("schoolTableControls").classList.toggle("hidden", viewName === "peers");
    el("top20SortGroup").classList.toggle("hidden", viewName !== "top20");
    el("peerFilterWrap").classList.toggle("hidden", viewName !== "peers");
  }

  function renderPeersList() {
    if (!LAST_EVAL || !CROWDSOURCED) return;
    const filter = el("peerSourceFilter").value;
    let pool = CROWDSOURCED.peers || [];
    if (filter === "tier_2") {
      pool = pool.filter((p) => p.tier && p.tier.startsWith("tier_2"));
    } else if (filter === "reddit") {
      pool = pool.filter((p) => ["reddit_close_read", "collegeresults", "intltousa"].includes(p.source));
    } else if (filter === "collegeconfidential") {
      pool = pool.filter((p) => p.source === "collegeconfidential");
    } else if (filter === "dcurbanmom") {
      pool = pool.filter((p) => p.source === "dcurbanmom");
    }

    const matched = pool.length ? matchPeersFromFilteredPool(LAST_EVAL.profile, LAST_EVAL.fieldMeta, pool, 12) : [];
    const wrap = el("peersContainer");
    if (!matched.length) {
      wrap.innerHTML = `<div class="empty-state-box">No graded records in this source tier yet. Submit a proof-backed profile in Submit a New Acceptance with Proof to populate Tier 2.</div>`;
      return;
    }

    wrap.innerHTML = matched.map((m) => {
      const p = m.peer;
      const st = p.stats || {};
      const statChips = [
        st.sat ? `SAT ${st.sat}` : null,
        st.act ? `ACT ${st.act}` : null,
        st.cur_note ? st.cur_note : (st.gpa ? `4.0-Index ${st.gpa}` : null),
        (!st.cur_note && st.ib) ? `IB ${st.ib}/45` : null,
        st.to ? "Test-Optional" : null,
        st.intl ? "International" : null,
        ...(st.hooks || []).map((h) => `Hook: ${h}`)
      ].filter(Boolean).join(" · ");

      const mPct = m.matchPct !== undefined ? m.matchPct : Math.round((m.sim || 0.7) * 100);
      const mReasons = m.matchReasons || [];
      const mTip = mReasons.length ? `Matched on: ${mReasons.join(" · ")}` : "Heuristic profile similarity";
      const tierBadgeClass = p.conf >= 0.70 ? "pill-green" : (p.conf >= 0.45 ? "pill-blue" : "pill-amber");
      const decHtml = (p.decisions || []).map((d) => {
        const cls = d.outcome === "accepted" ? "pill-green" : (d.outcome === "rejected" ? "pill-red" : "pill-amber");
        return `<span class="pill ${cls}">${escapeHtml(d.school)}: ${escapeHtml(d.outcome)}</span>`;
      }).join("");

      const shortTierLabel = (p.tier_label || "").split("(")[0].replace("Structured Student Outcome Post", "Reddit Structured").replace("Semi-Structured Decision Post", "Forum Decision").replace("Anonymous Parent Post", "Parent Board").trim();
      return `
        <div class="peer-row">
          <div class="peer-row-head">
            <div class="peer-title-group">
              <strong>${escapeHtml(p.major || "Undecided")}</strong>
              <span class="pill ${tierBadgeClass} tabular" style="margin-left:6px;" title="${escapeHtml(formatCredibilityTooltip(p))}">${escapeHtml(shortTierLabel)} · ${escapeHtml(formatCredibilityBadgeText(p))}</span>
            </div>
            <span class="peer-link-group">
              <span class="pill ${peerMatchBadgeClass(mPct)} tabular" title="${escapeHtml(mTip)}">${mPct}% Match</span>
              ${renderPeerActionLinks(p)}
            </span>
          </div>
          <div class="micro-note" style="margin-bottom:4px;"><strong>Profile:</strong> ${escapeHtml(statChips || "Partial forum report")}${mReasons.length ? ` · <strong>Aligned:</strong> ${escapeHtml(mReasons.join(", "))}` : ""}</div>
          <div style="font-size:0.8125rem;color:var(--ink-2);">${escapeHtml(p.excerpt || "")}</div>
          <div class="peer-decisions">${decHtml}</div>
        </div>
      `;
    }).join("");
    wireArchiveButtons(wrap);
  }

  function matchPeersFromFilteredPool(profile, fieldMeta, pool, limit) {
    const strict = window.CollegeChancesEngine.findSimilarPeers(profile, fieldMeta, null, pool, limit, false);
    if (strict.length >= Math.min(3, pool.length)) return strict;
    // Fallback when user explicitly selects a tiny source filter (such as DC Urban Moms or local Tier 2)
    const scored = pool.map((p) => {
      const s = window.CollegeChancesEngine.computePeerSimilarity(profile, fieldMeta, p, false);
      return {
        peer: p,
        sim: s.sim,
        matchPct: s.matchPct,
        matchReasons: s.reasons,
        rankScore: s.sim * (0.82 + 0.18 * (p.conf || 0.5))
      };
    });
    scored.sort((a, b) => b.rankScore - a.rankScore);
    return scored.slice(0, limit);
  }

  function recalculatePreloadPreview() {
    if (!window.CollegeChancesEngine || typeof window.CollegeChancesEngine.normalizeProfile !== "function") return;
    const rawProfile = readFormProfile();
    const p = window.CollegeChancesEngine.normalizeProfile(rawProfile);
    if (el("liveConcordanceText")) {
      el("liveConcordanceText").textContent = `${p.gpa4.toFixed(2)} / 4.00`;
      if (el("liveConcordanceBox")) el("liveConcordanceBox").title = p.gpaBasis || "";
    }
    const selOpt = el("fieldSelect") && el("fieldSelect").selectedOptions && el("fieldSelect").selectedOptions[0];
    const fallbackTitle = selOpt ? selOpt.textContent : "Computer Science & Computing";
    updateRailSummaryBadges({
      profile: p,
      fieldMeta: {
        title: fallbackTitle,
        subFields: CANDIDATE_FIELDS.map((c) => ({ code: c, title: c }))
      },
      top20ByRank: []
    });
    renderDistinctionPreview({ profile: p, fieldMeta: { title: fallbackTitle } });
    if (!LAST_EVAL && el("top20Container")) {
      el("top20Container").innerHTML = DATA_LOAD_FAILED
        ? `<div class="empty-state-box">Dataset download was interrupted. Click <strong>Retry Load</strong> at the top of the page to load university rankings.</div>`
        : `<div class="empty-state-box">Loading 1,233 colleges and 3,911 graded peer outcomes...</div>`;
    }
  }

  function recalculate() {
    if (!CATALOG || !CROWDSOURCED) {
      recalculatePreloadPreview();
      return;
    }
    mergeAllPeers();
    const rawProfile = readFormProfile();
    const res = window.CollegeChancesEngine.rankFieldForProfile(CATALOG, CROWDSOURCED, rawProfile);
    if (!res) return;
    LAST_EVAL = res;

    EVAL_BY_UID = {};
    const allEvList = Array.isArray(res.allEvaluated)
      ? res.allEvaluated
      : [...res.top20ByRank, ...res.qualifiedBackups, ...res.targetsOutsideTop20, ...res.trapDisqualified];
    allEvList.forEach((ev) => {
      EVAL_BY_UID[ev.unitid] = ev;
    });

    if (el("liveConcordanceText")) {
      el("liveConcordanceText").textContent = `${res.profile.gpa4.toFixed(2)} / 4.00`;
      el("liveConcordanceBox").title = res.profile.gpaBasis;
    }

    updateRailSummaryBadges(res);
    renderDistinctionPreview(res);
    renderPrereqReadiness(res);
    renderSummary(res);
    renderLandscapeChart(res);

    const top20List = TOP20_SORT === "chance" ? res.top20ByChance : res.top20ByRank;
    el("top20Container").innerHTML = renderProgramTable(top20List, "No Top-20 programs found.");
    wireProgramRowClicks(el("top20Container"));

    el("backupsContainer").innerHTML = renderProgramTable(
      res.qualifiedBackups,
      "No Top-90 program in this field reached >=52% probability for your current profile. Check Targets & Trap Audit or adjust testing and prerequisites."
    );
    wireProgramRowClicks(el("backupsContainer"));

    el("targetsContainer").innerHTML = renderProgramTable(
      res.targetsOutsideTop20,
      "All accessible programs in #21-#60 either qualified as Backups or fell into Reaches."
    );
    wireProgramRowClicks(el("targetsContainer"));

    const trapItems = [];
    res.trapDisqualified.forEach((ev) => {
      trapItems.push(`
        <div class="audit-row audit-row-clickable" tabindex="0" role="button" data-uid="${escapeHtml(ev.unitid)}">
          <div class="audit-row-head">
            <strong>#${ev.fieldRank} ${escapeHtml(ev.school.name)}</strong>
            <span class="peer-link-group">
              <span class="pill pill-red">${ev.eligible ? Math.round(ev.prob * 100) + "% (Disqualified)" : "Ineligible"}</span>
              <button type="button" class="btn btn-secondary btn-xs btn-what-it-takes" data-what-uid="${escapeHtml(ev.unitid)}">What It Takes</button>
            </span>
          </div>
          <div class="micro-note">${escapeHtml(ev.backupVerdict)}</div>
        </div>
      `);
    });
    (res.fieldMeta.excluded_notable || []).slice(0, 5).forEach((ex) => {
      trapItems.push(`
        <div class="audit-row">
          <div class="audit-row-head">
            <strong>${escapeHtml(ex.name)}</strong>
            <span class="pill pill-neutral">Cohort Exclusion</span>
          </div>
          <div class="micro-note">${escapeHtml(ex.reason)}</div>
        </div>
      `);
    });
    if ((res.fieldMeta.notable_non_offering || []).length) {
      trapItems.push(`
        <div class="audit-row">
          <div class="audit-row-head">
            <strong>0 Federal Bachelor's Filings in This Exact CIP</strong>
          </div>
          <div class="micro-note">${escapeHtml(res.fieldMeta.notable_non_offering.join(", "))} (check neighboring disciplines where equivalent tracks are housed).</div>
        </div>
      `);
    }
    el("trapsContainer").innerHTML = trapItems.join("") || `<div class="micro-note">No trap disqualifications in this field.</div>`;
    wireProgramRowClicks(el("trapsContainer"));

    renderPeersList();

    if (OPEN_DRAWER_UID && EVAL_BY_UID[OPEN_DRAWER_UID]) {
      openSchoolDrawer(OPEN_DRAWER_UID, DRAWER_TAB);
    } else if (OPEN_ARCHIVE_PEER_ID) {
      openArchiveSnapshotDrawer(OPEN_ARCHIVE_PEER_ID);
    }
  }

  function renderMethodologyTab() {
    if (!CATALOG) return;
    const tiers = CATALOG.verification_tiers || {};
    el("tiersTableWrap").innerHTML = Object.entries(tiers).map(([_k, t]) => `
      <div class="tier-item">
        <div style="font-weight:700;color:var(--ink);margin-bottom:6px;">${escapeHtml(t.label)}</div>
        <div class="pill pill-blue" style="margin-bottom:8px;">Max Weight: ${Number(t.max_weight).toFixed(2)}</div>
        <div style="font-size:0.8125rem;color:var(--ink-2);">${escapeHtml(t.description)}</div>
      </div>
    `).join("");

    const judgments = CATALOG.documented_judgments || [];
    el("judgmentsListWrap").innerHTML = judgments.map((j) => `
      <div class="judgment-item">
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:6px;">
          <strong>${escapeHtml(j.id)}: ${escapeHtml(j.title)}</strong>
          <span class="pill pill-amber">${escapeHtml(j.confidence)}</span>
        </div>
        <div style="font-size:0.8125rem;color:var(--ink-2);">${escapeHtml(j.detail)}</div>
      </div>
    `).join("");
  }

  function setupRedactorCanvas() {
    const fileInput = el("proofFileInput");
    const canvas = el("redactionCanvas");
    const ctx = canvas.getContext("2d");

    function redraw() {
      if (!redactImg) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(redactImg, 0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#000000";
      redactRects.forEach((r) => {
        ctx.fillRect(r.x, r.y, r.w, r.h);
      });
    }

    fileInput.addEventListener("change", () => {
      const f = fileInput.files && fileInput.files[0];
      LAST_PROOF_AUDIT = null;
      if (!f) {
        el("redactorWrap").classList.add("hidden");
        return;
      }
      if (f.type.startsWith("image/")) {
        const reader = new FileReader();
        reader.onload = () => {
          const im = new Image();
          im.onload = () => {
            redactImg = im;
            redactRects = [];
            const scale = Math.min(1, 540 / Math.max(1, im.naturalWidth));
            canvas.width = Math.round(im.naturalWidth * scale);
            canvas.height = Math.round(im.naturalHeight * scale);
            el("redactorWrap").classList.remove("hidden");
            redraw();
          };
          im.src = reader.result;
        };
        reader.readAsDataURL(f);
      } else {
        redactImg = null;
        el("redactorWrap").classList.add("hidden");
      }
    });

    canvas.addEventListener("mousedown", (e) => {
      if (!redactImg) return;
      const rect = canvas.getBoundingClientRect();
      isDrawingRedact = true;
      dragStart = {
        x: (e.clientX - rect.left) * (canvas.width / rect.width),
        y: (e.clientY - rect.top) * (canvas.height / rect.height)
      };
    });

    canvas.addEventListener("mousemove", (e) => {
      if (!isDrawingRedact || !dragStart) return;
      const rect = canvas.getBoundingClientRect();
      const curX = (e.clientX - rect.left) * (canvas.width / rect.width);
      const curY = (e.clientY - rect.top) * (canvas.height / rect.height);
      redraw();
      ctx.fillStyle = "rgba(0, 0, 0, 0.85)";
      ctx.fillRect(dragStart.x, dragStart.y, curX - dragStart.x, curY - dragStart.y);
    });

    window.addEventListener("mouseup", (e) => {
      if (!isDrawingRedact || !dragStart) return;
      isDrawingRedact = false;
      const rect = canvas.getBoundingClientRect();
      const curX = (e.clientX - rect.left) * (canvas.width / Math.max(1, rect.width));
      const curY = (e.clientY - rect.top) * (canvas.height / Math.max(1, rect.height));
      const w = curX - dragStart.x;
      const h = curY - dragStart.y;
      if (Math.abs(w) > 6 && Math.abs(h) > 6) {
        redactRects.push({ x: dragStart.x, y: dragStart.y, w, h });
      }
      dragStart = null;
      redraw();
    });

    el("btnClearRedactions").addEventListener("click", () => {
      redactRects = [];
      redraw();
    });

    el("btnDownloadRedacted").addEventListener("click", () => {
      if (!redactImg) return;
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = "redacted_admissions_proof.png";
      a.click();
    });
  }

  function parseSchoolList(csvStr, outcome) {
    return String(csvStr || "")
      .split(",")
      .map((s) => s.replace(/\([^)]*\)/g, "").trim())
      .filter((s) => s.length >= 2)
      .map((school) => ({ school, outcome }));
  }

  function renderCommunitySubmissions() {
    const localSubs = loadLocalSubmissions();
    const all = [...localSubs, ...VERIFIED_SUBS];
    const wrap = el("communitySubmissionsList");
    if (!all.length) {
      wrap.innerHTML = `<div class="micro-note">No proof-backed community submissions stored yet.</div>`;
      return;
    }
    wrap.innerHTML = all.map((p) => `
      <div class="peer-row" style="padding-left:0;padding-right:0;">
        <div class="peer-row-head">
          <strong>${escapeHtml(p.major)}</strong>
          <span class="pill ${p.conf >= 0.66 ? "pill-green" : "pill-blue"}">${escapeHtml(p.tier_label)} · ${p.conf_pct}%</span>
        </div>
        <div class="micro-note">${escapeHtml(p.excerpt)}</div>
        <div class="peer-decisions">
          ${(p.decisions || []).map((d) => `<span class="pill ${d.outcome === "accepted" ? "pill-green" : "pill-red"}">${escapeHtml(d.school)}: ${escapeHtml(d.outcome)}</span>`).join("")}
        </div>
      </div>
    `).join("");
  }

  function parseSubNativeGradeToConcorded(cur, rawGradeStr) {
    const s = String(rawGradeStr || "").trim();
    if (!s) return { gpa4: null, ib: null, note: "Not disclosed" };
    const data = { curriculum: cur };
    if (cur === "us_4_0") data.gpaUw = parseFloat(s);
    else if (cur === "us_100") data.percentGrade = parseFloat(s);
    else if (cur === "us_custom_scale") {
      const parts = s.split("/");
      data.customScore = parseFloat(parts[0]);
      data.customMax = parts[1] ? parseFloat(parts[1]) : 5.0;
    } else if (cur === "uk_alevel") data.alevelGrades = s;
    else if (cur === "india_board") data.india12Pct = parseFloat(s.replace("%", ""));
    else if (cur === "canada_pct") {
      if (/r[\s\-]?score/i.test(s) || (parseFloat(s) >= 18 && parseFloat(s) <= 40 && !s.includes("%"))) {
        data.cegepRScore = parseFloat(s.replace(/[^0-9.]/g, ""));
      } else {
        data.percentGrade = parseFloat(s.replace("%", ""));
      }
    } else if (cur === "ib_diploma") {
      const parts = s.split("/");
      data.ibScore = parseFloat(parts[0]);
      data.ibMaxScale = parts[1] && parts[1].trim() === "42" ? 42 : 45;
    } else if (cur === "french_bac") data.bacScore20 = parseFloat(s.split("/")[0]);
    else if (cur === "german_abitur") data.abiturScore = parseFloat(s);
    else if (cur === "china_gaokao") {
      const v = parseFloat(s.split("/")[0].replace(/[^0-9.]/g, ""));
      if (v > 105) data.gaokaoScore = v;
      else data.percentGrade = v;
    } else if (cur === "australia_atar") data.atarScore = parseFloat(s);
    else if (cur === "scale_10") data.score10 = parseFloat(s.split("/")[0]);
    else if (cur === "swiss_6") data.swissScore6 = parseFloat(s.split("/")[0]);
    else {
      const parts = s.split("/");
      data.customScore = parseFloat(parts[0]);
      data.customMax = parts[1] ? parseFloat(parts[1]) : 100;
      data.customInverted = /inv/i.test(s);
    }
    const c = window.CollegeChancesEngine.concordTranscriptToGpa4(data, cur);
    return {
      gpa4: c.gpa4,
      ib: cur === "ib_diploma" && data.ibScore ? Math.round(data.ibScore) : null,
      note: c.gpaBasis
    };
  }

  function setupSubmissionHandlers() {
    el("subCurriculumSelect").addEventListener("change", syncSubCurriculumLabels);
    syncSubCurriculumLabels();

    el("btnGradeAndSaveLocal").addEventListener("click", async () => {
      const major = el("subMajorInput").value.trim() || "Undecided";
      const cohort = el("subCohortSelect").value;
      const subCur = el("subCurriculumSelect").value || "us_4_0";
      const subCit = el("subCitizenshipSelect").value || "us_domestic";
      const rawGradeStr = el("subNativeGradeInput").value.trim();
      const parsedGrade = parseSubNativeGradeToConcorded(subCur, rawGradeStr);
      const gpa = parsedGrade.gpa4;
      const ib = parsedGrade.ib;
      const sat = el("subSatInput").value ? Number(el("subSatInput").value) : null;
      const act = el("subActInput").value ? Number(el("subActInput").value) : null;
      const decisions = [
        ...parseSchoolList(el("subAcceptedInput").value, "accepted"),
        ...parseSchoolList(el("subWaitlistedInput").value, "waitlisted"),
        ...parseSchoolList(el("subRejectedInput").value, "rejected")
      ];
      const actsText = el("subActivitiesInput").value.trim();

      if (!decisions.length) {
        el("proofAuditOutput").innerHTML = `<span style="color:var(--red);font-weight:600;">Enter at least one accepted, waitlisted, or rejected college before running the forensic audit.</span>`;
        return;
      }

      const file = el("proofFileInput").files && el("proofFileInput").files[0];
      let audit;
      if (file) {
        audit = await window.CollegeChancesProofGrader.gradeProofFile(
          file,
          decisions.map((d) => d.school),
          sat
        );
      } else {
        audit = {
          filename: "No proof file uploaded",
          sha256: "unverified_self_report",
          authenticityScore: decisions.some((d) => d.outcome === "rejected") ? 0.36 : 0.24,
          authenticityPct: decisions.some((d) => d.outcome === "rejected") ? 36 : 24,
          tierKey: "tier_3c_dcum_anonymous",
          tierLabel: "Unverified Self-Report (Attach portal screenshot or PDF to unlock Tier 2A weight)",
          signals: ["No proof file attached; capped at unverified self-report tier"]
        };
      }

      LAST_PROOF_AUDIT = audit;

      el("proofAuditOutput").innerHTML = `
        <div style="margin-bottom:8px;">
          <span class="pill ${audit.authenticityScore >= 0.66 ? "pill-green" : (audit.authenticityScore >= 0.42 ? "pill-blue" : "pill-amber")}">
            ${escapeHtml(audit.tierLabel)}
          </span>
        </div>
        <div><strong>Authenticity Score &amp; Weight:</strong> ${audit.authenticityPct}% (weight ${audit.authenticityScore})</div>
        <div class="micro-note"><strong>SHA-256:</strong> <code>${escapeHtml(audit.sha256)}</code></div>
        <ul style="margin:8px 0 0 18px;padding:0;font-size:12px;">
          ${audit.signals.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}
        </ul>
      `;

      const newPeer = {
        id: `local_sub_${Date.now()}`,
        source: "community_verified",
        tier: audit.tierKey,
        tier_label: audit.tierLabel.split("(")[0].trim(),
        conf: audit.authenticityScore,
        conf_pct: audit.authenticityPct,
        conf_band: audit.authenticityScore >= 0.66 ? "High" : "Moderate",
        signals: audit.signals.slice(0, 4),
        url: `https://github.com/${GITHUB_REPO}/issues`,
        major,
        stats: {
          sat,
          act,
          gpa,
          ib,
          cur: subCur,
          cur_note: parsedGrade.note,
          to: !sat && !act,
          rnd: "ED/RD",
          hooks: [],
          intl: subCit === "international",
          aid: false
        },
        traits: actsText.length > 30 ? ["personal_ownership", "multi_year"] : [],
        decisions,
        excerpt: `[${cohort}] ${actsText || "Community submitted outcome profile."}`.slice(0, 340)
      };

      const existing = loadLocalSubmissions();
      existing.unshift(newPeer);
      saveLocalSubmissions(existing.slice(0, 30));
      renderCommunitySubmissions();
      recalculate();
    });

    el("btnSubmitGithubIssue").addEventListener("click", () => {
      const major = el("subMajorInput").value.trim() || "Undecided";
      const cohort = el("subCohortSelect").value;
      const subCur = el("subCurriculumSelect").value || "us_4_0";
      const subCitSel = el("subCitizenshipSelect");
      const citLabel = subCitSel.options[subCitSel.selectedIndex].text;
      const rawGradeStr = el("subNativeGradeInput").value.trim();
      const parsedGrade = parseSubNativeGradeToConcorded(subCur, rawGradeStr);
      const sat = el("subSatInput").value || "";
      const act = el("subActInput").value || "";
      const acc = el("subAcceptedInput").value || "";
      const wl = el("subWaitlistedInput").value || "";
      const rej = el("subRejectedInput").value || "";
      const acts = el("subActivitiesInput").value || "";
      const sha = LAST_PROOF_AUDIT ? LAST_PROOF_AUDIT.sha256 : "pending_server_ocr_check";

      const params = new URLSearchParams({
        template: "submit_profile.yml",
        title: `[Profile Submission] ${cohort} - ${major}`,
        cohort,
        major,
        citizenship: citLabel,
        academics: `Curriculum: ${subCur} (${rawGradeStr || "N/A"}, 4.0-index ${parsedGrade.gpa4 || "N/A"}) | SAT: ${sat || "N/A"} | ACT: ${act || "N/A"}`,
        accepted: acc,
        waitlisted: wl,
        rejected: rej,
        activities: `${acts}\n\nClient Forensic SHA-256: ${sha}`
      });
      window.open(`https://github.com/${GITHUB_REPO}/issues/new?${params.toString()}`, "_blank", "noopener");
    });
  }

  async function fetchJsonWithRetry(url, timeoutMs = 8000, retries = 2) {
    let lastErr = null;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs + attempt * 3000);
      try {
        const sep = url.includes("?") ? "&" : "?";
        const reqUrl = attempt === 0 ? url : `${url}${sep}retry=${attempt}_${Date.now()}`;
        const resp = await fetch(reqUrl, {
          signal: controller.signal,
          cache: attempt === 0 ? "default" : "reload"
        });
        clearTimeout(timer);
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status} for ${url}`);
        }
        return await resp.json();
      } catch (err) {
        clearTimeout(timer);
        lastErr = err;
      }
    }
    throw lastErr || new Error(`Failed to fetch ${url}`);
  }

  async function mapWithConcurrency(items, concurrency, worker) {
    const results = new Array(items.length);
    let cursor = 0;
    async function next() {
      while (cursor < items.length) {
        const idx = cursor;
        cursor += 1;
        results[idx] = await worker(items[idx], idx);
      }
    }
    const runners = [];
    const width = Math.max(1, Math.min(concurrency, items.length));
    for (let i = 0; i < width; i += 1) {
      runners.push(next());
    }
    await Promise.all(runners);
    return results;
  }

  function applyLoadedMeta(metaObj) {
    if (!metaObj) return;
    META = metaObj;
    if (el("metaFieldCount") && metaObj.field_count) {
      el("metaFieldCount").textContent = Number(metaObj.field_count).toLocaleString();
    }
    if (el("metaSchoolCount") && metaObj.school_count) {
      el("metaSchoolCount").textContent = Number(metaObj.school_count).toLocaleString();
    }
    if (el("metaPeerCount") && metaObj.total_graded_crowdsourced_records) {
      el("metaPeerCount").textContent = Number(metaObj.total_graded_crowdsourced_records).toLocaleString();
    }
    if (metaObj.generated_at_utc) {
      const snapTxt = `Nightly refresh active · Snapshot ${String(metaObj.generated_at_utc).replace("T", " ").replace("Z", " UTC")}`;
      if (el("metaUpdatedText")) el("metaUpdatedText").textContent = snapTxt;
      if (el("datasetMetaBox")) el("datasetMetaBox").title = snapTxt;
    }
  }

  async function loadDatasetBundles() {
    if (DATA_LOADING) return;
    DATA_LOADING = true;
    DATA_LOAD_FAILED = false;

    const banner = el("dataLoadBanner");
    const statusTxt = el("dataLoadStatusText");
    const retryBtn = el("btnRetryDataLoad");
    if (banner) {
      banner.classList.remove("hidden", "is-error");
    }
    if (retryBtn) retryBtn.classList.add("hidden");
    if (statusTxt) statusTxt.textContent = "Loading field catalog and graded peer outcomes...";

    try {
      const subPromise = fetchJsonWithRetry(`data/verified_submissions.json?v=${ASSET_CACHE_TAG}`, 6000, 1).catch(() => null);
      let loadedViaShards = false;

      try {
        const manifest = await fetchJsonWithRetry(`data/shards/manifest.json?v=${ASSET_CACHE_TAG}`, 7000, 2);
        if (manifest && Array.isArray(manifest.school_shards) && Array.isArray(manifest.field_shards)) {
          applyLoadedMeta(manifest.meta);
          const vTag = encodeURIComponent(manifest.version || ASSET_CACHE_TAG);
          const shardJobs = [
            { kind: "cat_head", file: manifest.catalog_head },
            { kind: "crowd_head", file: manifest.crowd_head },
            ...manifest.school_shards.map((f, idx) => ({ kind: "school", idx, file: f })),
            ...manifest.field_shards.map((f, idx) => ({ kind: "field", idx, file: f })),
            ...manifest.peer_shards.map((f, idx) => ({ kind: "peer", idx, file: f }))
          ];
          let completed = 0;
          const total = shardJobs.length;
          const updateProgress = () => {
            if (statusTxt) {
              statusTxt.textContent = `Loading field catalog and peer outcomes (${completed} of ${total} chunks)...`;
            }
          };
          updateProgress();

          const payloads = await mapWithConcurrency(shardJobs, 6, async (job) => {
            const data = await fetchJsonWithRetry(`data/shards/${job.file}?v=${vTag}`, 8000, 2);
            completed += 1;
            updateProgress();
            return { job, data };
          });

          let catHead = {};
          let crowdHead = {};
          const schoolParts = new Array(manifest.school_shards.length);
          const fieldParts = new Array(manifest.field_shards.length);
          const peerParts = new Array(manifest.peer_shards.length);

          payloads.forEach(({ job, data }) => {
            if (job.kind === "cat_head") catHead = data;
            else if (job.kind === "crowd_head") crowdHead = data;
            else if (job.kind === "school") schoolParts[job.idx] = data;
            else if (job.kind === "field") fieldParts[job.idx] = data;
            else if (job.kind === "peer") peerParts[job.idx] = data;
          });

          const schools = {};
          schoolParts.forEach((part) => Object.assign(schools, part || {}));
          const fields = [];
          fieldParts.forEach((part) => {
            if (Array.isArray(part)) fields.push(...part);
          });
          const peers = [];
          peerParts.forEach((part) => {
            if (Array.isArray(part)) peers.push(...part);
          });

          CATALOG = { ...catHead, schools, fields };
          CROWDSOURCED = { ...crowdHead, peers };
          loadedViaShards = true;
        }
      } catch (_shardErr) {
        loadedViaShards = false;
      }

      if (!loadedViaShards) {
        if (statusTxt) statusTxt.textContent = "Loading full field catalog and peer dataset...";
        const [catData, csData, metaData] = await Promise.all([
          fetchJsonWithRetry(`data/catalog.json?v=${ASSET_CACHE_TAG}`, 15000, 1),
          fetchJsonWithRetry(`data/crowdsourced.json?v=${ASSET_CACHE_TAG}`, 15000, 1),
          fetchJsonWithRetry(`data/meta.json?v=${ASSET_CACHE_TAG}`, 8000, 1)
        ]);
        CATALOG = catData;
        CROWDSOURCED = csData;
        applyLoadedMeta(metaData);
      }

      const subData = await subPromise;
      if (Array.isArray(subData)) {
        VERIFIED_SUBS = subData;
      }

      const savedFieldVal = el("fieldSelect") ? el("fieldSelect").value : "GRP_CS";
      const savedFilter = el("fieldSearchInput") ? el("fieldSearchInput").value : "";
      populateFieldSelector(savedFilter);
      if (el("fieldSelect") && Array.from(el("fieldSelect").options).some((o) => o.value === savedFieldVal)) {
        el("fieldSelect").value = savedFieldVal;
        updateSelectedFieldNote();
      }
      populateMultiFieldSelector(el("multiFieldSearchInput") ? el("multiFieldSearchInput").value : "");
      renderMultiFieldChips();
      renderMethodologyTab();
      renderCommunitySubmissions();
      recalculate();

      // Complete any drawer deep-links (?wit=<unitid> or ?audit=<unitid>) once data is ready
      try {
        const qs = new URLSearchParams(window.location.search || "");
        if (qs.get("wit") && EVAL_BY_UID[qs.get("wit")]) {
          setWorkbenchMode("results");
          openSchoolDrawer(qs.get("wit"), "what_it_takes");
        } else if (qs.get("audit") && EVAL_BY_UID[qs.get("audit")]) {
          setWorkbenchMode("results");
          openSchoolDrawer(qs.get("audit"), "audit");
        }
      } catch (_e) {
        // ignore malformed query string
      }

      if (banner) banner.classList.add("hidden");
    } catch (_err) {
      DATA_LOAD_FAILED = true;
      if (banner) {
        banner.classList.remove("hidden");
        banner.classList.add("is-error");
      }
      if (statusTxt) {
        statusTxt.textContent = "Dataset download was interrupted. Check your connection and click Retry Load.";
      }
      if (retryBtn) retryBtn.classList.remove("hidden");
      recalculatePreloadPreview();
    } finally {
      DATA_LOADING = false;
    }
  }

  function init() {
    if (el("btnRetryDataLoad")) {
      el("btnRetryDataLoad").addEventListener("click", () => {
        loadDatasetBundles();
      });
    }

    // Primary topbar tabs (bound synchronously before network fetches so UI is immediately responsive)
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.add("hidden"));
        btn.classList.add("active");
        el(`tab-${btn.dataset.tab}`).classList.remove("hidden");
        el("topbarEvaluatorActions").classList.toggle("hidden", btn.dataset.tab !== "evaluator");
        if (btn.dataset.tab !== "evaluator") {
          el("pasteBoxWrap").classList.add("hidden");
        }
      });
    });

    syncWeightControlsUI();
    setupRedactorCanvas();
    setupSubmissionHandlers();
    renderCommunitySubmissions();

    // Field mode switcher (Single / Undecided / Narrowed to N Fields)
    ["btnFieldModeSingle", "btnFieldModeUndecided", "btnFieldModeMulti"].forEach((id) => {
      const btn = el(id);
      if (!btn) return;
      btn.addEventListener("click", () => setFieldMode(btn.dataset.fieldMode));
    });
    if (el("btnJumpToMultiField")) {
      el("btnJumpToMultiField").addEventListener("click", () => setFieldMode("multi"));
    }

    // Multi-field search, quick chips & add/clear controls
    if (el("multiFieldSearchInput")) {
      el("multiFieldSearchInput").addEventListener("input", (e) => {
        populateMultiFieldSelector(e.target.value);
      });
    }
    if (el("btnAddMultiField")) {
      el("btnAddMultiField").addEventListener("click", () => {
        const code = el("multiFieldSelect") ? el("multiFieldSelect").value : "";
        if (code && code !== "UNDECIDED" && !CANDIDATE_FIELDS.includes(code) && CANDIDATE_FIELDS.length < 12) {
          CANDIDATE_FIELDS.push(code);
          renderMultiFieldChips();
          recalculate();
        }
      });
    }
    if (el("btnClearMultiFields")) {
      el("btnClearMultiFields").addEventListener("click", () => {
        CANDIDATE_FIELDS = [];
        renderMultiFieldChips();
        recalculate();
      });
    }
    document.querySelectorAll("[data-multi-toggle]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const code = chip.dataset.multiToggle;
        if (CANDIDATE_FIELDS.includes(code)) {
          CANDIDATE_FIELDS = CANDIDATE_FIELDS.filter((c) => c !== code);
        } else if (CANDIDATE_FIELDS.length < 12) {
          CANDIDATE_FIELDS.push(code);
        }
        renderMultiFieldChips();
        recalculate();
      });
    });

    // User-editable Top-20 Ranking Weight sliders & presets (synced between Wizard Step 7 and Chart header)
    const weightKeys = [
      ["Research", "research"],
      ["Selectivity", "selectivity"],
      ["Resources", "resources"],
      ["Earnings", "earnings"]
    ];
    weightKeys.forEach(([capKey, propKey]) => {
      [el(`wizWeight${capKey}`), el(`chartWeight${capKey}`)].forEach((slider) => {
        if (!slider) return;
        slider.addEventListener("input", (e) => {
          RANKING_WEIGHTS[propKey] = Number(e.target.value);
          recalculate();
        });
      });
    });
    document.querySelectorAll("[data-weight-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pr = (window.CollegeChancesEngine.RANKING_WEIGHT_PRESETS || {})[btn.dataset.weightPreset];
        if (pr) {
          RANKING_WEIGHTS = {
            research: pr.research,
            selectivity: pr.selectivity,
            resources: pr.resources,
            earnings: pr.earnings
          };
          recalculate();
        }
      });
    });
    if (el("btnResetWeights")) {
      el("btnResetWeights").addEventListener("click", () => {
        RANKING_WEIGHTS = { ...window.CollegeChancesEngine.DEFAULT_RANKING_WEIGHTS };
        recalculate();
      });
    }

    // Field search & selector
    el("fieldSearchInput").addEventListener("input", (e) => {
      populateFieldSelector(e.target.value);
      recalculate();
    });
    el("fieldSelect").addEventListener("change", () => {
      if (el("fieldSelect").value === "UNDECIDED") {
        setFieldMode("undecided", true);
      } else if (FIELD_MODE === "undecided") {
        setFieldMode("single", true);
      }
      updateSelectedFieldNote();
      recalculate();
    });

    // Curriculum & inverted scale switches
    el("curriculumSelect").addEventListener("change", () => {
      syncCurriculumFieldVisibility(true);
      recalculate();
    });
    el("customInvertedCheck").addEventListener("change", () => {
      syncCurriculumFieldVisibility(false);
      recalculate();
    });

    // All profile controls
    [
      "citizenshipSelect", "homeStateInput", "genderSelect", "schoolTypeSelect",
      "roundSelect", "needsAidCheck", "gpaUwInput", "gpaWInput",
      "percentGradeInput", "cegepRScoreInput", "gaokaoScoreInput",
      "alevelGradesInput", "gcseTopCountInput", "india10Input", "india11Input",
      "india12Input", "ibScoreInput", "ibMaxScaleSelect", "bacScore20Input",
      "abiturScoreInput", "atarScoreInput", "score10Input", "swissScore6Input",
      "customScoreInput", "customMaxInput", "customPassInput", "customTopDecileInput",
      "apIbCountInput", "classRankSelect",
      "mathLevelSelect", "hasPhysicsCheck", "hasChemistryCheck", "hasBiologyCheck",
      "hasCsCourseCheck", "hasHumanitiesCoreCheck", "foreignLangSelect", "artSupplementSelect",
      "satInput", "actInput", "testOptionalCheck", "hookFirstGen", "hookLegacy",
      "legacySchoolInput", "hookAthlete", "hookQuestbridge", "hookFaculty",
      "distinctionTitleInput", "distinctionDescInput", "awardTierSelect",
      "distinctionTitle2Input", "distinctionDesc2Input", "awardTier2Select",
      "distinctionTitle3Input", "distinctionDesc3Input", "awardTier3Select",
      "holisticParagraphInput",
      "unitResearchCheck", "unitResearchLevel",
      "unitLeadershipCheck", "unitLeadershipLevel",
      "unitProjectCheck", "unitProjectLevel",
      "unitWorkCheck", "unitWorkLevel",
      "unitTeamCheck", "unitTeamLevel",
      "unitCoherenceCheck", "unitCoherenceLevel"
    ].forEach((id) => {
      const node = el(id);
      if (!node) return;
      const handler = () => {
        if (id === "hookLegacy") {
          el("legacySchoolWrap").classList.toggle("hidden", !el("hookLegacy").checked);
        }
        if (id === "roundSelect") {
          syncRoundSsenVisibility();
        }
        if (id.startsWith("unit") && id.endsWith("Check")) {
          syncHolisticUnitSelectStates();
        }
        recalculate();
      };
      node.addEventListener("input", handler);
      node.addEventListener("change", handler);
    });

    // Up to 3 Distinctions progressive add/remove controls
    el("btnAddDistinction").addEventListener("click", () => {
      if (VISIBLE_DISTINCTIONS < 3) {
        VISIBLE_DISTINCTIONS += 1;
        syncDistinctionSlotsVisibility();
        recalculate();
      }
    });
    el("btnRemoveDist2").addEventListener("click", () => {
      if (VISIBLE_DISTINCTIONS === 3) {
        el("distinctionTitle2Input").value = el("distinctionTitle3Input").value;
        el("distinctionDesc2Input").value = el("distinctionDesc3Input").value;
        el("awardTier2Select").value = el("awardTier3Select").value;
        el("distinctionTitle3Input").value = "";
        el("distinctionDesc3Input").value = "";
        el("awardTier3Select").value = "auto";
        VISIBLE_DISTINCTIONS = 2;
      } else {
        el("distinctionTitle2Input").value = "";
        el("distinctionDesc2Input").value = "";
        el("awardTier2Select").value = "auto";
        VISIBLE_DISTINCTIONS = 1;
      }
      syncDistinctionSlotsVisibility();
      recalculate();
    });
    el("btnRemoveDist3").addEventListener("click", () => {
      el("distinctionTitle3Input").value = "";
      el("distinctionDesc3Input").value = "";
      el("awardTier3Select").value = "auto";
      VISIBLE_DISTINCTIONS = 2;
      syncDistinctionSlotsVisibility();
      recalculate();
    });

    // Step 6 Holistic Portfolio 2-way mode switcher & auto-sense sync
    ["btnHolisticModeStructured", "btnHolisticModeParagraph"].forEach((id) => {
      const btn = el(id);
      if (btn) {
        btn.addEventListener("click", () => setHolisticMode(btn.dataset.holisticMode));
      }
    });
    el("btnCopySensedToUnits").addEventListener("click", () => {
      const paraTxt = el("holisticParagraphInput").value;
      const majorHint = LAST_EVAL && LAST_EVAL.fieldMeta ? LAST_EVAL.fieldMeta.title : "";
      const sensed = window.CollegeChancesEngine.autoSenseHolisticParagraph(paraTxt, majorHint);
      writeHolisticUnitsToDom(sensed.units);
      setHolisticMode("structured");
    });

    // Paste importer toggle
    el("btnTogglePaste").addEventListener("click", () => {
      const wrap = el("pasteBoxWrap");
      const open = wrap.classList.toggle("hidden") === false;
      el("btnTogglePaste").setAttribute("aria-expanded", open ? "true" : "false");
      if (open) el("rawRedditInput").focus();
    });
    el("btnClosePaste").addEventListener("click", () => {
      el("pasteBoxWrap").classList.add("hidden");
      el("btnTogglePaste").setAttribute("aria-expanded", "false");
    });

    el("btnRunParse").addEventListener("click", () => {
      const raw = el("rawRedditInput").value;
      const parsed = window.CollegeChancesParser.parseRedditProfile(raw, CATALOG ? CATALOG.fields : []);
      const sensed = window.CollegeChancesEngine.autoSenseHolisticParagraph(parsed.holisticParagraph || "", parsed.majorFreeText || parsed.fieldCode);
      applyPresetObject({
        ...parsed,
        holisticMode: parsed.holisticParagraph ? "paragraph" : "structured",
        holisticUnits: sensed.units
      });
      el("parseStatusMsg").textContent = `Imported ${parsed.majorFreeText || parsed.fieldCode}, ${parsed.activities.length} activities, and transcript metrics.`;
      el("pasteBoxWrap").classList.add("hidden");
      el("btnTogglePaste").setAttribute("aria-expanded", "false");
      setWorkbenchMode("results");
    });

    // Wizard-page inline Sample Chips (fills Steps 1-7 in place so visitors can inspect the wizard or jump to results)
    document.querySelectorAll("[data-wiz-preset]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const key = chip.dataset.wizPreset;
        if (!PRESETS[key]) return;
        ACTIVE_WIZ_SAMPLE = key;
        applyPresetObject(PRESETS[key]);
        document.querySelectorAll("[data-wiz-preset]").forEach((c) => {
          c.classList.toggle("is-selected", c.dataset.wizPreset === key);
        });
        if (el("wizardSampleStatus")) {
          el("wizardSampleStatus").classList.remove("hidden");
          el("wizardSampleStatusText").textContent = `Loaded ${SAMPLE_LABELS[key] || key} across Steps 1-7. Step through to inspect or open results.`;
        }
      });
    });
    if (el("btnWizardResetSeed")) {
      el("btnWizardResetSeed").addEventListener("click", () => {
        ACTIVE_WIZ_SAMPLE = null;
        applyPresetObject(INITIAL_SEED_PROFILE);
        document.querySelectorAll("[data-wiz-preset]").forEach((c) => c.classList.remove("is-selected"));
        if (el("wizardSampleStatus")) el("wizardSampleStatus").classList.add("hidden");
      });
    }
    if (el("btnWizardSampleViewResults")) {
      el("btnWizardSampleViewResults").addEventListener("click", () => setWorkbenchMode("results"));
    }

    // Origin-aware Sample Profiles popover
    const sampleBtn = el("btnSampleMenu");
    const sampleMenu = el("sampleMenuPopover");
    sampleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = sampleMenu.classList.toggle("hidden") === false;
      sampleBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });

    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.preset;
        sampleMenu.classList.add("hidden");
        sampleBtn.setAttribute("aria-expanded", "false");
        if (PRESETS[key]) {
          applyPresetObject(PRESETS[key]);
          setWorkbenchMode("results");
        }
      });
    });

    document.addEventListener("click", (e) => {
      if (!sampleMenu.classList.contains("hidden") && !sampleMenu.contains(e.target) && e.target !== sampleBtn) {
        sampleMenu.classList.add("hidden");
        sampleBtn.setAttribute("aria-expanded", "false");
      }
    });

    // Guided Wizard & Minimal 7-Row Summary Rail interactions
    document.querySelectorAll(".wizard-step-pill").forEach((pill) => {
      pill.addEventListener("click", () => setWizardStep(Number(pill.dataset.wizStep)));
    });
    el("btnWizardBack").addEventListener("click", () => {
      if (WIZARD_STEP > 1) setWizardStep(WIZARD_STEP - 1);
    });
    el("btnWizardNext").addEventListener("click", () => {
      if (WIZARD_STEP < WIZARD_TOTAL_STEPS) {
        setWizardStep(WIZARD_STEP + 1);
      } else {
        setWorkbenchMode("results");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
    el("btnSkipWizard").addEventListener("click", () => setWorkbenchMode("results"));
    el("btnOpenWizard").addEventListener("click", () => {
      WIZARD_STEP = 1;
      setWorkbenchMode("wizard");
    });

    document.querySelectorAll(".step-summary-row").forEach((rowBtn) => {
      rowBtn.addEventListener("click", () => {
        toggleInlineStepEdit(Number(rowBtn.dataset.editStep));
      });
    });
    document.querySelectorAll(".btn-close-step").forEach((doneBtn) => {
      doneBtn.addEventListener("click", () => toggleInlineStepEdit(null));
    });
    document.querySelectorAll("[data-field-pick]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const picked = chip.dataset.fieldPick;
        el("fieldSearchInput").value = "";
        populateFieldSelector("");
        el("fieldSelect").value = picked;
        setFieldMode(picked === "UNDECIDED" ? "undecided" : "single", true);
        updateSelectedFieldNote();
        recalculate();
      });
    });

    // Top-20 Ranking Formula transparency disclosure
    el("btnToggleTop20Def").addEventListener("click", () => {
      const box = el("top20DefinitionBox");
      const open = box.classList.toggle("hidden") === false;
      el("btnToggleTop20Def").setAttribute("aria-expanded", open ? "true" : "false");
    });

    // Mobile profile rail toggle
    el("btnToggleMobileRail").addEventListener("click", () => {
      const rail = el("profileFormCard");
      const open = rail.classList.toggle("mobile-open");
      el("btnToggleMobileRail").setAttribute("aria-expanded", open ? "true" : "false");
      el("btnToggleMobileRail").textContent = open ? "Hide Profile" : "Edit Profile";
    });

    // Chart scope toggle
    [el("btnChartScopeAll"), el("btnChartScopeTop20")].forEach((btn) => {
      btn.addEventListener("click", () => {
        CHART_SCOPE = btn.dataset.chartScope;
        el("btnChartScopeAll").classList.toggle("active", CHART_SCOPE === "all");
        el("btnChartScopeTop20").classList.toggle("active", CHART_SCOPE === "top20");
        if (LAST_EVAL) renderLandscapeChart(LAST_EVAL);
      });
    });

    // Explorer view tabs & table search
    document.querySelectorAll(".view-tab").forEach((tab) => {
      tab.addEventListener("click", () => switchExplorerView(tab.dataset.view));
    });
    el("schoolTableSearch").addEventListener("input", () => recalculate());

    el("sortTop20ByChance").addEventListener("click", () => {
      TOP20_SORT = "chance";
      el("sortTop20ByChance").classList.add("active");
      el("sortTop20ByRank").classList.remove("active");
      recalculate();
    });
    el("sortTop20ByRank").addEventListener("click", () => {
      TOP20_SORT = "rank";
      el("sortTop20ByRank").classList.add("active");
      el("sortTop20ByChance").classList.remove("active");
      recalculate();
    });

    el("peerSourceFilter").addEventListener("change", renderPeersList);

    // Drawer close interactions
    el("btnCloseDrawer").addEventListener("click", closeSchoolDrawer);
    el("drawerBackdrop").addEventListener("click", closeSchoolDrawer);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (OPEN_DRAWER_UID || OPEN_ARCHIVE_PEER_ID) closeSchoolDrawer();
        if (!sampleMenu.classList.contains("hidden")) {
          sampleMenu.classList.add("hidden");
          sampleBtn.setAttribute("aria-expanded", "false");
        }
      }
    });

    // Default initial load: curriculum-neutral U.S. 4.0 GPA baseline with ZERO holistic signals seeded, opening cleanly in Guided Wizard Step 1
    applyPresetObject(INITIAL_SEED_PROFILE);
    WIZARD_STEP = 1;
    setWorkbenchMode("wizard");

    // Optional URL query deep-links for shareable views (?preset=<key>&mode=results&wit=<unitid>&audit=<unitid>&step=<1..7>&holistic=paragraph)
    try {
      const qs = new URLSearchParams(window.location.search || "");
      if (qs.get("preset") && PRESETS[qs.get("preset")]) {
        const pk = qs.get("preset");
        ACTIVE_WIZ_SAMPLE = pk;
        applyPresetObject(PRESETS[pk]);
        document.querySelectorAll("[data-wiz-preset]").forEach((c) => {
          c.classList.toggle("is-selected", c.dataset.wizPreset === pk);
        });
        if (el("wizardSampleStatus")) {
          el("wizardSampleStatus").classList.remove("hidden");
          el("wizardSampleStatusText").textContent = `Loaded ${SAMPLE_LABELS[pk] || pk} across Steps 1-7. Step through to inspect or open results.`;
        }
      }
      if (qs.get("holistic") === "paragraph" || qs.get("holistic") === "structured") {
        setHolisticMode(qs.get("holistic"));
      }
      if (qs.get("step")) setWizardStep(Number(qs.get("step")));
      if (qs.get("mode") === "results") setWorkbenchMode("results");
      if (qs.get("view") && ["top20", "backups", "targets_traps", "peers"].includes(qs.get("view"))) {
        setWorkbenchMode("results");
        switchExplorerView(qs.get("view"));
      }
    } catch (_e) {
      // ignore malformed query string
    }

    // Stream edge-safe dataset shards asynchronously without blocking UI interactions
    loadDatasetBundles();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
