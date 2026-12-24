/* Static Presets, Curriculum UI Metadata & Drawer/Submission Controllers for College Chances. */

(function (global) {
  "use strict";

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


  function createControllers(ctx) {
    const {
      GITHUB_REPO,
      EXT_LINK_SVG,
      el,
      escapeHtml,
      categoryPillClass,
      shortCategoryLabel,
      peerMatchBadgeClass,
      formatCredibilityBadgeText,
      formatCredibilityTooltip,
      renderPeerActionLinks,
      wireArchiveButtons,
      readFormProfile,
      applyPartialProfilePatch,
      loadLocalSubmissions,
      saveLocalSubmissions,
      syncSubCurriculumLabels,
      recalculate,
      getState,
      setState
    } = ctx;

    let redactImg = null;
    let redactRects = [];
    let isDrawingRedact = false;
    let dragStart = null;
    let LAST_PROOF_AUDIT = null;

    function openArchiveSnapshotDrawer(peerId) {
      const { CROWDSOURCED } = getState();
      if (!CROWDSOURCED || !Array.isArray(CROWDSOURCED.peers)) return;
      const peer = CROWDSOURCED.peers.find((p) => p.id === peerId);
      if (!peer) return;
      setState({ OPEN_DRAWER_UID: null, OPEN_ARCHIVE_PEER_ID: peerId });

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
      const { CATALOG, CROWDSOURCED } = getState();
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

    function openSchoolDrawer(uid, requestedTab) {
      const state = getState();
      const ev = state.EVAL_BY_UID[uid];
      if (!ev) return;
      const nextTab = (requestedTab === "what_it_takes" || requestedTab === "audit") ? requestedTab : state.DRAWER_TAB;
      setState({ OPEN_ARCHIVE_PEER_ID: null, OPEN_DRAWER_UID: uid, DRAWER_TAB: nextTab });

      const s = ev.school;
      const pct = (ev.prob * 100).toFixed(1);
      const lo = Math.round(ev.low80 * 100);
      const hi = Math.round(ev.high80 * 100);
      const wp = state.LAST_EVAL && state.LAST_EVAL.profile.rankingWeights ? state.LAST_EVAL.profile.rankingWeights.pct : { research: 48, selectivity: 30, resources: 10, earnings: 12 };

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
            <button type="button" class="seg-btn ${nextTab === "what_it_takes" ? "active" : ""}" data-drawer-mode="what_it_takes">What It Takes to Get In</button>
            <button type="button" class="seg-btn ${nextTab === "audit" ? "active" : ""}" data-drawer-mode="audit">Factor Math &amp; Peer Outcomes</button>
          </div>
        </div>
      `;

      let tabBodyHtml = "";
      if (nextTab === "what_it_takes") {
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

      if (nextTab === "what_it_takes") {
        const sim = window.CollegeChancesEngine.simulateWhatItTakes(uid, readFormProfile(), state.CATALOG, state.CROWDSOURCED);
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
      const all = [...localSubs, ...(getState().VERIFIED_SUBS || [])];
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

    function matchPeersFromFilteredPool(profile, fieldMeta, pool, limit) {
      const strict = window.CollegeChancesEngine.findSimilarPeers(profile, fieldMeta, null, pool, limit, false);
      if (strict.length >= Math.min(3, pool.length)) return strict;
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

    function renderPeersList() {
      const { LAST_EVAL, CROWDSOURCED } = getState();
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

    function renderMethodologyTab() {
      const { CATALOG } = getState();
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

    let tooltipWarm = false;
    let tooltipWarmResetTimer = null;

    function renderLandscapeChart(res) {
      const svg = el("landscapeSvg");
      const tooltip = el("chartTooltip");
      if (!svg) return;
      const { CHART_SCOPE } = getState();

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

      [0, 0.25, 0.52, 0.75, 1.0].forEach((yv) => {
        const y = yOf(yv).toFixed(1);
        const isGate = Math.abs(yv - 0.52) < 0.001;
        out += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${isGate ? "#157347" : "#e6e3da"}" stroke-width="${isGate ? "1.25" : "1"}" ${isGate ? 'stroke-dasharray="4 4"' : ""} />`;
        out += `<text x="${padL - 8}" y="${Number(y) + 4}" text-anchor="end" font-size="10.5" fill="${isGate ? "#157347" : "#616b78"}" font-weight="${isGate ? "700" : "500"}">${Math.round(yv * 100)}%</text>`;
        if (isGate) {
          out += `<text x="${W - padR - 4}" y="${Number(y) - 6}" text-anchor="end" font-size="10" font-weight="600" fill="#157347">52% Realistic Backup Threshold</text>`;
        }
      });

      const step = spanS <= 20 ? 5 : 10;
      for (let s = minS; s <= maxS; s += step) {
        const x = xOf(s).toFixed(1);
        out += `<line x1="${x}" y1="${H - padB}" x2="${x}" y2="${H - padB + 4}" stroke="#c6c0b3" />`;
        out += `<text x="${x}" y="${H - padB + 16}" text-anchor="middle" font-size="10.5" fill="#616b78">${s}</text>`;
      }
      const wp = res.profile.rankingWeights ? res.profile.rankingWeights.pct : { research: 48, selectivity: 30, resources: 10, earnings: 12 };
      out += `<text x="${padL + plotW / 2}" y="${H - 4}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#616b78">Field Composite Score (${wp.research}% Research · ${wp.selectivity}% Caliber · ${wp.resources}% Resources · ${wp.earnings}% Pay)</text>`;

      const labelUids = new Set();
      if (res.top20ByRank[0]) labelUids.add(res.top20ByRank[0].unitid);
      const bestElig = res.top20ByChance.find((e) => e.eligible);
      if (bestElig) labelUids.add(bestElig.unitid);
      if (res.qualifiedBackups[0]) labelUids.add(res.qualifiedBackups[0].unitid);
      if (res.qualifiedBackups[1]) labelUids.add(res.qualifiedBackups[1].unitid);

      const SHORT_NAMES = {
        "243744": "Stanford", "166683": "MIT", "110404": "Caltech",
        "166027": "Harvard", "186131": "Princeton", "130794": "Yale",
        "144050": "UChicago", "215062": "UPenn", "190150": "Columbia",
        "190415": "Cornell", "211440": "Carnegie Mellon", "110635": "UC Berkeley",
        "110662": "UCLA", "123961": "USC", "139755": "Georgia Tech",
        "145637": "UIUC", "236948": "UW Seattle", "170976": "UMich",
        "228778": "UT Austin", "201645": "Case Western", "186380": "Rutgers",
        "243780": "Purdue", "240444": "UW-Madison", "163286": "UMD"
      };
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
        out += `<circle class="chart-hit-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="11" fill="transparent" />`;
        out += `<circle class="chart-dot" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" data-base-r="${r}" fill="${fill}" stroke="#ffffff" stroke-width="1.5" />`;

        if (labelUids.has(ev.unitid)) {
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
          const { EVAL_BY_UID } = getState();
          const ev = EVAL_BY_UID[uid];
          if (!ev || !tooltip || !stage) return;
          clearTimeout(tooltipWarmResetTimer);
          tooltip.dataset.instant = tooltipWarm ? "true" : "false";
          tooltipWarm = true;

          const circle = node.querySelector("circle.chart-dot") || node.querySelector("circle");
          if (circle) circle.setAttribute("r", "8");
          const stageRect = stage.getBoundingClientRect();
          const cRect = (circle || node).getBoundingClientRect();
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
          const { EVAL_BY_UID } = getState();
          const ev = EVAL_BY_UID[uid];
          const circle = node.querySelector("circle.chart-dot") || node.querySelector("circle");
          if (circle) {
            circle.setAttribute("r", circle.dataset.baseR || (ev && ev.isBackup ? "6" : (ev && ev.prob >= 0.30 ? "5.5" : "5")));
          }
          if (tooltip) tooltip.classList.add("hidden");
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

    return {
      openArchiveSnapshotDrawer,
      renderWhatItTakesHtml,
      openSchoolDrawer,
      setupRedactorCanvas,
      renderCommunitySubmissions,
      setupSubmissionHandlers,
      renderPeersList,
      renderMethodologyTab,
      renderLandscapeChart,
      renderProgramTable,
      wireProgramRowClicks
    };
  }

  global.CollegeChancesAppData = {
    CURRICULUM_UI_META,
    UNIT_DOM_MAP,
    SAMPLE_LABELS,
    PRESETS,
    INITIAL_SEED_PROFILE,
    createControllers
  };
})(typeof window !== "undefined" ? window : globalThis);
