/* Main Application Controller for Field-Specific College Chances & Backups. */

(function () {
  "use strict";

  const GITHUB_REPO = "soham/college-chances";
  const LOCAL_SUBS_KEY = "college_chances_local_submissions_v1";

  let CATALOG = null;
  let CROWDSOURCED = null;
  let META = null;
  let VERIFIED_SUBS = [];
  let ACTIVITIES = [];
  let TOP20_SORT = "chance"; // "chance" | "rank"
  let LAST_EVAL = null;
  let LAST_PROOF_AUDIT = null;

  // Redaction canvas state
  let redactImg = null;
  let redactRects = [];
  let isDrawingRedact = false;
  let dragStart = null;

  const CURRICULUM_UI_META = {
    us_4_0: {
      group: "curFields_us_4_0",
      rigorLabel: "# of AP, Dual-Enrollment, or Post-AP Courses",
      defaultRigor: 8,
      showRank: true,
      subLabel: "Unweighted GPA (4.00 Scale)",
      subPlaceholder: "e.g., 3.95",
      hint: "Standard 4.00 unweighted scale used by most U.S. public, magnet, and independent high schools."
    },
    us_100: {
      group: "curFields_pct",
      pctLabel: "Unweighted Numeric Average (0-100)",
      rigorLabel: "# of AP, Honors, or Dual-Enrollment Courses",
      defaultRigor: 8,
      showRank: true,
      subLabel: "100-Point Transcript Average",
      subPlaceholder: "e.g., 96.4",
      hint: "Used by New York Regents, Northeast independent schools, and numeric-average U.S. districts (95+ maps to 4.00)."
    },
    us_custom_scale: {
      group: "curFields_custom",
      advancedCustom: false,
      rigorLabel: "# of AP, Honors, or Dual-Enrollment Courses",
      defaultRigor: 8,
      showRank: true,
      subLabel: "Unweighted Score / Scale Max",
      subPlaceholder: "e.g., 4.88/5.0 or 11.5/12.0",
      hint: "For U.S. high schools reporting unweighted GPAs out of 4.33, 5.0, 6.0, or 12.0."
    },
    uk_alevel: {
      group: "curFields_uk_alevel",
      rigorLabel: "A-Level Subject Rigor Index (3 A-Levels = 9; 4 A-Levels = 11)",
      defaultRigor: 9,
      showRank: false,
      subLabel: "A-Level Predicted / Final Grades",
      subPlaceholder: "e.g., A*A*A or 4 A*s",
      hint: "Enter 3 to 5 A-Level predicted or final grades such as A*A*A, A*AA, AAA, or AAB (plus optional GCSE 9/8/A* count)."
    },
    india_board: {
      group: "curFields_india_board",
      rigorLabel: "Senior Stream Rigor Index (5 core Class 12 subjects = 8; +Math/CS = 9-10)",
      defaultRigor: 8,
      showRank: false,
      subLabel: "Class 10 / 12 Board Percentage",
      subPlaceholder: "e.g., 96.2%",
      hint: "Accounts for common internal Class 11 grade deflation relative to external Class 10 and Class 12 board exams."
    },
    canada_pct: {
      group: "curFields_pct",
      pctLabel: "Grade 12 University-Prep Average (%)",
      showCegep: true,
      rigorLabel: "# of Grade 12 U/M, AP, or CEGEP Courses",
      defaultRigor: 8,
      showRank: false,
      subLabel: "Grade 12 % or CEGEP R-Score",
      subPlaceholder: "e.g., 95.5% or R-Score 34.8",
      hint: "Enter Grade 12 University-prep average (%) or Quebec CEGEP R-Score (Cote R, e.g., 34.8)."
    },
    ib_diploma: {
      group: "curFields_ib_diploma",
      rigorLabel: "IB Course Rigor Index (Full IB Diploma w/ 3 HLs = 10; 4 HLs = 12)",
      defaultRigor: 10,
      showRank: false,
      subLabel: "IB Score (/45 or /42)",
      subPlaceholder: "e.g., 43/45 or 40/42",
      hint: "Supports total score out of 45 (including TOK/EE core) or subject score out of 42 (6 subjects x 7)."
    },
    french_bac: {
      group: "curFields_french_bac",
      rigorLabel: "Baccalaureat Specialites Rigor (Full Bac = 9; BFI/OIB = 11)",
      defaultRigor: 9,
      showRank: false,
      subLabel: "French Baccalaureat Average (/20)",
      subPlaceholder: "e.g., 16.8/20",
      hint: "Mapped to official French Ministry Mention bands (16.0+/20 Mention Tres Bien = 3.96-4.00; 14.0-15.9 = 3.78-3.94)."
    },
    german_abitur: {
      group: "curFields_german_abitur",
      rigorLabel: "Abitur Leistungskurse Rigor (Full Abitur = 9-10)",
      defaultRigor: 9,
      showRank: false,
      subLabel: "German Abitur Score (1.0-4.0)",
      subPlaceholder: "e.g., 1.1",
      hint: "Inverted scale: 1.0 is the highest distinction (4.00 equivalent) and 4.0 is the minimum passing mark."
    },
    china_gaokao: {
      group: "curFields_pct",
      pctLabel: "3-Year High School Average (%)",
      showGaokao: true,
      rigorLabel: "National Track + AP/Contest Rigor Index",
      defaultRigor: 9,
      showRank: false,
      subLabel: "High School % or Gaokao (/750)",
      subPlaceholder: "e.g., 94% or Gaokao 665/750",
      hint: "Enter 3-year senior high average (%) and/or Gaokao total score (e.g., 665 out of 750)."
    },
    australia_atar: {
      group: "curFields_australia_atar",
      rigorLabel: "Senior Extension / ATAR Subject Rigor Index",
      defaultRigor: 8,
      showRank: false,
      subLabel: "ATAR Percentile (0.00-99.95)",
      subPlaceholder: "e.g., 99.30",
      hint: "Enter ATAR percentile rank from 0.00 to 99.95 (99.0+ = 4.00; 97.5 = 3.95; 95.0 = 3.87)."
    },
    scale_10: {
      group: "curFields_scale_10",
      rigorLabel: "National Track / Advanced Course Rigor Index",
      defaultRigor: 8,
      showRank: false,
      subLabel: "Transcript Average (/10.0)",
      subPlaceholder: "e.g., 9.6/10",
      hint: "For transcripts graded out of 10.0 (9.5-10.0 = 4.00; 9.0-9.4 = 3.90; 8.5-8.9 = 3.75)."
    },
    swiss_6: {
      group: "curFields_swiss_6",
      rigorLabel: "Federal Matura Rigor Index (Full Matura = 9-10)",
      defaultRigor: 9,
      showRank: false,
      subLabel: "Swiss Matura Average (/6.0)",
      subPlaceholder: "e.g., 5.55/6.0",
      hint: "Swiss Federal Matura grading where 6.0 is maximum, 5.5+ is top honors (4.00), and 4.0 is passing."
    },
    custom_any: {
      group: "curFields_custom",
      advancedCustom: true,
      rigorLabel: "# of Advanced / University-Prep Courses",
      defaultRigor: 8,
      showRank: true,
      subLabel: "Native Transcript Score & Scale",
      subPlaceholder: "e.g., 18.2/20 or 1.2 (1-5 inverted)",
      hint: "Universal converter for any high school grading scale worldwide (normal or inverted)."
    }
  };

  const PRESETS = {
    us_public_cs: {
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
      awardTier: "state_regional",
      traitOwnership: true,
      traitMultiYear: true,
      traitResponsibility: true,
      traitCoherence: true,
      traitResearch: true,
      traitAdoption: false,
      activities: [
        { role: "USACO Gold & CS Club President", title: "High School Algorithms & Competitive Programming", description: "Organized weekly problem-solving workshops for 45 students across 3 years.", years: 3, category: "club_leadership", relatedToMajor: true },
        { role: "Undergraduate Lab Intern", title: "Computer Vision Dataset Curation at State University", description: "Wrote Python data-cleaning pipeline and co-authored workshop poster.", years: 2, category: "research", relatedToMajor: true },
        { role: "Math & Coding Tutor", title: "Paid After-School Math Instructor", description: "Tutored middle school algebra and geometry 8 hours per week.", years: 2, category: "work_family", relatedToMajor: false }
      ]
    },
    us_to_polisci: {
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
      awardTier: "state_regional",
      traitOwnership: true,
      traitMultiYear: true,
      traitResponsibility: true,
      traitCoherence: true,
      traitResearch: false,
      traitAdoption: false,
      activities: [
        { role: "Student Board Representative", title: "County School Board Student Advisory Delegate", description: "Represented 14,000 students on district policy reviews over 2 years.", years: 2, category: "club_leadership", relatedToMajor: true },
        { role: "Family Caregiver & Cashier", title: "Evening Grocery Shift + Younger Sibling Care", description: "Worked 15 hrs/wk and managed household evening routine.", years: 3, category: "work_family", relatedToMajor: false }
      ]
    },
    uk_alevel_econ: {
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
      awardTier: "national",
      traitOwnership: true,
      traitMultiYear: true,
      traitResponsibility: true,
      traitCoherence: true,
      traitResearch: true,
      traitAdoption: false,
      activities: [
        { role: "Economics Society Chair", title: "Regional Sixth-Form Macroeconomics Symposium", description: "Founded inter-school policy essay competition across 12 UK schools.", years: 3, category: "club_leadership", relatedToMajor: true },
        { role: "Independent Econometrics Author", title: "UK Regional Rail Fare Elasticity Empirical Paper", description: "Analyzed Office of Rail and Road ticket series in R; shortlisted in Royal Economic Society essay prize.", years: 2, category: "research", relatedToMajor: true }
      ]
    },
    india_cbse_eng: {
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
      awardTier: "national",
      traitOwnership: true,
      traitMultiYear: true,
      traitResponsibility: true,
      traitCoherence: true,
      traitResearch: true,
      traitAdoption: true,
      activities: [
        { role: "Robotics Subsystem Lead", title: "National Autonomous Robotics Competition Winner", description: "Designed embedded motor-control PCB and sensor fusion loop over 3 seasons.", years: 3, category: "competition_arts_sports", relatedToMajor: true },
        { role: "Low-Cost Air Quality Sensor Lead", title: "Neighborhood PM2.5 Calibration Network", description: "Deployed 14 solar particulate nodes piloted with local resident welfare association.", years: 2, category: "research", relatedToMajor: true }
      ]
    },
    euro_abitur_policy: {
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
      awardTier: "national",
      traitOwnership: true,
      traitMultiYear: true,
      traitResponsibility: true,
      traitCoherence: true,
      traitResearch: true,
      traitAdoption: true,
      activities: [
        { role: "Municipal Mobility Researcher", title: "Regional Transit Headway Audit & Policy Brief", description: "Built open GTFS Python audit and submitted 2-page brief to regional transport authority.", years: 2, category: "research", relatedToMajor: true },
        { role: "National Debate Coach", title: "Weekly Youth Debate Coaching & Tournament Director", description: "Mentored 35 younger students weekly across 3 school years.", years: 3, category: "service_coaching", relatedToMajor: true }
      ]
    },
    ib_biomed: {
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
      awardTier: "state_regional",
      traitOwnership: true,
      traitMultiYear: true,
      traitResponsibility: true,
      traitCoherence: true,
      traitResearch: true,
      traitAdoption: false,
      activities: [
        { role: "Wet-Lab Student Researcher", title: "Antimicrobial Peptide Assay Extended Project", description: "Ran inhibition-zone replicates and published open protocol repository.", years: 2, category: "research", relatedToMajor: true },
        { role: "Hospital Emergency Volunteer", title: "Weekly Patient Transport & Triage Desk Shift", description: "Completed 240 hours over 2.5 years.", years: 3, category: "service_coaching", relatedToMajor: true }
      ]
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
    const currentVal = sel.value || "GRP_CS";
    const q = (filterText || "").toLowerCase().trim();
    const fields = CATALOG.fields || [];

    const groups = fields.filter((f) => f.is_group && (!q || f.title.toLowerCase().includes(q) || f.family.toLowerCase().includes(q)));
    const cips = fields.filter((f) => !f.is_group && (!q || f.title.toLowerCase().includes(q) || f.family.toLowerCase().includes(q)));

    let html = "";
    if (groups.length) {
      html += `<optgroup label="Featured Merged Disciplines (IPEDS Split-Adjusted)">`;
      groups.forEach((f) => {
        html += `<option value="${escapeHtml(f.code)}">${escapeHtml(f.title)} [${f.total_us_colleges_offering} colleges]</option>`;
      });
      html += `</optgroup>`;
    }
    if (cips.length) {
      html += `<optgroup label="All Individual Federal 4-Digit CIP Fields (${cips.length})">`;
      cips.forEach((f) => {
        html += `<option value="${escapeHtml(f.code)}">${escapeHtml(f.title)} [${f.total_us_colleges_offering} colleges]</option>`;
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

  function updateSelectedFieldNote() {
    const code = el("fieldSelect").value;
    const f = (CATALOG.fields || []).find((x) => x.code === code);
    const noteEl = el("selectedFieldNote");
    if (!f) {
      noteEl.textContent = "";
      return;
    }
    const earnTxt = f.median_field_earnings ? ` • National median early-career field earnings: $${Number(f.median_field_earnings).toLocaleString()}` : "";
    noteEl.textContent = `${f.family} • ${f.total_us_colleges_offering} U.S. colleges offering (${Number(f.total_2yr_bachelors).toLocaleString()} 2-yr bachelor's grads, min cohort ${f.min_grads_threshold})${earnTxt}${f.note ? " • " + f.note : ""}`;
  }

  function renderActivitiesEditor() {
    const wrap = el("activitiesList");
    el("actCountBadge").textContent = String(ACTIVITIES.length);
    if (!ACTIVITIES.length) {
      wrap.innerHTML = `<div class="micro-note">No individual activity rows entered yet. Use the checkboxes above or add up to 10 Common App activity rows.</div>`;
      return;
    }
    wrap.innerHTML = ACTIVITIES.map((a, idx) => `
      <div class="activity-slot" data-idx="${idx}">
        <div class="grid-2">
          <input type="text" class="act-role" data-idx="${idx}" value="${escapeHtml(a.role || "")}" placeholder="Role / Title (e.g., Debate Captain)" />
          <select class="act-cat" data-idx="${idx}">
            <option value="club_leadership" ${a.category === "club_leadership" ? "selected" : ""}>Leadership / Club / Initiative</option>
            <option value="research" ${a.category === "research" ? "selected" : ""}>Research / Policy Brief / Lab</option>
            <option value="service_coaching" ${a.category === "service_coaching" ? "selected" : ""}>Coaching / Tutoring / Community Duty</option>
            <option value="work_family" ${a.category === "work_family" ? "selected" : ""}>Paid Job / Family Responsibility</option>
            <option value="competition_arts_sports" ${a.category === "competition_arts_sports" ? "selected" : ""}>Athletics / Robotics / Arts / Competition</option>
          </select>
        </div>
        <input type="text" class="act-desc" data-idx="${idx}" value="${escapeHtml(a.description || "")}" placeholder="What you personally built, changed, or delivered..." />
        <div class="quick-bar-top" style="margin-top:5px;">
          <label class="checkbox-row" style="margin:0;">
            <input type="checkbox" class="act-rel" data-idx="${idx}" ${a.relatedToMajor ? "checked" : ""} />
            <span>Connected to intended major</span>
          </label>
          <button type="button" class="btn btn-ghost btn-sm act-remove" data-idx="${idx}">Remove</button>
        </div>
      </div>
    `).join("");

    wrap.querySelectorAll(".act-role").forEach((inp) => {
      inp.addEventListener("input", (e) => {
        const i = Number(e.target.dataset.idx);
        ACTIVITIES[i].role = e.target.value;
        ACTIVITIES[i].title = e.target.value;
        recalculate();
      });
    });
    wrap.querySelectorAll(".act-cat").forEach((inp) => {
      inp.addEventListener("change", (e) => {
        ACTIVITIES[Number(e.target.dataset.idx)].category = e.target.value;
        recalculate();
      });
    });
    wrap.querySelectorAll(".act-desc").forEach((inp) => {
      inp.addEventListener("input", (e) => {
        ACTIVITIES[Number(e.target.dataset.idx)].description = e.target.value;
        recalculate();
      });
    });
    wrap.querySelectorAll(".act-rel").forEach((inp) => {
      inp.addEventListener("change", (e) => {
        ACTIVITIES[Number(e.target.dataset.idx)].relatedToMajor = e.target.checked;
        recalculate();
      });
    });
    wrap.querySelectorAll(".act-remove").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        ACTIVITIES.splice(Number(e.target.dataset.idx), 1);
        renderActivitiesEditor();
        recalculate();
      });
    });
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
      ? "Best Possible Score (e.g., 1.0)"
      : "Scale Maximum Score (e.g., 5.0 or 20.0)";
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
    clearAllGradeInputs();
    el("citizenshipSelect").value = p.citizenship || "us_domestic";
    el("homeStateInput").value = p.homeState || "";
    el("genderSelect").value = p.gender || "unspecified";
    el("schoolTypeSelect").value = p.schoolType || "public";
    el("roundSelect").value = p.round || "RD";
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
    el("awardTierSelect").value = p.awardTier || "none";
    if (p.traitOwnership !== undefined) el("traitOwnership").checked = Boolean(p.traitOwnership);
    if (p.traitMultiYear !== undefined) el("traitMultiYear").checked = Boolean(p.traitMultiYear);
    if (p.traitResponsibility !== undefined) el("traitResponsibility").checked = Boolean(p.traitResponsibility);
    if (p.traitCoherence !== undefined) el("traitCoherence").checked = Boolean(p.traitCoherence);
    if (p.traitResearch !== undefined) el("traitResearch").checked = Boolean(p.traitResearch);
    if (p.traitAdoption !== undefined) el("traitAdoption").checked = Boolean(p.traitAdoption);
    ACTIVITIES = Array.isArray(p.activities) ? JSON.parse(JSON.stringify(p.activities)) : [];
    renderActivitiesEditor();
    recalculate();
  }

  function readFormProfile() {
    return {
      fieldCode: el("fieldSelect").value,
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
      awardTier: el("awardTierSelect").value,
      traitOwnership: el("traitOwnership").checked,
      traitMultiYear: el("traitMultiYear").checked,
      traitResponsibility: el("traitResponsibility").checked,
      traitCoherence: el("traitCoherence").checked,
      traitResearch: el("traitResearch").checked,
      traitAdoption: el("traitAdoption").checked,
      activities: ACTIVITIES
    };
  }

  function categoryPillClass(cat) {
    if (cat === "Strong Safety Backup" || cat === "Realistic Backup") return "pill-green";
    if (cat === "Target / Match") return "pill-blue";
    if (cat === "High Target / Reach") return "pill-amber";
    return "pill-red";
  }

  function testPolicyBadge(tp) {
    if (tp === "test_blind") return `<span class="pill pill-amber" title="SAT and ACT ignored">Test-Blind</span>`;
    if (tp === "test_required") return `<span class="pill pill-blue" title="SAT or ACT mandatory">Test-Required</span>`;
    return `<span class="pill pill-neutral">Test-Optional</span>`;
  }

  function renderSchoolCard(ev, highlightBackup) {
    const s = ev.school;
    const pct = (ev.prob * 100).toFixed(1);
    const lo = Math.round(ev.low80 * 100);
    const hi = Math.round(ev.high80 * 100);
    const earnStr = ev.fieldEarn ? ` • Field median 5-yr pay: $${Number(ev.fieldEarn).toLocaleString()}` : "";
    const usnStr = s.usnews_display ? ` • U.S. News 2027: ${s.usnews_display} (${s.usnews_type === "national-liberal-arts-colleges" ? "LAC" : "Nat'l"})` : "";
    const satBand = s.sat_25 && s.sat_75 ? `SAT 25th-75th: ${s.sat_25}-${s.sat_75}` : "SAT range not reported (Test-Blind/NA)";

    const peersHtml = (ev.matchedPeers || []).length
      ? `<div style="margin-top:6px;"><strong>Closest Graded Peer Decisions at ${escapeHtml(s.name)}:</strong><ul style="margin:4px 0 0 18px;padding:0;">` +
        ev.matchedPeers.map((mp) => {
          const p = mp.peer;
          const stTxt = [
            p.stats.sat ? `${p.stats.sat} SAT` : null,
            p.stats.act ? `${p.stats.act} ACT` : null,
            p.stats.cur_note ? p.stats.cur_note : (p.stats.gpa ? `${p.stats.gpa} GPA` : null),
            (!p.stats.cur_note && p.stats.ib) ? `${p.stats.ib}/45 IB` : null
          ].filter(Boolean).join(", ") || "Test-opt / partial stats";
          return `<li><span class="pill ${mp.outcome === "accepted" ? "pill-green" : "pill-red"}">${escapeHtml(mp.outcome)}</span> <strong>[${escapeHtml(p.source)} • ${p.conf_pct}% confidence]</strong> (${escapeHtml(stTxt)}): ${escapeHtml((p.excerpt || "").slice(0, 140))} <a href="${escapeHtml(p.url)}" target="_blank" rel="noopener">source</a></li>`;
        }).join("") + `</ul></div>`
      : `<div class="micro-note">No school-specific peer row matched closely; probability uses Tier 1 institutional baseline + global 3,892-profile trait calibration.</div>`;

    const factorsRows = (ev.factors || []).map((f) => `
      <tr>
        <td style="width:28%;font-weight:600;">${escapeHtml(f.label)}</td>
        <td style="width:18%;font-family:monospace;">${escapeHtml(f.impact)}</td>
        <td>${escapeHtml(f.detail)}</td>
      </tr>
    `).join("");

    return `
      <article class="school-card ${highlightBackup ? "backup-highlight" : ""} ${!ev.eligible ? "ineligible-card" : ""}">
        <div class="school-top">
          <div class="rank-badge" title="Field Rank">#${ev.fieldRank}</div>
          <div>
            <div class="school-title-row">
              <span class="school-name">${escapeHtml(s.name)}</span>
              <span class="pill ${categoryPillClass(ev.category)}">${escapeHtml(ev.category)}</span>
              ${testPolicyBadge(s.test_policy)}
              ${s.is_public ? `<span class="pill pill-neutral">Public (${escapeHtml(s.state)})</span>` : `<span class="pill pill-neutral">Private (${escapeHtml(s.state)})</span>`}
            </div>
            <div class="school-submeta">
              Field Score: <strong>${ev.fieldScore}</strong> (Research ${ev.resScore} / Selectivity ${ev.selScore}) • Effective Base Rate: <strong>${ev.eligible ? (ev.effBaseRate * 100).toFixed(1) + "%" : "Ineligible"}</strong> (Campus ${(s.admit_rate * 100).toFixed(1)}%) • ${escapeHtml(satBand)}${escapeHtml(usnStr)}${escapeHtml(earnStr)}
            </div>
          </div>
          <div class="prob-box">
            <div class="prob-main">${ev.eligible ? pct + "%" : "Ineligible"}</div>
            <div class="prob-interval">${ev.eligible ? `80% interval: ${lo}% to ${hi}%` : escapeHtml(ev.ineligibleReason || "")}</div>
            <div class="bar-track" aria-hidden="true">
              <div class="bar-band" style="left:${lo}%;width:${Math.max(2, hi - lo)}%;"></div>
              <div class="bar-point" style="left:calc(${Math.min(98, Math.round(ev.prob * 100))}% - 2px);"></div>
            </div>
          </div>
        </div>
        <div class="verdict-line">${escapeHtml(ev.backupVerdict)}</div>
        <details class="school-details-toggle">
          <summary>Audit Factor Breakdown, IPEDS CIP (${escapeHtml(ev.reportedCips)}) &amp; Graded Peer Matches (${ev.matchedPeers.length})</summary>
          <div class="details-body">
            <div class="micro-note" style="margin-bottom:6px;">
              <strong>Primary Anchor:</strong> ${escapeHtml(ev.baseSourceNote || "")} • 2-yr Bachelor's Grads in Field: <strong>${ev.grads2yr}</strong> • 2-yr PhDs in Field: <strong>${ev.phd2yr}</strong> • OpenAlex h-index: <strong>${s.openalex.h_index}</strong> (2-yr citedness ${s.openalex.citedness_2yr}).
            </div>
            ${factorsRows ? `<table class="factors-table"><tbody>${factorsRows}</tbody></table>` : ""}
            ${peersHtml}
          </div>
        </details>
      </article>
    `;
  }

  function renderPrereqReadiness(res) {
    const pr = res.fieldPrereqReadiness;
    if (!pr || !el("prereqReadinessBox")) return;
    const box = el("prereqReadinessBox");
    const badge = el("prereqStatusBadge");
    const missingEl = el("prereqMissingList");

    box.className = "prereq-box " + (pr.status === "deficit" ? "prereq-deficit" : (pr.status === "caution" ? "prereq-caution" : "prereq-ready"));
    el("prereqArchetypeTitle").textContent = pr.archetype.label;
    el("prereqSummaryText").textContent = pr.archetype.summary;
    el("prereqTrapNote").textContent = pr.archetype.trap_note ? `Admissions Note: ${pr.archetype.trap_note}` : "";

    if (pr.status === "deficit") {
      badge.className = "pill pill-red";
      badge.textContent = "Missing Required Prerequisite";
      missingEl.classList.remove("hidden");
      const items = [
        ...pr.missingRequired.map((m) => `Mandatory gap (disqualifies backups): ${m}`),
        ...pr.missingRecommended.map((m) => `Recommended gap: ${m}`)
      ];
      missingEl.innerHTML = `<ul style="margin:4px 0 0 16px;padding:0;">${items.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`;
    } else if (pr.status === "caution") {
      badge.className = "pill pill-amber";
      badge.textContent = "Missing Selective Preparation";
      missingEl.classList.remove("hidden");
      missingEl.innerHTML = `<ul style="margin:4px 0 0 16px;padding:0;">${pr.missingRecommended.map((m) => `<li>Recommended for Top-20 programs: ${escapeHtml(m)}</li>`).join("")}</ul>`;
    } else {
      badge.className = "pill pill-green";
      badge.textContent = pr.hasAdvCalcEdge ? "Exceeds Prerequisites (+Rigor Edge)" : "Meets All Prerequisites";
      missingEl.classList.add("hidden");
      missingEl.innerHTML = "";
    }
  }

  function renderSummary(res) {
    const f = res.fieldMeta;
    const bestTop20 = res.top20ByChance.filter((e) => e.eligible).slice(0, 3);
    const backups = res.qualifiedBackups.slice(0, 3);

    el("top20Title").textContent = `Top 20 Programs in ${f.title}`;

    if (!bestTop20.length) {
      el("summaryHeadline").textContent = `No eligible Top 20 programs matched your current testing or eligibility settings in ${f.title}.`;
      el("summaryBody").textContent = "Uncheck Test-Optional or adjust gender/residency settings to view eligible Top 20 options.";
      return;
    }

    const lead = bestTop20[0];
    const second = bestTop20[1];
    const b1 = backups[0];
    const b2 = backups[1];

    el("summaryHeadline").textContent = b1
      ? `Best Top-20 shot: ${lead.school.name} (${(lead.prob * 100).toFixed(1)}%, 80% interval ${Math.round(lead.low80 * 100)}%-${Math.round(lead.high80 * 100)}%). Top field backup: ${b1.school.name} (#${b1.fieldRank}, ${(b1.prob * 100).toFixed(0)}%).`
      : `Best Top-20 shot: ${lead.school.name} (${(lead.prob * 100).toFixed(1)}%, 80% interval ${Math.round(lead.low80 * 100)}%-${Math.round(lead.high80 * 100)}%). Current profile has 0 >=52% backups in this field's top pool.`;

    const secondSentence = second
      ? `Inside the Top 20, your highest estimated probabilities are at ${lead.school.name} (#${lead.fieldRank}) and ${second.school.name} (#${second.fieldRank}, ${(second.prob * 100).toFixed(1)}%), while single-digit lottery programs remain reaches even above 1550 SAT.`
      : "";
    const backupSentence = b1
      ? ` For reliable backups in this exact discipline, ${b1.school.name}${b2 ? " and " + b2.school.name : ""} clear the 18% baseline and >=52% personalized threshold.`
      : " Consider adding higher-acceptance state flagships or submitting standardized test scores to unlock >=52% field backups.";

    el("summaryBody").textContent = secondSentence + backupSentence;

    // Blind spots / what could flip this
    const blindNotes = [];
    if (res.fieldPrereqReadiness && res.fieldPrereqReadiness.status === "deficit") {
      blindNotes.push(`Subject prerequisite deficit: Missing ${res.fieldPrereqReadiness.missingRequired.join("; ")} penalizes your odds and disqualifies direct-major backups in ${f.title}.`);
    } else if (res.fieldPrereqReadiness && res.fieldPrereqReadiness.status === "caution") {
      blindNotes.push(`Selective coursework gap: Adding ${res.fieldPrereqReadiness.missingRecommended.join("; ")} strengthens Top-20 readiness in ${f.title}.`);
    }
    if (res.trapDisqualified.some((t) => t.hasRestrictedMajorGate)) {
      blindNotes.push("Restricted direct-admit major caps: Several public flagships with 35%-50% campus admit rates enforce 2%-18% caps in this major and were removed from your backups.");
    }
    if (res.top20ByRank.some((t) => t.school.test_policy === "test_blind") && res.profile.satEq >= 1500) {
      blindNotes.push(`Test-Blind UC adjustment: Your ${res.profile.satEq} SAT equivalent gives zero boost at University of California campuses, where readers only see grades, course rigor, and activities.`);
    }
    if (res.profile.citizenship === "international" && res.profile.needsAid) {
      blindNotes.push("International need-aware cliff: Only 10 U.S. colleges are need-blind for non-U.S. citizens, and U.S. public universities offer near-zero institutional grant aid to internationals.");
    }
    blindNotes.push("What could flip this: High school transcript context (how regional admissions officers read your specific high school's counseling scattergram) and essay execution are unobserved in public datasets and routinely swing sub-15% holistic decisions.");

    el("summaryBlindspots").innerHTML = `<strong>Key Blind Spots &amp; What Could Flip This:</strong> ` + escapeHtml(blindNotes.join(" "));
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

    const matched = window.CollegeChancesEngine
      ? CROWDSOURCED && pool.length
        ? matchPeersFromFilteredPool(LAST_EVAL.profile, pool, 12)
        : []
      : [];

    const wrap = el("peersContainer");
    if (!matched.length) {
      wrap.innerHTML = `<div class="muted-note">No graded records in this source tier yet. Submit a proof-backed profile in Tab 2 to populate Tier 2A!</div>`;
      return;
    }

    wrap.innerHTML = matched.map((m) => {
      const p = m.peer;
      const st = p.stats || {};
      const statChips = [
        st.sat ? `SAT ${st.sat}` : null,
        st.act ? `ACT ${st.act}` : null,
        st.cur_note ? st.cur_note : (st.gpa ? `4.0-Index / UW GPA ${st.gpa}` : null),
        (!st.cur_note && st.ib) ? `IB ${st.ib}/45` : null,
        st.to ? "Test-Optional" : null,
        st.intl ? "International / Non-U.S. Citizen" : null,
        ...(st.hooks || []).map((h) => `Hook: ${h}`)
      ].filter(Boolean).join(" • ");

      const tierBadgeClass = p.conf >= 0.70 ? "pill-green" : (p.conf >= 0.45 ? "pill-blue" : "pill-amber");
      const decHtml = (p.decisions || []).map((d) => {
        const cls = d.outcome === "accepted" ? "pill-green" : (d.outcome === "rejected" ? "pill-red" : "pill-amber");
        return `<span class="pill ${cls}">${escapeHtml(d.school)}: ${escapeHtml(d.outcome)}</span>`;
      }).join("");

      return `
        <div class="peer-card">
          <div class="peer-header">
            <div>
              <strong>${escapeHtml(p.major || "Undecided")}</strong>
              <span class="pill ${tierBadgeClass}">${escapeHtml(p.tier_label)} • ${p.conf_pct}% Correctness Confidence</span>
            </div>
            <a href="${escapeHtml(p.url || "#")}" target="_blank" rel="noopener" style="font-size:12.5px;font-weight:600;color:var(--primary);">View Original Post ↗</a>
          </div>
          <div class="micro-note" style="margin-bottom:4px;"><strong>Stats:</strong> ${escapeHtml(statChips || "Partial parent/forum report")}</div>
          <div style="font-size:13px;">${escapeHtml(p.excerpt || "")}</div>
          <div class="peer-decisions">${decHtml}</div>
          <div class="micro-note" style="margin-top:6px;"><strong>Forensic Confidence Signals:</strong> ${escapeHtml((p.signals || []).join(" | "))}</div>
        </div>
      `;
    }).join("");
  }

  function matchPeersFromFilteredPool(profile, pool, limit) {
    // Reuse engine similarity logic on filtered pool
    const tempCs = { peers: pool };
    // Call rankFieldForProfile's peer matcher indirectly via lightweight scoring
    const scored = [];
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      const ps = p.stats || {};
      let dist = 0;
      if (profile.satEq && ps.sat) dist += Math.abs(profile.satEq - ps.sat) / 90.0;
      else if (profile.rawAct && ps.act) dist += Math.abs(profile.rawAct - ps.act) / 2.5;
      else dist += 0.55;

      const peerGpa4 = ps.gpa ? Number(ps.gpa) : (ps.ib ? window.CollegeChancesEngine.convertIbToGpa4(ps.ib, 45) : null);
      if (peerGpa4) dist += Math.abs(profile.gpa4 - peerGpa4) / 0.14;
      else dist += 0.55;

      const sim = Math.exp(-0.5 * dist);
      scored.push({ peer: p, effWeight: p.conf * sim });
    }
    scored.sort((a, b) => b.effWeight - a.effWeight);
    return scored.slice(0, limit);
  }

  function recalculate() {
    if (!CATALOG || !CROWDSOURCED) return;
    mergeAllPeers();
    const rawProfile = readFormProfile();
    const res = window.CollegeChancesEngine.rankFieldForProfile(CATALOG, CROWDSOURCED, rawProfile);
    if (!res) return;
    LAST_EVAL = res;
    if (el("liveConcordanceText")) {
      el("liveConcordanceText").textContent = `${res.profile.gpa4.toFixed(2)} / 4.00 (${res.profile.gpaBasis})`;
    }

    renderPrereqReadiness(res);
    renderSummary(res);

    const top20List = TOP20_SORT === "chance" ? res.top20ByChance : res.top20ByRank;
    el("top20Container").innerHTML = top20List.map((ev) => renderSchoolCard(ev, false)).join("");

    if (res.qualifiedBackups.length) {
      el("backupsContainer").innerHTML = res.qualifiedBackups.map((ev) => renderSchoolCard(ev, true)).join("");
    } else {
      el("backupsContainer").innerHTML = `<div class="muted-note">No Top-90 program in this field reached >=52% point probability for your current inputs. Try raising academic metrics, unchecking Test-Optional, or checking the Target Bridges below.</div>`;
    }

    el("targetsContainer").innerHTML = res.targetsOutsideTop20.length
      ? res.targetsOutsideTop20.map((ev) => `
          <div class="compact-item">
            <strong>#${ev.fieldRank} ${escapeHtml(ev.school.name)}</strong>
            <span class="pill pill-blue">${(ev.prob * 100).toFixed(0)}% (80%: ${Math.round(ev.low80 * 100)}%-${Math.round(ev.high80 * 100)}%)</span>
            <div class="micro-note">${escapeHtml(ev.backupVerdict)}</div>
          </div>
        `).join("")
      : `<div class="micro-note">All accessible programs in #21-#60 already qualified as Realistic Backups above or fell into Reaches.</div>`;

    const trapItems = [];
    res.trapDisqualified.forEach((ev) => {
      trapItems.push(`
        <div class="compact-item">
          <strong>#${ev.fieldRank} ${escapeHtml(ev.school.name)}</strong>
          <span class="pill pill-red">Not a Backup (${ev.eligible ? (ev.prob * 100).toFixed(0) + "%" : "Ineligible"})</span>
          <div class="micro-note">${escapeHtml(ev.backupVerdict)}</div>
        </div>
      `);
    });
    (res.fieldMeta.excluded_notable || []).slice(0, 5).forEach((ex) => {
      trapItems.push(`
        <div class="compact-item">
          <strong>${escapeHtml(ex.name)}</strong>
          <span class="pill pill-neutral">Excluded from Field Ranking</span>
          <div class="micro-note">${escapeHtml(ex.reason)}</div>
        </div>
      `);
    });
    if ((res.fieldMeta.notable_non_offering || []).length) {
      trapItems.push(`
        <div class="compact-item">
          <strong>Top Overall Universities With 0 Bachelor's Filings in This Exact CIP</strong>
          <div class="micro-note">${escapeHtml(res.fieldMeta.notable_non_offering.join(", "))} (check neighboring disciplines such as Political Science 4510 or Economics 4506 where their equivalent tracks are housed).</div>
        </div>
      `);
    }
    el("trapsContainer").innerHTML = trapItems.join("") || `<div class="micro-note">No major trap disqualifications in this field.</div>`;

    renderPeersList();
  }

  function renderMethodologyTab() {
    if (!CATALOG) return;
    const tiers = CATALOG.verification_tiers || {};
    el("tiersTableWrap").innerHTML = Object.entries(tiers).map(([_k, t]) => `
      <div class="tier-box">
        <div style="font-weight:700;color:var(--primary);margin-bottom:4px;">${escapeHtml(t.label)}</div>
        <div class="pill pill-blue" style="margin-bottom:6px;">Max Statistical Weight: ${Number(t.max_weight).toFixed(2)}</div>
        <div style="font-size:13px;">${escapeHtml(t.description)}</div>
      </div>
    `).join("");

    const judgments = CATALOG.documented_judgments || [];
    el("judgmentsListWrap").innerHTML = judgments.map((j) => `
      <div class="judgment-box">
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:5px;">
          <strong>${escapeHtml(j.id)}: ${escapeHtml(j.title)}</strong>
          <span class="pill pill-amber">${escapeHtml(j.confidence)}</span>
        </div>
        <div style="font-size:13.5px;">${escapeHtml(j.detail)}</div>
      </div>
    `).join("");
  }

  // Interactive Privacy Redactor for Proof Images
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
            const scale = Math.min(1, 560 / Math.max(1, im.naturalWidth));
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
      wrap.innerHTML = `<div class="micro-note">No proof-backed community submissions stored yet. Your graded submission will appear here immediately and adjust peer calculations.</div>`;
      return;
    }
    wrap.innerHTML = all.map((p) => `
      <div class="peer-card">
        <div class="peer-header">
          <strong>${escapeHtml(p.major)}</strong>
          <span class="pill ${p.conf >= 0.66 ? "pill-green" : "pill-blue"}">${escapeHtml(p.tier_label)} • ${p.conf_pct}% Authenticity</span>
        </div>
        <div style="font-size:12.8px;">${escapeHtml(p.excerpt)}</div>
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
        el("proofAuditOutput").innerHTML = `<span style="color:var(--red);font-weight:600;">Please enter at least one accepted, waitlisted, or rejected college before running the forensic grader.</span>`;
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
          tierLabel: "Unverified Self-Report (Upload portal screenshot or PDF to unlock Tier 2A 70%-90% weight)",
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
        <div><strong>Authenticity Score &amp; Model Weight:</strong> ${audit.authenticityPct}% (weight ${audit.authenticityScore})</div>
        <div class="micro-note"><strong>SHA-256 Digest:</strong> <code>${escapeHtml(audit.sha256)}</code></div>
        <ul style="margin:8px 0 0 18px;padding:0;font-size:12.5px;">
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

  async function init() {
    // Tab switching
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.add("hidden"));
        btn.classList.add("active");
        el(`tab-${btn.dataset.tab}`).classList.remove("hidden");
      });
    });

    // Fetch static JSON bundles
    const [catResp, csResp, metaResp, subResp] = await Promise.all([
      fetch("data/catalog.json"),
      fetch("data/crowdsourced.json"),
      fetch("data/meta.json"),
      fetch("data/verified_submissions.json").catch(() => null)
    ]);
    CATALOG = await catResp.json();
    CROWDSOURCED = await csResp.json();
    META = await metaResp.json();
    if (subResp && subResp.ok) {
      VERIFIED_SUBS = await subResp.json();
    }

    el("metaFieldCount").textContent = Number(META.field_count).toLocaleString();
    el("metaSchoolCount").textContent = Number(META.school_count).toLocaleString();
    el("metaPeerCount").textContent = Number(META.total_graded_crowdsourced_records).toLocaleString();
    el("metaUpdatedText").textContent = `Nightly refresh active • Snapshot ${META.generated_at_utc.replace("T", " ").replace("Z", " UTC")}`;

    populateFieldSelector("");
    renderMethodologyTab();
    setupRedactorCanvas();
    setupSubmissionHandlers();
    renderCommunitySubmissions();

    // Wire inputs
    el("fieldSearchInput").addEventListener("input", (e) => {
      populateFieldSelector(e.target.value);
      recalculate();
    });
    el("fieldSelect").addEventListener("change", () => {
      updateSelectedFieldNote();
      recalculate();
    });

    el("curriculumSelect").addEventListener("change", () => {
      syncCurriculumFieldVisibility(true);
      recalculate();
    });
    el("customInvertedCheck").addEventListener("change", () => {
      syncCurriculumFieldVisibility(false);
      recalculate();
    });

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
      "awardTierSelect", "traitOwnership", "traitMultiYear", "traitResponsibility",
      "traitCoherence", "traitResearch", "traitAdoption"
    ].forEach((id) => {
      const node = el(id);
      if (!node) return;
      node.addEventListener("input", () => {
        if (id === "hookLegacy") {
          el("legacySchoolWrap").classList.toggle("hidden", !el("hookLegacy").checked);
        }
        recalculate();
      });
      node.addEventListener("change", () => {
        if (id === "hookLegacy") {
          el("legacySchoolWrap").classList.toggle("hidden", !el("hookLegacy").checked);
        }
        recalculate();
      });
    });

    el("btnAddActivity").addEventListener("click", () => {
      if (ACTIVITIES.length >= 10) return;
      ACTIVITIES.push({ role: "", title: "", description: "", years: 2, category: "club_leadership", relatedToMajor: true });
      renderActivitiesEditor();
    });

    el("btnTogglePaste").addEventListener("click", () => {
      el("pasteBoxWrap").classList.toggle("hidden");
    });

    el("btnRunParse").addEventListener("click", () => {
      const raw = el("rawRedditInput").value;
      const parsed = window.CollegeChancesParser.parseRedditProfile(raw, CATALOG.fields);
      applyPresetObject({
        ...parsed,
        traitOwnership: parsed.activities.length > 0,
        traitMultiYear: true,
        traitResponsibility: parsed.activities.some((a) => a.category === "work_family" || a.category === "service_coaching"),
        traitCoherence: true,
        traitResearch: parsed.activities.some((a) => a.category === "research"),
        traitAdoption: /\b(adopted|piloted|agency|municipal)\b/i.test(raw)
      });
      el("parseStatusMsg").textContent = `Parsed major (${parsed.majorFreeText || parsed.fieldCode}), ${parsed.activities.length} activities, and academics.`;
    });

    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.preset;
        if (PRESETS[key]) applyPresetObject(PRESETS[key]);
      });
    });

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

    // Default initial load: curriculum-neutral U.S. 4.0 GPA public high school sample
    applyPresetObject(PRESETS.us_public_cs);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
