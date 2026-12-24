/* Calibrated All-Fields Admission Chance, Prerequisite & Counterfactual Engine (Part 2). */

(function (global) {
  "use strict";

  const Core = global.CollegeChancesEngineCore || (typeof require === "function" ? require("./engine_core.js") : null);
  const {
    ACT_TO_SAT,
    NO_LEGACY_UNITIDS,
    MATH_LEVEL_ORDER,
    MATH_LEVEL_LABELS,
    SCIENCE_LABELS,
    FALLBACK_PREREQ_ARCHETYPE,
    clamp,
    logit,
    invLogit,
    ALEVEL_STOPWORDS,
    numOrNull,
    convertIbToGpa4,
    parseAlevelString,
    concordTranscriptToGpa4,
    DISTINCTION_TIER_LABELS,
    DISTINCTION_TIER_BASE_LIFT,
    HOLISTIC_PORTFOLIO_UNITS,
    UCHICAGO_SSEN_GUIDANCE,
    DEFAULT_RANKING_WEIGHTS,
    RANKING_WEIGHT_PRESETS,
    normalizeRankingWeights,
    computeWeightedFieldScore,
    reweightProgramRows,
    parseLargestNumberInText,
    assessDistinctionText,
    TIER_RANK_ORDER,
    assessDistinctionList,
    autoSenseHolisticParagraph,
    summarizeHolisticUnits,
    evaluateHolisticPortfolio,
    normalizeProfile,
    ALLIED_DISCIPLINE_CLUSTERS,
    classifyMajorCluster,
    computePeerSimilarity,
    findSimilarPeers
  } = Core;

  function evaluateFieldPrereqReadiness(fieldMeta, profile, catalog) {
    const archetypes = (catalog && catalog.prereq_archetypes) || {};
    const arch = (fieldMeta && archetypes[fieldMeta.prereq_key]) || FALLBACK_PREREQ_ARCHETYPE;
    const uMath = MATH_LEVEL_ORDER[profile.mathLevel] !== undefined ? MATH_LEVEL_ORDER[profile.mathLevel] : 2;
    const reqMath = MATH_LEVEL_ORDER[arch.min_math] || 0;
    const bkpMath = MATH_LEVEL_ORDER[arch.backup_min_math] || 0;

    const sciMap = {
      physics: Boolean(profile.hasPhysics),
      chemistry: Boolean(profile.hasChemistry),
      biology: Boolean(profile.hasBiology)
    };

    const missingRequired = [];
    const missingRecommended = [];

    if (uMath < bkpMath) {
      missingRequired.push(`Mathematics (${MATH_LEVEL_LABELS[arch.backup_min_math]} required; currently ${MATH_LEVEL_LABELS[profile.mathLevel]})`);
    } else if (uMath < reqMath) {
      missingRecommended.push(`Calculus (${MATH_LEVEL_LABELS[arch.min_math]} expected at Top-20 programs)`);
    }

    (arch.required_sciences || []).forEach((s) => {
      if (!sciMap[s]) missingRequired.push(SCIENCE_LABELS[s] || s);
    });
    (arch.recommended_sciences || []).forEach((s) => {
      if (!sciMap[s]) missingRecommended.push(SCIENCE_LABELS[s] || s);
    });

    if (arch.requires_humanities && !profile.hasHumanitiesCore) {
      if (["policy_social_hum", "foreign_lang_ir", "nursing_clinical"].includes(arch.id)) {
        missingRequired.push("Senior English / Humanities Writing Core");
      } else {
        missingRecommended.push("Senior English / Humanities Writing Core");
      }
    }

    const reqLang = Number(arch.min_foreign_lang_years || 0);
    if (profile.foreignLanguageYears < reqLang) {
      if (arch.id === "foreign_lang_ir" && profile.foreignLanguageYears < 2) {
        missingRequired.push(`World Language (${reqLang}+ years expected; currently ${profile.foreignLanguageYears})`);
      } else {
        missingRecommended.push(`World Language (${reqLang}+ years recommended; currently ${profile.foreignLanguageYears})`);
      }
    }

    if (arch.supplement === "portfolio_required" && profile.artSupplement !== "portfolio_ready") {
      missingRequired.push("Creative Visual / Architecture Design Portfolio");
    } else if (arch.supplement === "audition_required" && profile.artSupplement !== "audition_ready") {
      missingRequired.push("Live or Pre-Screened Music / Drama / Dance Audition");
    }

    let status = "ready"; // ready | caution | deficit
    if (missingRequired.length > 0) status = "deficit";
    else if (missingRecommended.length > 0) status = "caution";

    return {
      archetype: arch,
      status,
      missingRequired,
      missingRecommended,
      hasAdvCalcEdge: Boolean(arch.prefer_adv_calc && uMath >= 3)
    };
  }

  function evaluateSchoolSubjectGates(school, uid, effBaseRate, fieldMeta, profile, catalog) {
    const archetypes = (catalog && catalog.prereq_archetypes) || {};
    const arch = (fieldMeta && archetypes[fieldMeta.prereq_key]) || FALLBACK_PREREQ_ARCHETYPE;
    const instRules = (catalog && catalog.institution_prereq_rules) || {};
    const strictMap = instRules.strict_stem_core_unitids || {};
    const ucSet = new Set(instRules.uc_ag_unitids || []);
    const engCsSet = new Set(instRules.engineering_cs_unitids || []);
    const calcBusSet = new Set(instRules.calculus_business_unitids || []);

    const uMath = MATH_LEVEL_ORDER[profile.mathLevel] !== undefined ? MATH_LEVEL_ORDER[profile.mathLevel] : 2;
    const reqMath = MATH_LEVEL_ORDER[arch.min_math] || 0;
    const bkpMath = MATH_LEVEL_ORDER[arch.backup_min_math] || 0;
    const sciMap = {
      physics: Boolean(profile.hasPhysics),
      chemistry: Boolean(profile.hasChemistry),
      biology: Boolean(profile.hasBiology)
    };

    // 1. Hard institutional STEM core eligibility check (Caltech & Harvey Mudd)
    if (strictMap[uid]) {
      const missingCore = [];
      if (uMath < 2) missingCore.push("Calculus");
      if (!profile.hasPhysics) missingCore.push("Physics");
      if (!profile.hasChemistry) missingCore.push("Chemistry");
      if (uid === "110404" && !profile.hasHumanitiesCore) missingCore.push("4-Year English/Writing");
      if (missingCore.length > 0) {
        return {
          hardIneligible: true,
          ineligibleReason: `${school.name} enforces a mandatory freshman core prerequisite (missing: ${missingCore.join(", ")}). ${strictMap[uid]}`,
          delta: -4.0,
          disqualifyBackup: true,
          disqualifyReasons: [`Missing mandatory ${school.name} core subjects: ${missingCore.join(", ")}`],
          conditionalBackupNote: "",
          notes: [],
          warnings: [strictMap[uid]]
        };
      }
    }

    let delta = 0;
    let disqualifyBackup = false;
    const disqualifyReasons = [];
    const notes = [];
    const warnings = [];
    let conditionalBackupNote = "";

    // 2. University of California A-G subject minimum check
    if (ucSet.has(uid)) {
      const labCount = (profile.hasBiology ? 1 : 0) + (profile.hasChemistry ? 1 : 0) + (profile.hasPhysics ? 1 : 0);
      const langOk = profile.foreignLanguageYears >= 2 || profile.citizenship === "international" || profile.schoolType === "international";
      const agMissing = [];
      if (!profile.hasHumanitiesCore) agMissing.push("Area B 4-yr English");
      if (labCount < 2) agMissing.push("Area D 2+ Lab Sciences (Bio/Chem/Physics)");
      if (!langOk) agMissing.push("Area E 2+ yrs same World Language");
      if (agMissing.length > 0) {
        delta -= 1.65;
        disqualifyBackup = true;
        const msg = `University of California A-G Subject Deficiency (${agMissing.join(", ")}).`;
        disqualifyReasons.push(msg);
        warnings.push(msg);
        notes.push(msg);
      }
    }

    // 3. MIT institutional STEM core expectation across all majors
    if (uid === instRules.mit_stem_core_unitid) {
      if (uMath < 2 || !profile.hasPhysics) {
        delta -= 1.50;
        disqualifyBackup = true;
        const msg = "MIT expects 1 year of Calculus and 1 year of Physics across every undergraduate major.";
        disqualifyReasons.push(msg);
        warnings.push(msg);
        notes.push(msg);
      } else if (!profile.hasChemistry || !profile.hasBiology) {
        delta -= 0.45;
        notes.push("MIT recommends completing Physics, Chemistry, and Biology in high school.");
      }
    }

    // 4. Field-specific Mathematics depth
    if (uMath < bkpMath) {
      disqualifyBackup = true;
      disqualifyReasons.push(`Missing required ${MATH_LEVEL_LABELS[arch.backup_min_math]} for ${fieldMeta.title}`);
    }
    if (uMath < reqMath) {
      const gap = reqMath - uMath;
      if (arch.id === "econ_quant_bus" && calcBusSet.has(uid)) {
        const pen = -0.82 * gap;
        delta += pen;
        const msg = `${school.name} explicitly emphasizes high school Calculus readiness for Economics, Finance, and Business admissions.`;
        warnings.push(msg);
        notes.push(msg);
      } else if (arch.id === "cs_data_comp" && engCsSet.has(uid)) {
        const pen = -1.05 * gap;
        delta += pen;
        disqualifyBackup = true;
        const msg = `${school.name} expects Calculus for direct Computer Science / Engineering-track admission.`;
        disqualifyReasons.push(msg);
        warnings.push(msg);
        notes.push(msg);
      } else {
        const pen = -(effBaseRate < 0.22 ? 0.75 : 0.42) * gap;
        delta += pen;
        notes.push(`Below ${MATH_LEVEL_LABELS[arch.min_math]} expected for ${fieldMeta.title}.`);
      }
    } else if (arch.prefer_adv_calc && uMath >= 3 && effBaseRate < 0.30) {
      delta += 0.10;
      notes.push("Advanced Calculus / Further Mathematics rigor bonus.");
    }

    // 5. Field-specific Required & Recommended Lab Sciences
    (arch.required_sciences || []).forEach((sci) => {
      if (!sciMap[sci]) {
        const pen = arch.id === "nursing_clinical" ? -1.45 : -0.85;
        delta += pen;
        disqualifyBackup = true;
        const msg = `Missing mandatory high school ${SCIENCE_LABELS[sci]} prerequisite for ${fieldMeta.title}.`;
        disqualifyReasons.push(msg);
        warnings.push(msg);
        notes.push(msg);
      }
    });

    (arch.recommended_sciences || []).forEach((sci) => {
      if (!sciMap[sci]) {
        if (sci === "physics" && arch.id === "cs_data_comp" && engCsSet.has(uid)) {
          delta -= 0.42;
          disqualifyBackup = true;
          const msg = `${school.name} houses Computer Science within or alongside Engineering and expects high school Physics.`;
          disqualifyReasons.push(msg);
          warnings.push(msg);
          notes.push(msg);
        } else if (effBaseRate < 0.28) {
          delta -= 0.20;
          notes.push(`Recommended ${SCIENCE_LABELS[sci]} missing for selective ${fieldMeta.title} pool.`);
        }
      }
    });

    if (arch.id === "cs_data_comp" && profile.hasCsCourse && uMath >= 2) {
      delta += 0.05;
      notes.push("Formal Computer Science coursework paired with Calculus.");
    }

    // 6. Humanities / 4-Year Writing Core
    if (arch.requires_humanities && !profile.hasHumanitiesCore) {
      delta -= 0.72;
      if (["policy_social_hum", "foreign_lang_ir", "nursing_clinical"].includes(arch.id)) {
        disqualifyBackup = true;
        disqualifyReasons.push(`Missing senior English / Humanities writing coursework required for ${fieldMeta.title}`);
      }
      const msg = `Missing senior English, History, or Social-Science writing coursework expected for ${fieldMeta.title}.`;
      warnings.push(msg);
      notes.push(msg);
    }

    // 7. World / Foreign Language Years
    const reqLang = Number(arch.min_foreign_lang_years || 0);
    if (profile.foreignLanguageYears < reqLang) {
      const lgap = reqLang - profile.foreignLanguageYears;
      if (arch.id === "foreign_lang_ir") {
        delta -= 0.42 * lgap;
        if (profile.foreignLanguageYears < 2) {
          disqualifyBackup = true;
          disqualifyReasons.push(`Fewer than 2 years of World Language preparation for ${fieldMeta.title}`);
        }
        notes.push(`${fieldMeta.title} expects ${reqLang}+ years of World Language preparation.`);
      } else if (effBaseRate < 0.25) {
        delta -= 0.14 * lgap;
        notes.push(`Selective colleges recommend ${reqLang}+ years of a World Language.`);
      }
    } else if (!school.is_public && effBaseRate < 0.14 && profile.foreignLanguageYears < 3 && profile.citizenship === "us_domestic") {
      delta -= 0.12;
      notes.push("Common Data Set C5: highly selective private colleges recommend 3-4 years of one World Language.");
    } else if (arch.id === "foreign_lang_ir" && profile.foreignLanguageYears >= 4) {
      delta += 0.10;
      notes.push("4+ years / bilingual World Language preparation.");
    }

    // 8. Creative Visual Portfolio & Performing Arts Audition Gates
    if (arch.supplement === "portfolio_required") {
      if (profile.artSupplement !== "portfolio_ready") {
        delta -= 1.25;
        disqualifyBackup = true;
        const msg = `Missing required Creative Visual / Architecture Design Portfolio for ${fieldMeta.title}.`;
        disqualifyReasons.push(msg);
        warnings.push(msg);
        notes.push(msg);
      } else {
        conditionalBackupNote = " (Conditional on Faculty Portfolio Review)";
        notes.push("Creative Visual / Architecture Portfolio prepared.");
      }
    } else if (arch.supplement === "audition_required") {
      if (profile.artSupplement !== "audition_ready") {
        delta -= 1.80;
        disqualifyBackup = true;
        const msg = `Missing mandatory Music, Drama, or Dance Audition preparation for ${fieldMeta.title}.`;
        disqualifyReasons.push(msg);
        warnings.push(msg);
        notes.push(msg);
      } else {
        conditionalBackupNote = " (Conditional on Passing Live/Pre-Screened Faculty Audition)";
        notes.push("Performance Audition prepared (artistic audition evaluation governs final offer).");
      }
    }

    return {
      hardIneligible: false,
      delta: clamp(delta, -2.6, 0.22),
      disqualifyBackup,
      disqualifyReasons,
      conditionalBackupNote,
      notes,
      warnings
    };
  }

  function evaluateSchoolForProfile(school, fieldRow, fieldMeta, profile, crowdsourced, catalog) {
    const [uid, fieldRank, fieldScore, resScore, selScore, grads2yr, phd2yr, fieldEarn, reportedCips, rawResrcScore, rawEarnScore] = fieldRow;
    const resrcScore = rawResrcScore !== undefined ? rawResrcScore : null;
    const earnScore = rawEarnScore !== undefined ? rawEarnScore : null;
    const cip2 = fieldMeta.cip2;
    const factors = [];
    const warnings = [];

    // 1. Hard Eligibility Checks
    if (school.gender_only && profile.gender !== "unspecified" && profile.gender !== "nonbinary") {
      if (school.gender_only !== profile.gender) {
        return {
          unitid: uid,
          school,
          fieldRank,
          fieldScore,
          resScore,
          selScore,
          grads2yr,
          phd2yr,
          fieldEarn,
          reportedCips,
          eligible: false,
          ineligibleReason: school.gender_note || `Single-gender institution (${school.gender_only} only).`,
          prob: 0,
          low80: 0,
          high80: 0,
          category: "Ineligible",
          isBackup: false,
          backupVerdict: `Excluded: ${school.gender_note || "Gender eligibility mismatch."}`,
          factors: [],
          warnings: [school.gender_note || "Single-gender eligibility rule"],
          matchedPeers: []
        };
      }
    }

    if (school.test_policy === "test_required" && profile.testOptional) {
      warnings.push("Test-Required Policy: Official SAT or ACT scores are mandatory for 2026-2027 admission.");
      return {
        unitid: uid,
        school,
        fieldRank,
        fieldScore,
        resScore,
        selScore,
        grads2yr,
        phd2yr,
        fieldEarn,
        reportedCips,
        eligible: false,
        ineligibleReason: `${school.name} requires standardized test scores (SAT or ACT) for 2026-2027 applicants.`,
        prob: 0.005,
        low80: 0.0,
        high80: 0.02,
        category: "Ineligible (Test Required)",
        isBackup: false,
        backupVerdict: `Disqualified: ${school.name} enforces a mandatory SAT/ACT testing policy and your profile has Test-Optional selected.`,
        factors: [],
        warnings,
        matchedPeers: []
      };
    }

    // 2. Effective Institutional & Major-Specific Baseline Rate (Tier 1 Verified)
    let effBaseRate = school.admit_rate;
    let baseSourceNote = school.cds_source
      ? `Verified CDS/IPEDS overall rate ${(school.admit_rate * 100).toFixed(1)}% (${school.cds_source})`
      : `Verified federal IPEDS admit rate ${(school.admit_rate * 100).toFixed(1)}%`;

    const isInState = school.is_public && profile.citizenship === "us_domestic" && profile.homeState && profile.homeState === school.state;
    const isOutOfStatePublic = school.is_public && !isInState;

    if (school.is_public) {
      if (isInState && school.instate_rate) {
        effBaseRate = school.instate_rate;
        factors.push({ label: `In-State Resident (${school.state})`, impact: "+Base", detail: `Uses verified ${school.state} resident admit rate ${(effBaseRate * 100).toFixed(1)}%.` });
      } else if (isOutOfStatePublic && school.oos_rate) {
        effBaseRate = school.oos_rate;
        factors.push({ label: `Out-of-State Public Cap (${school.state})`, impact: "Cap", detail: `Uses verified non-resident admit rate ${(effBaseRate * 100).toFixed(1)}% (campus average ${(school.admit_rate * 100).toFixed(1)}%).` });
      } else if (isOutOfStatePublic && school.admit_rate < 0.45) {
        effBaseRate = school.admit_rate * 0.78;
      }
    }

    const majorCap = (school.restricted_majors || {})[cip2];
    let hasRestrictedMajorGate = false;
    if (majorCap) {
      hasRestrictedMajorGate = true;
      const cappedRate = isInState && majorCap.instate_rate
        ? majorCap.instate_rate
        : (isOutOfStatePublic && majorCap.oos_rate ? majorCap.oos_rate : majorCap.rate);
      if (cappedRate < effBaseRate) {
        effBaseRate = cappedRate;
      }
      warnings.push(majorCap.note);
      factors.push({ label: "Direct-Admit Major Cap", impact: `${(effBaseRate * 100).toFixed(1)}%`, detail: majorCap.note });
    } else if (fieldMeta.code === "UNDECIDED" && Object.keys(school.restricted_majors || {}).length > 0) {
      warnings.push(`Undecided Entry Note: ${school.name} evaluates general/undecided entry without direct-admit major caps, though post-enrollment internal transfer into Computer Science, Engineering, or Business is severely restricted.`);
    }

    let hasTexasAutoAdmit = false;
    if (uid === "228778" && isInState && (profile.classRankBand === "top_1" || profile.classRankBand === "top_5")) {
      hasTexasAutoAdmit = true;
      if (!hasRestrictedMajorGate) {
        effBaseRate = Math.max(effBaseRate, 0.78);
        factors.push({
          label: "Texas Top-5% Statutory Auto-Admit",
          impact: "Auto-Admit",
          detail: "Texas Education Code Section 51.803 guarantees UT Austin campus admission for top-5% Texas high school graduates in open liberal arts and science majors."
        });
      } else {
        warnings.push("Texas Top-5% Statutory Rule guarantees UT Austin campus admission, while competitive first-choice review still governs Computer Science, Cockrell Engineering, and McCombs Business.");
      }
    }

    let logOdds = logit(effBaseRate);
    if (hasTexasAutoAdmit && hasRestrictedMajorGate) {
      logOdds += 0.25;
      factors.push({
        label: "Texas Top-5% Class Rank",
        impact: "+0.25 log-odds",
        detail: "Campus admission guaranteed by Texas statute; direct entry to this capped major remains holistically competitive."
      });
    }

    // 3. Application Round Adjustment (Judgment J3 + Judgment J8 UChicago ED0/SSEN)
    const isUChicago = uid === "144050";
    let uchicagoSsenGuidance = isUChicago ? UCHICAGO_SSEN_GUIDANCE : null;

    if (isUChicago) {
      if (profile.round === "ED0_SSEN") {
        logOdds += 0.88;
        factors.push({
          label: "UChicago ED0 / SSEN (Binding Summer Alumni Round)",
          impact: "+141% odds (~3.6x vs RD)",
          detail: "Binding Sept 1-Oct 15 round for UChicago Pre-College Summer Session alumni; 3-week rolling decision & written release before Nov 1 if deferred (Judgment J8, unscored confidence 68%-82%)."
        });
      } else if (profile.round === "ED") {
        logOdds += 0.56;
        factors.push({
          label: "UChicago Binding Early Decision (ED I / ED II)",
          impact: "+75% odds (~2.6x vs RD)",
          detail: "UChicago fills a large majority of seats via binding rounds (ED0/SSEN, ED I, ED II); unhooked discount applied (Judgment J3 & J8)."
        });
      } else if (profile.round === "EA") {
        logOdds -= 0.12;
        factors.push({
          label: "UChicago Non-Binding Early Action (EA)",
          impact: "-0.12 vs campus avg (+32% vs RD)",
          detail: "UChicago defers a high share of unhooked EA applicants while reserving strongest early lift for binding ED0/SSEN, ED I, and ED II."
        });
      } else {
        logOdds -= 0.40;
        factors.push({
          label: "UChicago Regular Decision Compression",
          impact: "-0.40 log-odds",
          detail: "Verified ~2.2% RD admit rate (65.5% waitlisted and 25.9% rejected in surveyed RD cohorts) after binding SSEN, ED I, and ED II cohorts."
        });
      }
    } else {
      const earlyType = String(school.early_type || "");
      const effRound = profile.round === "ED0_SSEN"
        ? (earlyType.includes("ED") ? "ED" : ((earlyType.includes("EA") || earlyType.includes("CEA")) ? "EA" : "RD"))
        : profile.round;

      if (profile.round === "ED0_SSEN" && (earlyType === "SCEA" || earlyType === "REA") && !school.is_public) {
        warnings.push(`Single-Choice / Restrictive Early Action Caution: Confirm directly with ${school.name} admissions whether an earlier October private UChicago SSEN filing restricts November 1 ${earlyType} eligibility.`);
      }

      if (effRound === "ED" && earlyType.includes("ED")) {
        let edBoost = 0.46; // ~1.58x odds multiplier for unhooked ED
        if (school.early_rate && school.rd_rate && school.rd_rate > 0) {
          const rawLogRatio = logit(school.early_rate) - logit(school.rd_rate);
          edBoost = clamp(rawLogRatio * 0.42, 0.28, 0.65);
        }
        logOdds += edBoost;
        factors.push({
          label: profile.round === "ED0_SSEN" ? "Binding Early Decision (If Released from Oct SSEN)" : "Binding Early Decision Round",
          impact: `+${Math.round((Math.exp(edBoost) - 1) * 100)}% odds`,
          detail: profile.round === "ED0_SSEN"
            ? "Contingent on written October release from UChicago SSEN before Nov 1 ED I (or ED II); applies hook-discounted CDS ED lift."
            : "Applies hook-discounted CDS Early Decision lift (Judgment J3: raw ED rates include athletes and legacies)."
        });
      } else if (effRound === "EA" && (earlyType.includes("EA") || earlyType.includes("CEA"))) {
        logOdds += 0.12;
        factors.push({ label: "Early Action Round", impact: "+13% odds", detail: "Modest non-binding early round lift." });
      } else if (effRound === "RD" && school.early_rate && school.rd_rate && earlyType.includes("ED")) {
        const rdTightening = clamp((logit(school.rd_rate) - logit(school.admit_rate)) * 0.55, -0.35, -0.05);
        logOdds += rdTightening;
      }
    }

    // 4. Academic Grades & Rigor Comparison
    const targetGpa = school.hs_gpa_avg ? Math.min(3.98, Number(school.hs_gpa_avg)) : (effBaseRate < 0.12 ? 3.95 : (effBaseRate < 0.30 ? 3.86 : 3.70));
    const gpaDiff = profile.gpa4 - targetGpa;
    let gpaDelta = 0;
    if (gpaDiff >= 0) {
      gpaDelta = clamp(gpaDiff * 2.8, 0, 0.35);
    } else {
      // Below median GPA hurts sharply at selective colleges
      const slope = effBaseRate < 0.15 ? 6.2 : 4.5;
      gpaDelta = clamp(gpaDiff * slope, -2.2, 0);
    }
    // Course rigor & class rank adjustment
    const expectedRigor = effBaseRate < 0.15 ? 9 : (effBaseRate < 0.35 ? 6 : 4);
    const rigorDelta = clamp((profile.apIbCount - expectedRigor) * 0.035, -0.35, 0.20);
    let rankDelta = 0;
    if (!hasTexasAutoAdmit) {
      if (profile.classRankBand === "top_1") rankDelta = 0.10;
      else if (profile.classRankBand === "top_5") rankDelta = 0.05;
      else if (profile.classRankBand === "top_25" && effBaseRate < 0.20) rankDelta = -0.12;
    }
    const totalAcadDelta = gpaDelta + rigorDelta + rankDelta;
    logOdds += totalAcadDelta;
    const rankTxt = profile.classRankBand && profile.classRankBand !== "unranked" ? `, class rank ${profile.classRankBand.replace("_", " ")}` : "";
    factors.push({
      label: "Transcript Grades & Rigor",
      impact: `${totalAcadDelta >= 0 ? "+" : ""}${totalAcadDelta.toFixed(2)} log-odds`,
      detail: `${profile.gpaBasis}; rigor index ${profile.apIbCount} advanced course units${rankTxt} vs ~${targetGpa.toFixed(2)} target 4.0-equivalent.`
    });

    // 4b. Subject-Prerequisite & Major Readiness Check (Judgment J7)
    const prereqEval = evaluateSchoolSubjectGates(school, uid, effBaseRate, fieldMeta, profile, catalog);
    if (prereqEval.hardIneligible) {
      return {
        unitid: uid,
        school,
        fieldRank,
        fieldScore,
        resScore,
        selScore,
        grads2yr,
        phd2yr,
        fieldEarn,
        reportedCips,
        eligible: false,
        ineligibleReason: prereqEval.ineligibleReason,
        prob: 0.005,
        low80: 0.0,
        high80: 0.02,
        category: "Ineligible (Missing Prerequisite)",
        isBackup: false,
        hasPrereqDisqualification: true,
        backupVerdict: `Disqualified: ${prereqEval.ineligibleReason}`,
        factors: [],
        warnings: [...warnings, ...prereqEval.warnings],
        matchedPeers: []
      };
    }
    if (prereqEval.warnings.length) {
      prereqEval.warnings.forEach((w) => {
        if (!warnings.includes(w)) warnings.push(w);
      });
    }
    logOdds += prereqEval.delta;
    if (Math.abs(prereqEval.delta) >= 0.04 || prereqEval.notes.length) {
      factors.push({
        label: "Major & Institutional Subject Prerequisites",
        impact: `${prereqEval.delta >= 0 ? "+" : ""}${prereqEval.delta.toFixed(2)} log-odds`,
        detail: prereqEval.notes.join(" ") || "Meets expected secondary subject preparation for this field."
      });
    }
    // 5. Standardized Test Score Comparison (respecting permanent Test-Blind institutions!)
    let testDelta = 0;
    if (school.test_policy === "test_blind") {
      factors.push({
        label: "Test-Blind Policy",
        impact: "0.00 (Ignored)",
        detail: `${school.name} is permanently Test-Blind; SAT and ACT scores are never viewed by readers.`
      });
    } else if (profile.testOptional) {
      // Applying test-optional to a test-optional <15% college carries a mild disadvantage relative to high-scoring submitters
      testDelta = effBaseRate < 0.15 ? -0.24 : (effBaseRate < 0.35 ? -0.10 : 0.0);
      if (testDelta < 0) {
        factors.push({
          label: "Test-Optional Submission",
          impact: `${testDelta.toFixed(2)} log-odds`,
          detail: "Selective test-optional pools lean heavily toward high-score submitters when no test score is provided."
        });
      }
    } else if (profile.satEq) {
      let s25 = school.sat_25 || 1220;
      let s50 = school.sat_50 || 1290;
      let s75 = school.sat_75 || 1360;
      if (hasRestrictedMajorGate && school.admit_rate > 0.20 && effBaseRate < 0.16) {
        // Direct-admit CS/Engineering pools at public flagships carry higher score bands than campus overall
        s25 = Math.min(1510, s25 + 60);
        s50 = Math.min(1545, s50 + 55);
        s75 = Math.min(1580, s75 + 40);
      }
      if (profile.satEq >= s75) {
        testDelta = clamp(0.18 + (profile.satEq - s75) * 0.003, 0.18, 0.34);
      } else if (profile.satEq >= s50) {
        testDelta = 0.05 + ((profile.satEq - s50) / Math.max(15, s75 - s50)) * 0.13;
      } else if (profile.satEq >= s25) {
        testDelta = -0.35 + ((profile.satEq - s25) / Math.max(15, s50 - s25)) * 0.40;
      } else {
        testDelta = clamp(-0.35 - ((s25 - profile.satEq) / 60.0) * 0.65, -2.3, -0.35);
      }
      logOdds += testDelta;
      factors.push({
        label: "Standardized Testing",
        impact: `${testDelta >= 0 ? "+" : ""}${testDelta.toFixed(2)} log-odds`,
        detail: `${profile.testBasis} compared against ${s25}-${s75} middle-50% range.`
      });
    }

    // 6. Standout Distinctions (up to 3) & Unified 6-Unit Holistic Portfolio (Strictly Monotonic)
    const selectiveWeight = effBaseRate < 0.20 ? 1.0 : (effBaseRate < 0.40 ? 0.55 : 0.25);
    const distList = profile.distinctionsEval || assessDistinctionList({});
    const holPort = profile.holisticEval || summarizeHolisticUnits({}, "structured", "");

    // Centered unseeded baseline (-0.36 * selectiveWeight when 0 distinctions and 0 holistic portfolio units are entered)
    const baselineHolisticOffset = -0.36 * selectiveWeight;
    const distinctionLogDelta = distList.combinedLift * selectiveWeight;
    const portfolioLogDelta = holPort.dampedLift * selectiveWeight;
    const holisticDelta = baselineHolisticOffset + distinctionLogDelta + portfolioLogDelta;

    logOdds += holisticDelta;

    if (distList.count > 0) {
      const slotSummaries = distList.activeSlots.map((s, idx) => `#${idx + 1} ${s.title || s.domainLabel} (${s.tierLabel})`).join("; ");
      factors.push({
        label: `Standout Distinctions (${distList.count}/3)`,
        impact: `+${distinctionLogDelta.toFixed(2)} log-odds`,
        detail: `${slotSummaries}${distList.count > 1 ? " with diminishing marginal weights (1.0 / 0.50 / 0.28)" : ""}.`
      });
    }
    if (holPort.activeCount > 0) {
      const unitTxt = holPort.activeSummaries.map((u) => `${u.shortLabel} (${u.levelShort})`).join(", ");
      factors.push({
        label: `Holistic Portfolio (${holPort.activeCount}/6 units)`,
        impact: `+${portfolioLogDelta.toFixed(2)} log-odds`,
        detail: `${unitTxt}; offset from ${baselineHolisticOffset.toFixed(2)} unseeded baseline.`
      });
    } else if (distList.count === 0 && Math.abs(holisticDelta) >= 0.03) {
      factors.push({
        label: "Holistic Portfolio & Distinctions",
        impact: `${holisticDelta.toFixed(2)} log-odds`,
        detail: "0 distinctions and 0 holistic portfolio units entered yet (add distinctions or portfolio units to calibrate upward)."
      });
    }

    // 7. Hooks, Citizenship & Financial-Aid Policy
    let hookDelta = 0;
    if (profile.athlete) {
      hookDelta += effBaseRate < 0.15 ? 2.10 : 1.40;
      factors.push({ label: "Recruited Varsity Athlete", impact: "+Major Hook", detail: "Coach-supported athletic recruitment substantially elevates admission probability." });
    }
    if (profile.legacy && !school.is_public && !NO_LEGACY_UNITIDS.has(uid)) {
      const matchesNamedLegacy = !profile.legacySchoolQuery || school.name.toLowerCase().includes(profile.legacySchoolQuery);
      if (matchesNamedLegacy) {
        hookDelta += 0.58;
        factors.push({ label: "Alumni Legacy", impact: "+0.58 log-odds", detail: "Considerable CDS C7 alumni relation lift (applied only at eligible private institutions)." });
      }
    }
    if (profile.firstGen) {
      hookDelta += 0.22;
      factors.push({ label: "First-Generation College Student", impact: "+0.22 log-odds", detail: "Positive holistic context factor in CDS Section C7." });
    }
    if (profile.facultyChild) {
      hookDelta += 0.65;
    }
    if (profile.questbridge && !school.is_public && effBaseRate < 0.20) {
      hookDelta += 0.28;
    }
    logOdds += hookDelta;

    let intlAidPenalty = false;
    if (profile.citizenship === "international") {
      if (profile.needsAid && !school.intl_need_blind) {
        intlAidPenalty = true;
        const pen = school.is_public ? -0.45 : -0.85;
        logOdds += pen;
        const msg = school.is_public
          ? "U.S. public university: offers near-zero institutional need-based financial aid to non-U.S. international students."
          : "Need-Aware for international citizens: requesting institutional grant aid significantly lowers admit rates.";
        warnings.push(msg);
        factors.push({ label: "International Need-Aware Policy", impact: `${pen.toFixed(2)} log-odds`, detail: msg });
      } else if (!school.intl_need_blind && effBaseRate < 0.15) {
        logOdds -= 0.22;
      }
    }

    // Yield protection / demonstrated-interest RD tightening (independent of SAT/GPA thresholds so higher stats never lower odds)
    if (school.yield_sensitive_rd && profile.round === "RD" && school.admit_rate >= 0.08) {
      logOdds -= 0.20;
      warnings.push("Demonstrated Interest / Yield Sensitivity: Regular Decision applicants without early commitment or documented engagement face elevated waitlist rates.");
    }

    // 8. Trait-Invariant School-Pool Calibration & Closest-Peer Display (Eliminates top-5 activity-tag cliff drops)
    const allPeers = (crowdsourced && Array.isArray(crowdsourced.peers)) ? crowdsourced.peers : [];
    const matchedPeers = findSimilarPeers(profile, fieldMeta, school.name, allPeers, 5, school.test_policy === "test_blind");

    // Pool anchor weights all graded outcomes at this university strictly by major cluster & citizenship/hook pool (never by traits, GPA, or SAT)
    let poolWeightSum = 0;
    let poolAcceptWeight = 0;
    const uIntl = profile.citizenship === "international";
    const userClusters = (fieldMeta && Array.isArray(fieldMeta.subFields) && fieldMeta.subFields.length)
      ? Array.from(new Set(fieldMeta.subFields.map((sf) => classifyMajorCluster(sf.title, sf.cip2, sf.code))))
      : [classifyMajorCluster(fieldMeta ? fieldMeta.title : profile.majorKeywords, fieldMeta ? fieldMeta.cip2 : "", profile.fieldCode)];

    for (let pi = 0; pi < allPeers.length; pi++) {
      const pr = allPeers[pi];
      if (!pr || !Array.isArray(pr.decisions)) continue;
      let sOut = null;
      for (let di = 0; di < pr.decisions.length; di++) {
        if (pr.decisions[di].school === school.name) {
          sOut = pr.decisions[di].outcome;
          break;
        }
      }
      if (!sOut) continue;
      const pst = pr.stats || {};
      const pHooks = new Set((pst.hooks || []).map((h) => String(h).toLowerCase()));
      const pAth = pHooks.has("athlete") || pHooks.has("recruited_athlete");
      if (Boolean(profile.athlete) !== pAth) continue;
      const citMatch = (uIntl === Boolean(pst.intl)) ? 1.0 : 0.25;
      const pClust = classifyMajorCluster(pr.major, "", "");
      const majMatch = userClusters.includes("undecided")
        ? 0.85
        : (userClusters.includes(pClust) ? 1.0 : (userClusters.some((uc) => ALLIED_DISCIPLINE_CLUSTERS[uc] && ALLIED_DISCIPLERS_SAFE(uc, pClust)) ? 0.65 : 0.30));
      const w = (pr.conf || 0.5) * citMatch * majMatch;
      poolWeightSum += w;
      if (sOut === "accepted") poolAcceptWeight += w;
    }

    if (poolWeightSum >= 4.0) {
      const priorStrength = 20.0;
      const poolEmpRate = clamp((poolAcceptWeight + priorStrength * effBaseRate) / (poolWeightSum + priorStrength), 0.008, 0.96);
      const poolShift = clamp(logit(poolEmpRate) - logit(effBaseRate), -0.18, 0.18);
      const blendAlpha = clamp(poolWeightSum / (poolWeightSum + 40.0), 0.0, 0.12);
      logOdds += blendAlpha * poolShift;
    }

    // Cap unhooked max probability at sub-10% hyper-selective schools
    let pointProb = invLogit(logOdds);
    if (!profile.athlete && isUChicago) {
      const uchCap = profile.round === "ED0_SSEN" ? 0.46 : (profile.round === "ED" ? 0.40 : (profile.round === "EA" ? 0.26 : 0.22));
      pointProb = Math.min(pointProb, uchCap);
    } else if (!profile.athlete && effBaseRate <= 0.065) {
      const isBinding = profile.round === "ED" || (profile.round === "ED0_SSEN" && String(school.early_type || "").includes("ED"));
      pointProb = Math.min(pointProb, isBinding ? 0.42 : 0.28);
    } else if (!profile.athlete && effBaseRate <= 0.12) {
      const isBinding = profile.round === "ED" || (profile.round === "ED0_SSEN" && String(school.early_type || "").includes("ED"));
      pointProb = Math.min(pointProb, isBinding ? 0.54 : 0.40);
    }

    // Calibrated 80% Uncertainty Half-Width in Log-Odds (uses trait-invariant poolWeightSum so low80 is also strictly monotonic!)
    const peerDensityWidth = poolWeightSum < 1.5 ? 0.14 : (poolWeightSum < 5.0 ? 0.08 : 0.04);
    const seLogit = 0.44 + peerDensityWidth + (profile.testOptional ? 0.12 : 0.0) + (school.yield_sensitive_rd ? 0.12 : 0.0);
    const adjLogit = logit(pointProb);
    const low80 = invLogit(adjLogit - 1.2816 * seLogit);
    const high80 = invLogit(adjLogit + 1.2816 * seLogit);

    // 9. Explicit Backup Qualification & Disqualification Audit (Judgment J2)
    let isBackup = false;
    let backupVerdict = "";
    let category = "";

    const affordableForIntl = !(profile.citizenship === "international" && profile.needsAid && school.is_public);

    if (prereqEval.disqualifyBackup) {
      isBackup = false;
      backupVerdict = `Disqualified as Backup (Missing Prerequisite): ${prereqEval.disqualifyReasons[0]} (Judgment J7).`;
    } else if (effBaseRate < 0.18) {
      isBackup = false;
      backupVerdict = hasRestrictedMajorGate
        ? `Disqualified as Backup: Restricted direct-admit major cap (${(effBaseRate * 100).toFixed(1)}%) makes ${school.name} highly selective despite its ${(school.admit_rate * 100).toFixed(1)}% campus-wide admit rate.`
        : `Disqualified as Backup: Verified effective admit rate (${(effBaseRate * 100).toFixed(1)}%) is below the 18% holistic-lottery floor (Judgment J2).`;
    } else if (!affordableForIntl) {
      isBackup = false;
      backupVerdict = `Disqualified as Financial Backup: Although academically accessible, ${school.name} is a U.S. public university that provides almost zero institutional need-based grant aid to international non-citizens.`;
    } else if (pointProb >= 0.52 && low80 >= 0.38) {
      isBackup = true;
      backupVerdict = `Qualifies as Realistic Field Backup${prereqEval.conditionalBackupNote} (#${fieldRank} in field): ${(effBaseRate * 100).toFixed(1)}% effective baseline admit rate, and your academic profile puts your estimated chance at ${(pointProb * 100).toFixed(0)}% (computed 80% interval: ${(low80 * 100).toFixed(0)}%-${(high80 * 100).toFixed(0)}%).`;
    } else {
      isBackup = false;
      backupVerdict = `Not Yet a Backup for This Profile: Effective baseline rate is ${(effBaseRate * 100).toFixed(1)}%, and your current profile yields ${(pointProb * 100).toFixed(0)}% (80% interval: ${(low80 * 100).toFixed(0)}%-${(high80 * 100).toFixed(0)}%), placing it in the Target/Reach range rather than a >=52% backup.`;
    }

    if (isBackup && pointProb >= 0.75 && low80 >= 0.58 && effBaseRate >= 0.28) {
      category = "Strong Safety Backup";
    } else if (isBackup) {
      category = "Realistic Backup";
    } else if (pointProb >= 0.38) {
      category = "Target / Match";
    } else if (pointProb >= 0.18) {
      category = "High Target / Reach";
    } else if (pointProb >= 0.08) {
      category = "Reach";
    } else {
      category = "High Reach";
    }

    return {
      unitid: uid,
      school,
      fieldRank,
      fieldScore,
      resScore,
      selScore,
      resrcScore,
      earnScore,
      grads2yr,
      phd2yr,
      fieldEarn,
      reportedCips,
      eligible: true,
      effBaseRate,
      baseSourceNote,
      hasRestrictedMajorGate,
      hasPrereqDisqualification: Boolean(prereqEval.disqualifyBackup),
      prob: pointProb,
      low80,
      high80,
      intervalBasis: `computed 80% interval from Tier 1 CDS/IPEDS baseline + ${matchedPeers.length} confidence-weighted peers`,
      category,
      isBackup,
      backupVerdict,
      factors,
      warnings,
      matchedPeers,
      uchicagoSsenGuidance
    };
  }

  function ALLIED_DISCIPLERS_SAFE(uc, pClust) {
    return Boolean(ALLIED_DISCIPLINE_CLUSTERS[uc] && ALLIED_DISCIPLINE_CLUSTERS[uc].has(pClust));
  }

  function combineMultiFieldPrereqReadiness(subFields, profile, catalog) {
    const reqSet = new Set();
    const recSet = new Set();
    let hasAdvEdge = false;
    subFields.forEach((sf) => {
      const shortNm = sf.title.split("(")[0].trim();
      const pr = evaluateFieldPrereqReadiness(sf, profile, catalog);
      if (pr.hasAdvCalcEdge) hasAdvEdge = true;
      pr.missingRequired.forEach((item) => reqSet.add(`${item} [for ${shortNm}]`));
      pr.missingRecommended.forEach((item) => recSet.add(`${item} [for ${shortNm}]`));
    });
    const missingRequired = Array.from(reqSet);
    const missingRecommended = Array.from(recSet);
    let status = "ready";
    if (missingRequired.length > 0) status = "deficit";
    else if (missingRecommended.length > 0) status = "caution";
    const shortList = subFields.map((sf) => sf.title.split("(")[0].trim()).join(", ");
    return {
      archetype: {
        id: "multi_field_combined",
        label: `Combined Readiness Across ${subFields.length} Selected Fields`,
        summary: `Checks high school coursework across all ${subFields.length} candidate fields (${shortList}) so none of your options are closed off.`,
        trap_note: "To keep all candidate majors genuinely open as backups, complete the strictest math, science, and supplement floor among your selected fields."
      },
      status,
      missingRequired,
      missingRecommended,
      hasAdvCalcEdge: hasAdvEdge
    };
  }

  function rankMultiFieldForProfile(catalog, crowdsourced, profile, subFields) {
    const nw = profile.rankingWeights;
    const nTotal = subFields.length;
    const byUid = new Map();

    subFields.forEach((sf) => {
      const reweighted = reweightProgramRows(sf.programs, nw, catalog.schools);
      reweighted.forEach((row) => {
        const uid = row[0];
        if (!catalog.schools[uid]) return;
        if (!byUid.has(uid)) {
          byUid.set(uid, { uid, entries: [] });
        }
        byUid.get(uid).entries.push({ fieldMeta: sf, row });
      });
    });

    const compositeCandidates = [];
    byUid.forEach((info, uid) => {
      const k = info.entries.length;
      const meanOf = (idx, fallbackIdx) =>
        info.entries.reduce((acc, e) => acc + Number(e.row[idx] !== undefined && e.row[idx] !== null ? e.row[idx] : e.row[fallbackIdx]), 0) / k;
      const resAvg = Number(meanOf(3, 2).toFixed(1));
      const selAvg = Number(meanOf(4, 2).toFixed(1));
      const resrcAvg = Number(meanOf(9, 2).toFixed(1));
      const earnAvg = Number(meanOf(10, 2).toFixed(1));
      const gradsSum = info.entries.reduce((acc, e) => acc + Number(e.row[5] || 0), 0);
      const phdSum = info.entries.reduce((acc, e) => acc + Number(e.row[6] || 0), 0);
      const earnVals = info.entries.map((e) => e.row[7]).filter((v) => v !== null && v !== undefined);
      const earnMed = earnVals.length ? Math.round(earnVals.reduce((a, b) => a + Number(b), 0) / earnVals.length) : null;
      const cipsJoined = Array.from(new Set(info.entries.map((e) => e.row[8]).filter(Boolean))).join(",");

      const synthRow = [uid, 0, 0, resAvg, selAvg, gradsSum, phdSum, earnMed, cipsJoined, resrcAvg, earnAvg];
      const rawComp = computeWeightedFieldScore(synthRow, nw);
      // Gentle breadth penalty when a university is missing one or more of the applicant's N candidate fields
      const coveragePenalty = 4.5 * (1 - k / nTotal);
      const adjComp = Number(Math.max(10, rawComp - coveragePenalty).toFixed(1));
      synthRow[2] = adjComp;
      compositeCandidates.push({
        uid,
        synthRow,
        entries: info.entries,
        offeredCount: k,
        admitRate: catalog.schools[uid].admit_rate || 0.5
      });
    });

    compositeCandidates.sort((a, b) => (b.synthRow[2] - a.synthRow[2]) || (b.offeredCount - a.offeredCount) || (a.admitRate - b.admitRate));

    const shortTitles = subFields.map((sf) => sf.title.split("(")[0].trim());
    const synthFieldMeta = {
      code: "MULTI_EXPLORE",
      title: `Exploring ${nTotal} Fields: ${shortTitles.slice(0, 3).join(" / ")}${nTotal > 3 ? " +" + (nTotal - 3) : ""}`,
      family: "Multi-Field Exploration",
      is_group: true,
      cips: Array.from(new Set(subFields.flatMap((sf) => sf.cips || []))),
      cip2: subFields[0].cip2,
      subFields,
      total_us_colleges_offering: compositeCandidates.length,
      total_2yr_bachelors: subFields.reduce((acc, sf) => acc + Number(sf.total_2yr_bachelors || 0), 0),
      median_field_earnings: Math.round(
        subFields.reduce((acc, sf) => acc + Number(sf.median_field_earnings || 70000), 0) / nTotal
      ),
      note: `Combines rankings, prerequisites, and major-cap checks across your ${nTotal} candidate fields (${shortTitles.join(", ")}).`,
      excluded_notable: [],
      notable_non_offering: []
    };

    // Determine whether enough schools offer all N fields to require full N/N coverage for top backups
    const fullCoverageCount = compositeCandidates.filter((c) => c.offeredCount === nTotal && (catalog.schools[c.uid].admit_rate || 0) >= 0.25).length;
    const minBackupCoverage = fullCoverageCount >= 3 ? nTotal : Math.max(1, nTotal - 1);
    const totalOfferingAll = compositeCandidates.filter((c) => c.offeredCount === nTotal).length;
    const evalPoolSize = Math.min(78, compositeCandidates.length);
    const evalOfferingAll = compositeCandidates.slice(0, evalPoolSize).filter((c) => c.offeredCount === nTotal).length;

    synthFieldMeta.multiSelectionExplain = {
      selectedCount: nTotal,
      selectedTitles: shortTitles,
      totalCollegesAny: compositeCandidates.length,
      totalCollegesAll: totalOfferingAll,
      evaluatedPoolSize: evalPoolSize,
      evaluatedOfferingAll: evalOfferingAll,
      missingFieldPenaltyMax: 4.5,
      minBackupCoverage,
      rulesSummary: [
        `Candidate Pool: Ranks the top ${evalPoolSize} composite campuses out of ${compositeCandidates.length} U.S. universities offering at least 1 of your ${nTotal} majors (${evalOfferingAll} in this top pool offer all ${nTotal}/${nTotal}).`,
        `Combined Field Score: Averages your weighted 0-100 pillars (Research, Caliber, Resources, 5-Yr Pay) across offered majors, subtracting 4.5 * (missing / ${nTotal}) points when a campus lacks one of your majors.`,
        `Admission Chance & Range: Scores each offered major separately (enforcing direct-admit caps like CS or Business per major) and displays the mean chance alongside your per-major min-to-max range.`,
        `Strictest-Major Backup Gate: A school qualifies as a Multi-Field Backup only if it offers ${minBackupCoverage}/${nTotal} majors AND every offered major clears >=52% probability and prerequisite gates. Mixed safe/capped campuses move to Targets & Trap Audit.`
      ]
    };

    const evaluated = compositeCandidates.slice(0, 78).map((cand, idx) => {
      const rank = idx + 1;
      cand.synthRow[1] = rank;
      const sch = catalog.schools[cand.uid];
      const perFieldEvals = cand.entries.map((e) => {
        const ev = evaluateSchoolForProfile(sch, e.row, e.fieldMeta, profile, crowdsourced, catalog);
        return {
          code: e.fieldMeta.code,
          shortTitle: e.fieldMeta.title.split("(")[0].trim(),
          ev
        };
      });

      const eligList = perFieldEvals.filter((x) => x.ev.eligible);
      const anyEligible = eligList.length > 0;
      const allOfferedEligible = eligList.length === perFieldEvals.length;
      const meanProb = anyEligible
        ? perFieldEvals.reduce((acc, x) => acc + (x.ev.eligible ? x.ev.prob : 0), 0) / perFieldEvals.length
        : 0;
      const minProb = anyEligible ? Math.min(...perFieldEvals.map((x) => (x.ev.eligible ? x.ev.prob : 0))) : 0;
      const maxProb = anyEligible ? Math.max(...perFieldEvals.map((x) => (x.ev.eligible ? x.ev.prob : 0))) : 0;
      const low80 = anyEligible ? Math.min(...eligList.map((x) => x.ev.low80)) : 0;
      const high80 = anyEligible ? Math.max(...eligList.map((x) => x.ev.high80)) : 0;
      const minBaseRate = Math.min(...perFieldEvals.map((x) => x.ev.effBaseRate || sch.admit_rate));
      const anyCap = perFieldEvals.some((x) => x.ev.hasRestrictedMajorGate);
      const anyPrereqDisq = perFieldEvals.some((x) => x.ev.hasPrereqDisqualification);
      const allOfferedBackups = allOfferedEligible && perFieldEvals.every((x) => x.ev.isBackup);
      const someOfferedBackups = perFieldEvals.some((x) => x.ev.isBackup);

      const offeredNames = perFieldEvals.map((x) => x.shortTitle);
      const missingNames = shortTitles.filter((nm) => !offeredNames.includes(nm));

      let isBackup = false;
      let backupVerdict = "";
      if (allOfferedBackups && cand.offeredCount >= minBackupCoverage) {
        isBackup = true;
        const covNote = cand.offeredCount === nTotal
          ? `across all ${nTotal}/${nTotal} selected fields`
          : `across ${cand.offeredCount}/${nTotal} offered fields (does not offer ${missingNames.join(", ")})`;
        backupVerdict = `Qualifies as Multi-Field Realistic Backup (#${rank}) ${covNote}: estimated ${(meanProb * 100).toFixed(0)}% average chance (field range ${(minProb * 100).toFixed(0)}%-${(maxProb * 100).toFixed(0)}%).`;
      } else if (someOfferedBackups && !allOfferedBackups) {
        const passNames = perFieldEvals.filter((x) => x.ev.isBackup).map((x) => `${x.shortTitle} (${Math.round(x.ev.prob * 100)}%)`).join(", ");
        const failNames = perFieldEvals.filter((x) => !x.ev.isBackup).map((x) => `${x.shortTitle} (${x.ev.eligible ? Math.round(x.ev.prob * 100) + "%" : "Ineligible"})`).join(", ");
        backupVerdict = `Partial Multi-Field Coverage: Qualifies as a backup in ${passNames}, while ${failNames} is capped or below backup threshold.`;
      } else if (allOfferedBackups && cand.offeredCount < minBackupCoverage) {
        backupVerdict = `Offers only ${cand.offeredCount} of your ${nTotal} candidate fields (${offeredNames.join(", ")}; missing ${missingNames.join(", ")}).`;
      } else {
        backupVerdict = perFieldEvals[0].ev.backupVerdict;
      }

      let category = "High Reach";
      if (!anyEligible) {
        category = perFieldEvals[0].ev.category;
      } else if (isBackup && meanProb >= 0.75 && low80 >= 0.58 && minBaseRate >= 0.28) {
        category = "Strong Safety Backup";
      } else if (isBackup) {
        category = "Realistic Backup";
      } else if (meanProb >= 0.38) {
        category = "Target / Match";
      } else if (meanProb >= 0.18) {
        category = "High Target / Reach";
      } else if (meanProb >= 0.08) {
        category = "Reach";
      }

      const leadEv = perFieldEvals[0].ev;
      const mergedWarnings = Array.from(new Set(perFieldEvals.flatMap((x) => x.ev.warnings || [])));
      if (missingNames.length) {
        mergedWarnings.unshift(`Offers ${cand.offeredCount} of ${nTotal} selected fields (no separate federal filing in this top pool for: ${missingNames.join(", ")}).`);
      }

      const matchedPeers = findSimilarPeers(profile, synthFieldMeta, sch.name, crowdsourced ? crowdsourced.peers : [], 5, sch.test_policy === "test_blind");

      return {
        ...leadEv,
        unitid: cand.uid,
        school: sch,
        fieldRank: rank,
        fieldScore: cand.synthRow[2],
        resScore: cand.synthRow[3],
        selScore: cand.synthRow[4],
        resrcScore: cand.synthRow[9],
        earnScore: cand.synthRow[10],
        grads2yr: cand.synthRow[5],
        phd2yr: cand.synthRow[6],
        fieldEarn: cand.synthRow[7],
        reportedCips: cand.synthRow[8],
        eligible: anyEligible,
        effBaseRate: minBaseRate,
        hasRestrictedMajorGate: anyCap,
        hasPrereqDisqualification: anyPrereqDisq,
        prob: meanProb,
        minFieldProb: minProb,
        maxFieldProb: maxProb,
        offeredFieldCount: cand.offeredCount,
        totalSelectedFields: nTotal,
        perFieldBreakdown: perFieldEvals.map((x) => ({
          code: x.code,
          shortTitle: x.shortTitle,
          prob: x.ev.prob,
          eligible: x.ev.eligible,
          isBackup: x.ev.isBackup,
          hasCap: x.ev.hasRestrictedMajorGate
        })),
        low80,
        high80,
        category,
        isBackup,
        backupVerdict,
        warnings: mergedWarnings,
        matchedPeers,
        _synthRow: cand.synthRow
      };
    });

    const fieldPrereqReadiness = combineMultiFieldPrereqReadiness(subFields, profile, catalog);
    const top20 = evaluated.filter((e) => e.fieldRank <= 20);
    const top20ByChance = [...top20].sort((a, b) => (b.prob - a.prob) || (a.fieldRank - b.fieldRank));
    const qualifiedBackups = evaluated
      .filter((e) => e.eligible && e.isBackup)
      .sort((a, b) => (b.fieldScore - a.fieldScore) || (b.prob - a.prob));
    const trapDisqualified = evaluated
      .filter((e) => e.fieldRank <= 60 && !e.isBackup && (
        (e.hasRestrictedMajorGate && e.school.admit_rate >= 0.22) ||
        (e.fieldRank > 20 && (e.hasRestrictedMajorGate || e.hasPrereqDisqualification || e.school.admit_rate >= 0.22 || !e.eligible))
      ))
      .sort((a, b) => a.fieldRank - b.fieldRank);
    const targetsOutsideTop20 = evaluated
      .filter((e) => e.eligible && e.fieldRank > 20 && !e.isBackup && e.prob >= 0.22)
      .sort((a, b) => (b.fieldScore - a.fieldScore) || (b.prob - a.prob))
      .slice(0, 8);
    const globalPeers = findSimilarPeers(profile, synthFieldMeta, null, crowdsourced ? crowdsourced.peers : [], 12, false);

    return {
      profile,
      fieldMeta: synthFieldMeta,
      fieldPrereqReadiness,
      allEvaluated: evaluated,
      top20ByRank: top20,
      top20ByChance,
      qualifiedBackups: qualifiedBackups.slice(0, 12),
      targetsOutsideTop20,
      trapDisqualified: trapDisqualified.slice(0, 10),
      globalPeers
    };
  }

  function rankFieldForProfile(catalog, crowdsourced, rawProfile) {
    const profile = normalizeProfile(rawProfile);
    if (!catalog || !Array.isArray(catalog.fields) || !catalog.fields.length) return null;

    if (profile.fieldMode === "multi" && profile.candidateFieldCodes.length >= 2) {
      const subFields = profile.candidateFieldCodes
        .map((code) => catalog.fields.find((f) => f.code === code))
        .filter(Boolean);
      if (subFields.length >= 2) {
        return rankMultiFieldForProfile(catalog, crowdsourced, profile, subFields);
      }
    }

    const fieldMeta = catalog.fields.find((f) => f.code === profile.fieldCode) || catalog.fields[0];
    if (!fieldMeta) return null;

    const fieldPrereqReadiness = evaluateFieldPrereqReadiness(fieldMeta, profile, catalog);
    const reweightedRows = reweightProgramRows(fieldMeta.programs, profile.rankingWeights, catalog.schools);

    const evaluated = reweightedRows.map((row) => {
      const sch = catalog.schools[row[0]];
      return evaluateSchoolForProfile(sch, row, fieldMeta, profile, crowdsourced, catalog);
    });

    const top20 = evaluated.filter((e) => e.fieldRank <= 20);
    const top20ByChance = [...top20].sort((a, b) => (b.prob - a.prob) || (a.fieldRank - b.fieldRank));

    const qualifiedBackups = evaluated
      .filter((e) => e.eligible && e.isBackup)
      .sort((a, b) => (b.fieldScore - a.fieldScore) || (b.prob - a.prob));

    const trapDisqualified = evaluated
      .filter((e) => e.fieldRank <= 60 && !e.isBackup && (
        (e.hasRestrictedMajorGate && e.school.admit_rate >= 0.22) ||
        (e.fieldRank > 20 && (e.hasRestrictedMajorGate || e.hasPrereqDisqualification || e.school.admit_rate >= 0.22 || !e.eligible))
      ))
      .sort((a, b) => a.fieldRank - b.fieldRank);

    const targetsOutsideTop20 = evaluated
      .filter((e) => e.eligible && e.fieldRank > 20 && !e.isBackup && e.prob >= 0.22)
      .sort((a, b) => (b.fieldScore - a.fieldScore) || (b.prob - a.prob))
      .slice(0, 8);

    const globalPeers = findSimilarPeers(profile, fieldMeta, null, crowdsourced ? crowdsourced.peers : [], 12, false);

    return {
      profile,
      fieldMeta,
      fieldPrereqReadiness,
      allEvaluated: evaluated,
      top20ByRank: top20,
      top20ByChance,
      qualifiedBackups: qualifiedBackups.slice(0, 12),
      targetsOutsideTop20,
      trapDisqualified: trapDisqualified.slice(0, 10),
      globalPeers
    };
  }

  function buildMaxTranscriptPatch(rawProfile, targetGpa4) {
    const g = targetGpa4 || 4.0;
    return {
      curriculum: "us_4_0",
      gpaUw: g,
      apIbCount: Math.max(Number(rawProfile.apIbCount || 8), 12),
      classRankBand: rawProfile.classRankBand === "top_1" ? "top_1" : "top_5"
    };
  }

  function simulateWhatItTakes(uid, rawProfile, catalog, crowdsourced) {
    if (!catalog || !catalog.schools || !catalog.schools[uid]) return null;
    const school = catalog.schools[uid];
    const baseRun = rankFieldForProfile(catalog, crowdsourced, rawProfile || {});
    if (!baseRun) return null;

    const findSchoolEval = (runRes) => {
      if (!runRes || !Array.isArray(runRes.allEvaluated)) return null;
      return runRes.allEvaluated.find((x) => x.unitid === uid) || null;
    };

    let baseEv = findSchoolEval(baseRun);
    if (!baseEv) {
      const synthRow = [uid, 99, 75.0, 75.0, 75.0, 50, 0, null, baseRun.fieldMeta.cip2 || "00", 75.0, 75.0];
      baseEv = evaluateSchoolForProfile(school, synthRow, baseRun.fieldMeta, baseRun.profile, crowdsourced, catalog);
    }

    const evalPatch = (patch) => {
      const mergedRaw = { ...(rawProfile || {}), ...patch };
      const runRes = rankFieldForProfile(catalog, crowdsourced, mergedRaw);
      const found = findSchoolEval(runRes);
      if (found) return found;
      const synthRow = [uid, baseEv.fieldRank || 99, baseEv.fieldScore || 75.0, baseEv.resScore || 75.0, baseEv.selScore || 75.0, baseEv.grads2yr || 50, baseEv.phd2yr || 0, baseEv.fieldEarn || null, baseRun.fieldMeta.cip2 || "00", baseEv.resrcScore || 75.0, baseEv.earnScore || 75.0];
      return evaluateSchoolForProfile(school, synthRow, runRes.fieldMeta, runRes.profile, crowdsourced, catalog);
    };

    const p = baseRun.profile;
    const effBase = baseEv.effBaseRate !== undefined ? baseEv.effBaseRate : school.admit_rate;

    // Honest target threshold calibrated to institutional selectivity
    let targetProb = 0.52;
    let targetLabel = "Realistic Admission / Backup (>=52%)";
    let lotteryCeilingNote = "";
    if (effBase < 0.08) {
      targetProb = 0.22;
      targetLabel = "Strong Unhooked Contender (>=22%)";
      lotteryCeilingNote = `${school.name} has a ${(effBase * 100).toFixed(1)}% effective admit rate, so unhooked probabilities cap at 28% in Regular/Early Action and 42% in Binding Early Decision even with perfect grades, 1600 SAT, and national awards.`;
    } else if (effBase < 0.18) {
      targetProb = 0.38;
      targetLabel = "Competitive Target / Match (>=38%)";
      lotteryCeilingNote = `Because ${school.name}'s effective admit rate is ${(effBase * 100).toFixed(1)}% (below the 18% backup floor), moving levers turns it into a strong 38%+ Target/Match rather than a guaranteed safety.`;
    }

    const baseProb = baseEv.eligible ? baseEv.prob : 0;
    const levers = [];

    // 1. Step 1A: Application Round (including UChicago ED0 / SSEN Summer Alumni Round)
    const earlyType = String(school.early_type || "");
    const roundDisplayMap = {
      RD: "Regular Decision (RD)",
      EA: "Early Action (EA / REA / SCEA)",
      ED: "Binding Early Decision (ED I / ED II)",
      ED0_SSEN: uid === "144050" ? "UChicago ED0 / SSEN (Binding Sept 1-Oct 15)" : "UChicago ED0 / SSEN + ED Fallback"
    };
    if (uid === "144050") {
      if (p.round !== "ED0_SSEN") {
        const ssenPatch = { round: "ED0_SSEN" };
        const ssenEv = evalPatch(ssenPatch);
        const edEv = p.round !== "ED" ? evalPatch({ round: "ED" }) : baseEv;
        const edComparison = p.round !== "ED" ? ` (standard Binding ED I/II reaches ${((edEv.eligible ? edEv.prob : 0) * 100).toFixed(1)}%)` : "";
        levers.push({
          id: "round",
          stepNum: 1,
          wizardQuestion: "Step 1 · Application Round & UChicago ED0 / SSEN",
          currentValue: roundDisplayMap[p.round] || p.round,
          proposedMove: `Apply UChicago ED0 / SSEN via Pre-College Summer Session${edComparison}`,
          actionable: true,
          patch: ssenPatch,
          newProb: ssenEv.eligible ? ssenEv.prob : 0,
          newEligible: ssenEv.eligible,
          delta: (ssenEv.eligible ? ssenEv.prob : 0) - baseProb,
          note: "Requires completing a residential or online UChicago Summer Session course; Sept 1-Oct 15 window with 3-week pre-Nov-1 decision & written release if deferred. Select EA on Common App + sign SSEN form in UChicago portal."
        });
      } else {
        levers.push({
          id: "round",
          stepNum: 1,
          wizardQuestion: "Step 1 · Application Round & UChicago ED0 / SSEN",
          currentValue: "UChicago ED0 / SSEN (Binding Sept 1-Oct 15)",
          proposedMove: "Already in highest-lift UChicago ED0 / SSEN binding round",
          actionable: false,
          patch: null,
          newProb: baseProb,
          newEligible: baseEv.eligible,
          delta: 0,
          note: "Select Early Action on Common App + submit SSEN Interest Form in UChicago Account; polish essays early (rushed essays still get rejected in 12 days)."
        });
      }
    } else if (earlyType.includes("ED") && p.round !== "ED" && p.round !== "ED0_SSEN") {
      const edPatch = { round: "ED" };
      const edEv = evalPatch(edPatch);
      levers.push({
        id: "round",
        stepNum: 1,
        wizardQuestion: "Step 1 · Application Round",
        currentValue: roundDisplayMap[p.round] || p.round,
        proposedMove: "Apply Binding Early Decision (ED)",
        actionable: true,
        patch: edPatch,
        newProb: edEv.eligible ? edEv.prob : 0,
        newEligible: edEv.eligible,
        delta: (edEv.eligible ? edEv.prob : 0) - baseProb,
        note: "Commits to attend if admitted (applies hook-discounted CDS Early Decision lift)."
      });
    } else if ((earlyType.includes("EA") || earlyType.includes("CEA")) && p.round === "RD") {
      const eaPatch = { round: "EA" };
      const eaEv = evalPatch(eaPatch);
      levers.push({
        id: "round",
        stepNum: 1,
        wizardQuestion: "Step 1 · Application Round",
        currentValue: "Regular Decision (RD)",
        proposedMove: `Apply ${earlyType} Early Round`,
        actionable: true,
        patch: eaPatch,
        newProb: eaEv.eligible ? eaEv.prob : 0,
        newEligible: eaEv.eligible,
        delta: (eaEv.eligible ? eaEv.prob : 0) - baseProb,
        note: "Non-binding early round offers a modest odds lift over Regular Decision."
      });
    } else {
      levers.push({
        id: "round",
        stepNum: 1,
        wizardQuestion: "Step 1 · Application Round",
        currentValue: roundDisplayMap[p.round] || p.round,
        proposedMove: earlyType === "RD_ONLY" || !earlyType ? "Single Regular Decision pool only" : `Already using ${roundDisplayMap[p.round] || p.round}`,
        actionable: false,
        patch: null,
        newProb: baseProb,
        newEligible: baseEv.eligible,
        delta: 0,
        note: earlyType === "RD_ONLY" ? `${school.name} does not offer Early Action or Early Decision.` : "Already using optimal available round."
      });
    }

    // 2. Step 1B: Residency & Financial Aid
    if (p.citizenship === "international" && p.needsAid && !school.intl_need_blind) {
      const aidPatch = { needsAid: false };
      const aidEv = evalPatch(aidPatch);
      levers.push({
        id: "aid_residency",
        stepNum: 1,
        wizardQuestion: "Step 1 · Residency & Financial Aid",
        currentValue: "International · Requesting Need Aid",
        proposedMove: "Apply Without Need-Based Grant Aid (Full-Pay)",
        actionable: false,
        isStructuralContext: true,
        patch: aidPatch,
        newProb: aidEv.eligible ? aidEv.prob : 0,
        newEligible: aidEv.eligible,
        delta: (aidEv.eligible ? aidEv.prob : 0) - baseProb,
        note: school.is_public
          ? `${school.name} is a U.S. public university with near-zero institutional grant aid for non-U.S. citizens.`
          : `${school.name} is Need-Aware for international citizens; family budget is structural context.`
      });
    } else if (school.is_public && !(p.citizenship === "us_domestic" && p.homeState === school.state)) {
      const resPatch = { citizenship: "us_domestic", homeState: school.state };
      const resEv = evalPatch(resPatch);
      levers.push({
        id: "aid_residency",
        stepNum: 1,
        wizardQuestion: "Step 1 · Residency & Financial Aid",
        currentValue: p.citizenship === "international" ? "International Non-Resident" : `Out-of-State (${p.homeState || "U.S."})`,
        proposedMove: `In-State ${school.state} Statutory Residency (Context)`,
        actionable: false,
        isStructuralContext: true,
        patch: null,
        newProb: resEv.eligible ? resEv.prob : 0,
        newEligible: resEv.eligible,
        delta: (resEv.eligible ? resEv.prob : 0) - baseProb,
        note: `Structural residency comparison showing how ${school.state} resident seats affect public admit rates.`
      });
    } else {
      levers.push({
        id: "aid_residency",
        stepNum: 1,
        wizardQuestion: "Step 1 · Residency & Financial Aid",
        currentValue: `${p.citizenship === "international" ? "Intl (Need-Blind)" : (p.homeState ? "US (" + p.homeState + ")" : "U.S. Domestic")} · ${p.needsAid ? "Need Aid" : "No Aid"}`,
        proposedMove: "No need-aware or residency penalty active",
        actionable: false,
        patch: null,
        newProb: baseProb,
        newEligible: baseEv.eligible,
        delta: 0,
        note: "Your citizenship, residency, and financial aid selection incur zero penalty here."
      });
    }

    // 2b. Step 1C: Institutional Hooks Context (Relocated to Step 1 Residency & Round; never recommended as an actionable to-do)
    const canLegacy = !school.is_public && !NO_LEGACY_UNITIDS.has(uid) && !p.legacy;
    const legEv = canLegacy ? evalPatch({ hookLegacy: true, legacySchool: "" }) : null;
    const athEv = !p.athlete ? evalPatch({ hookAthlete: true }) : null;
    levers.push({
      id: "hooks_context",
      stepNum: 1,
      wizardQuestion: "Step 1 · Institutional Hooks (Structural Context)",
      currentValue: [p.athlete ? "Recruited Athlete" : "", p.legacy ? "Legacy" : "", p.firstGen ? "First-Gen" : "", p.questbridge ? "QuestBridge" : "", p.facultyChild ? "Faculty Child" : ""].filter(Boolean).join(", ") || "Unhooked",
      proposedMove: [
        legEv && legEv.eligible ? `Alumni Legacy: ${(legEv.prob * 100).toFixed(1)}%` : null,
        athEv && athEv.eligible ? `Recruited Varsity Athlete: ${(athEv.prob * 100).toFixed(1)}%` : null
      ].filter(Boolean).join(" · ") || "Active hooks already factored",
      actionable: false,
      isStructuralContext: true,
      patch: null,
      newProb: baseProb,
      newEligible: baseEv.eligible,
      delta: 0,
      note: school.gender_only && !baseEv.eligible
        ? (school.gender_note || `Single-gender charter (${school.gender_only} only).`)
        : "Shown strictly to explain hooked peer outcomes in Step 1; excluded from your actionable winning path."
    });

    // 3. Step 2: Intended Field / Restricted Direct-Admit Major Cap
    const shortFieldTitle = baseRun.fieldMeta.title.split("(")[0].trim();
    if (baseEv.hasRestrictedMajorGate && p.fieldCode !== "UNDECIDED") {
      const openMajorPatch = { fieldMode: "undecided", fieldCode: "UNDECIDED", candidateFieldCodes: [] };
      const openEv = evalPatch(openMajorPatch);
      levers.push({
        id: "field_cap",
        stepNum: 2,
        wizardQuestion: "Step 2 · Undergraduate Field / Major Cap",
        currentValue: `${shortFieldTitle} (${(effBase * 100).toFixed(1)}% direct-admit cap)`,
        proposedMove: "Apply to Uncapped Arts & Sciences / Exploratory Major",
        actionable: true,
        patch: openMajorPatch,
        newProb: openEv.eligible ? openEv.prob : 0,
        newEligible: openEv.eligible,
        delta: (openEv.eligible ? openEv.prob : 0) - baseProb,
        note: `Removes the ${(effBase * 100).toFixed(1)}% direct-admit major cap (campus rate ${(school.admit_rate * 100).toFixed(1)}%). Caution: transferring into the capped major later is restricted.`
      });
    } else {
      levers.push({
        id: "field_cap",
        stepNum: 2,
        wizardQuestion: "Step 2 · Undergraduate Field",
        currentValue: shortFieldTitle,
        proposedMove: "No separate direct-admit major cap at this university",
        actionable: false,
        patch: null,
        newProb: baseProb,
        newEligible: baseEv.eligible,
        delta: 0,
        note: `${school.name} evaluates this field at its standard institutional baseline.`
      });
    }

    // 4. Step 3A: High School Transcript Grades & Rigor
    if (p.gpa4 < 3.99 || p.apIbCount < 11 || (uid === "228778" && p.homeState === "TX" && p.classRankBand !== "top_5" && p.classRankBand !== "top_1")) {
      const acadPatch = buildMaxTranscriptPatch(rawProfile || {}, 4.0);
      const acadEv = evalPatch(acadPatch);
      // Check minimum 4.0-index if transcript improvement alone crosses targetProb
      let minGpaNeeded = null;
      if (acadEv.eligible && acadEv.prob >= targetProb && baseProb < targetProb) {
        for (let gStep = Math.max(3.50, Math.ceil(p.gpa4 * 20) / 20); gStep <= 4.001; gStep += 0.04) {
          const gRound = Number(Math.min(4.0, gStep).toFixed(2));
          const tryEv = evalPatch(buildMaxTranscriptPatch(rawProfile || {}, gRound));
          if (tryEv.eligible && tryEv.prob >= targetProb) {
            minGpaNeeded = gRound;
            break;
          }
        }
      }
      const moveLabel = minGpaNeeded && minGpaNeeded < 3.99
        ? `Raise Transcript Index to ${minGpaNeeded.toFixed(2)}+ / 4.00 & 12 Rigor Units`
        : (uid === "228778" && p.homeState === "TX" ? "Reach Top-5% Texas Class Rank & 4.00 Index" : "Raise Transcript Index to 3.98-4.00 & 12 Rigor Units");
      levers.push({
        id: "academics_gpa",
        stepNum: 3,
        wizardQuestion: "Step 3 · High School Transcript & Rigor",
        currentValue: `${p.gpa4.toFixed(2)} / 4.00 Index · ${p.apIbCount} rigor units`,
        proposedMove: moveLabel,
        actionable: true,
        patch: minGpaNeeded ? buildMaxTranscriptPatch(rawProfile || {}, minGpaNeeded) : acadPatch,
        newProb: acadEv.eligible ? acadEv.prob : 0,
        newEligible: acadEv.eligible,
        delta: (acadEv.eligible ? acadEv.prob : 0) - baseProb,
        note: "Equivalent to 3.98+ UW GPA, A*A*A A-Levels, 43+ IB, 95.5%+ Indian/Canadian boards, 1.1 Abitur, or 17/20 French Bac."
      });
    } else {
      levers.push({
        id: "academics_gpa",
        stepNum: 3,
        wizardQuestion: "Step 3 · High School Transcript & Rigor",
        currentValue: `${p.gpa4.toFixed(2)} / 4.00 Index · ${p.apIbCount} rigor units`,
        proposedMove: "Transcript & course rigor already at ceiling",
        actionable: false,
        patch: null,
        newProb: baseProb,
        newEligible: baseEv.eligible,
        delta: 0,
        note: "Your academic index already sits at the top of the 4.00 concordance scale."
      });
    }

    // 5. Step 3B: Standardized Testing (SAT / ACT)
    if (school.test_policy === "test_blind") {
      levers.push({
        id: "testing",
        stepNum: 3,
        wizardQuestion: "Step 3 · Standardized Testing (SAT / ACT)",
        currentValue: p.testOptional ? "Test-Optional" : `${p.satEq} SAT Equiv`,
        proposedMove: "Test-Blind Policy (0.0 pt change even at 1600 SAT)",
        actionable: false,
        patch: null,
        newProb: baseProb,
        newEligible: baseEv.eligible,
        delta: 0,
        note: `${school.name} is permanently Test-Blind; admissions readers never see SAT or ACT scores.`
      });
    } else if (p.testOptional || (p.satEq || 0) < Math.max(1570, (school.sat_75 || 1520) + 20)) {
      const ceilingSat = Math.max(1580, (school.sat_75 || 1520) + 20);
      const maxTestPatch = { sat: Math.min(1600, ceilingSat), act: "", testOptional: false };
      const maxTestEv = evalPatch(maxTestPatch);

      // Find exact minimum SAT that unlocks targetProb if testing alone can cross it (or clears Test-Required blocker)
      let minSatForTarget = null;
      const startSat = p.testOptional ? Math.max(1200, (school.sat_25 || 1300) - 40) : Math.ceil((p.satEq + 10) / 10) * 10;
      if (maxTestEv.eligible && maxTestEv.prob >= targetProb && baseProb < targetProb) {
        for (let sTry = startSat; sTry <= 1600; sTry += 10) {
          const tEv = evalPatch({ sat: sTry, act: "", testOptional: false });
          if (tEv.eligible && tEv.prob >= targetProb) {
            minSatForTarget = sTry;
            break;
          }
        }
      }
      const bestSatScore = minSatForTarget || Math.min(1600, Math.max(1550, school.sat_75 || 1530));
      const bestTestPatch = { sat: bestSatScore, act: "", testOptional: false };
      const bestTestEv = evalPatch(bestTestPatch);
      const actEq = bestSatScore >= 1570 ? 36 : (bestSatScore >= 1530 ? 35 : (bestSatScore >= 1490 ? 34 : 33));
      const wasBlocked = !baseEv.eligible && school.test_policy === "test_required" && p.testOptional;

      levers.push({
        id: "testing",
        stepNum: 3,
        wizardQuestion: "Step 3 · Standardized Testing (SAT / ACT)",
        currentValue: p.testOptional ? (wasBlocked ? "Test-Optional (Ineligible)" : "Test-Optional") : `${p.satEq} SAT Equiv`,
        proposedMove: minSatForTarget
          ? `Submit ${minSatForTarget}+ SAT (or ${actEq} ACT)`
          : `Submit ${bestSatScore} SAT / ${actEq} ACT (75th+ pct)`,
        actionable: true,
        clearsBlocker: wasBlocked,
        patch: bestTestPatch,
        newProb: bestTestEv.eligible ? bestTestEv.prob : 0,
        newEligible: bestTestEv.eligible,
        delta: (bestTestEv.eligible ? bestTestEv.prob : 0) - baseProb,
        note: wasBlocked
          ? `Clears ${school.name}'s mandatory Test-Required gate (middle-50% SAT: ${school.sat_25 || 1450}-${school.sat_75 || 1550}).`
          : `Compares against ${school.name}'s ${school.sat_25 || 1220}-${school.sat_75 || 1360} middle-50% band.`
      });
    } else {
      levers.push({
        id: "testing",
        stepNum: 3,
        wizardQuestion: "Step 3 · Standardized Testing (SAT / ACT)",
        currentValue: `${p.satEq} SAT Equiv`,
        proposedMove: "Testing already at or above 75th-percentile ceiling",
        actionable: false,
        patch: null,
        newProb: baseProb,
        newEligible: baseEv.eligible,
        delta: 0,
        note: `Already sits at/above ${school.name}'s ${school.sat_75 || 1550} 75th-percentile band.`
      });
    }

    // 6. Step 4: Subject Prerequisites & Portfolio/Audition
    const archetypes = catalog.prereq_archetypes || {};
    const neededSupp = (baseRun.fieldMeta.subFields || [baseRun.fieldMeta])
      .map((fm) => (archetypes[fm.prereq_key] || {}).supplement)
      .find((sup) => sup && sup !== "none") || "none";
    const fullPrereqPatch = {
      mathLevel: "advanced_calc",
      hasPhysics: true,
      hasChemistry: true,
      hasBiology: true,
      hasCsCourse: true,
      hasHumanitiesCore: true,
      foreignLanguageYears: Math.max(4, p.foreignLanguageYears || 3),
      artSupplement: neededSupp === "portfolio_required" ? "portfolio_ready" : (neededSupp === "audition_required" ? "audition_ready" : p.artSupplement)
    };
    const prereqEv = evalPatch(fullPrereqPatch);
    const prereqGain = (prereqEv.eligible ? prereqEv.prob : 0) - baseProb;
    if (prereqGain > 0.004 || (!baseEv.eligible && prereqEv.eligible) || (baseEv.hasPrereqDisqualification && !prereqEv.hasPrereqDisqualification)) {
      const missingPieces = [
        ...(baseRun.fieldPrereqReadiness.missingRequired || []),
        ...(baseRun.fieldPrereqReadiness.missingRecommended || [])
      ];
      if (p.mathLevel !== "advanced_calc" && !missingPieces.length) missingPieces.push("Advanced Calculus / Further Math");
      levers.push({
        id: "prereqs",
        stepNum: 4,
        wizardQuestion: "Step 4 · Subject Prerequisites & Supplements",
        currentValue: baseRun.fieldPrereqReadiness.status === "ready" ? "Core Ready (room for Adv Calc/Lab)" : "Missing Subject / Supplement",
        proposedMove: `Complete ${missingPieces.slice(0, 2).join(" + ") || "Full STEM, Writing & Language Core"}`,
        actionable: true,
        clearsBlocker: !baseEv.eligible && prereqEv.eligible,
        patch: fullPrereqPatch,
        newProb: prereqEv.eligible ? prereqEv.prob : 0,
        newEligible: prereqEv.eligible,
        delta: prereqGain,
        note: !baseEv.eligible && prereqEv.eligible
          ? `Clears ${school.name}'s hard freshman core subject prerequisite gate.`
          : "Removes all major and institutional coursework deficits and unlocks backup eligibility."
      });
    } else {
      levers.push({
        id: "prereqs",
        stepNum: 4,
        wizardQuestion: "Step 4 · Subject Prerequisites & Supplements",
        currentValue: "All field & institutional prerequisites met",
        proposedMove: "Zero coursework deficit",
        actionable: false,
        patch: null,
        newProb: baseProb,
        newEligible: baseEv.eligible,
        delta: 0,
        note: "Your completed math, lab sciences, writing core, and language years satisfy every gate."
      });
    }

    // 7. Step 5: Standout Distinctions (Up to 3)
    const distCount = p.distinctionsEval ? p.distinctionsEval.count : (p.awardTier !== "none" ? 1 : 0);
    if (p.awardTier !== "international" || distCount < 2) {
      const nextDistTier = (p.awardTier === "none" || p.awardTier === "school_local" || p.awardTier === "state_regional") ? "national" : "international";
      const distPatch = {
        awardTier: nextDistTier,
        distinctionTitle: p.distinctionTitle || "Nationally Vetted Research, Creative, Policy, or Community Impact Project",
        distinctionDesc: p.distinctionDesc || "Sustained 3-year initiative externally reviewed and adopted across 5,000+ community members or national panel.",
        distinctionTitle2: (rawProfile && rawProfile.distinctionTitle2) || "Corroborating State/National Leadership or Scholarly Distinction",
        distinctionDesc2: (rawProfile && rawProfile.distinctionDesc2) || "Selected across 600+ applicants over 2 years with verifiable external review.",
        awardTier2: "state_regional"
      };
      const distEv = evalPatch(distPatch);
      levers.push({
        id: "distinction",
        stepNum: 5,
        wizardQuestion: "Step 5 · Standout Distinctions (Up to 3)",
        currentValue: distCount > 0 ? `${distCount}/3 entered · Top: ${DISTINCTION_TIER_LABELS[p.awardTier]}` : "0 of 3 distinctions entered",
        proposedMove: nextDistTier === "national"
          ? "Add National / Adopted Primary Distinction + Corroborating 2nd Distinction"
          : "Reach Global Tier-1 Primary Distinction + Corroborating 2nd Distinction",
        actionable: true,
        patch: distPatch,
        newProb: distEv.eligible ? distEv.prob : 0,
        newEligible: distEv.eligible,
        delta: (distEv.eligible ? distEv.prob : 0) - baseProb,
        note: "Supports up to 3 distinctive qualifications across journalism, policy adoption, arts, research, entrepreneurship, work, or competitions."
      });
    } else {
      levers.push({
        id: "distinction",
        stepNum: 5,
        wizardQuestion: "Step 5 · Standout Distinctions (Up to 3)",
        currentValue: `${distCount}/3 entered · Global / Tier-1 Selective`,
        proposedMove: "Standout distinctions already near ceiling",
        actionable: false,
        patch: null,
        newProb: baseProb,
        newEligible: baseEv.eligible,
        delta: 0,
        note: "Highest external distinction tier and multi-distinction corroboration already active."
      });
    }

    // 8. Step 6: Unified Holistic Portfolio (6 Coherent Units / Auto-Sense Paragraph)
    const holEval = p.holisticEval || { activeCount: 0, dampedLift: 0 };
    if (holEval.dampedLift < 0.72) {
      const holPatch = {
        holisticMode: "structured",
        holisticUnits: {
          research: { enabled: true, level: "external_adoption" },
          leadership: { enabled: true, level: "founder_scaled" },
          project: { enabled: true, level: "multi_year_users" },
          work_service: { enabled: true, level: "multi_year_mentor" },
          team: { enabled: true, level: "captain_principal" },
          coherence: { enabled: true, level: "deep_thread" }
        }
      };
      const holEv = evalPatch(holPatch);
      levers.push({
        id: "holistic_signals",
        stepNum: 6,
        wizardQuestion: "Step 6 · Holistic Portfolio (Paragraph or Units)",
        currentValue: `${holEval.activeCount} of 6 portfolio units active`,
        proposedMove: "Build Adopted Research/Project, Multi-Year Leadership, Responsibility & Major Coherence",
        actionable: true,
        patch: holPatch,
        newProb: holEv.eligible ? holEv.prob : 0,
        newEligible: holEv.eligible,
        delta: (holEv.eligible ? holEv.prob : 0) - baseProb,
        note: "Unifies research adoption, multi-year club/org leadership, independent builds, coaching/work duty, and major coherence."
      });
    } else {
      levers.push({
        id: "holistic_signals",
        stepNum: 6,
        wizardQuestion: "Step 6 · Holistic Portfolio (Paragraph or Units)",
        currentValue: `${holEval.activeCount} of 6 portfolio units at high depth`,
        proposedMove: "Holistic portfolio depth already maximized",
        actionable: false,
        patch: null,
        newProb: baseProb,
        newEligible: baseEv.eligible,
        delta: 0,
        note: "Comprehensive holistic portfolio already active."
      });
    }

    // Mark single levers that unlock targetProb on their own
    const singleWinningLevers = [];
    levers.forEach((lv) => {
      lv.unlocksTargetAlone = Boolean(lv.actionable && lv.newEligible && lv.newProb >= targetProb && baseProb < targetProb);
      if (lv.unlocksTargetAlone) singleWinningLevers.push(lv);
    });

    // Greedy minimum-lever combined actionable path
    const actionableSorted = levers
      .filter((lv) => lv.actionable && lv.patch && (lv.delta > 0.002 || lv.clearsBlocker))
      .sort((a, b) => (Number(Boolean(b.clearsBlocker)) - Number(Boolean(a.clearsBlocker))) || (b.delta - a.delta));

    const combinedSteps = [];
    let accPatch = {};
    let curProb = baseProb;
    let curElig = baseEv.eligible;
    for (let i = 0; i < actionableSorted.length; i++) {
      if (curElig && curProb >= targetProb && combinedSteps.length > 0) break;
      const lv = actionableSorted[i];
      const nextPatch = { ...accPatch, ...lv.patch };
      const stepEv = evalPatch(nextPatch);
      const stepProb = stepEv.eligible ? stepEv.prob : 0;
      if (stepProb > curProb + 0.003 || (!curElig && stepEv.eligible)) {
        accPatch = nextPatch;
        curProb = stepProb;
        curElig = stepEv.eligible;
        combinedSteps.push({
          id: lv.id,
          wizardQuestion: lv.wizardQuestion,
          proposedMove: lv.proposedMove,
          cumProb: stepProb,
          cumLow80: stepEv.low80,
          cumHigh80: stepEv.high80
        });
      }
    }

    // Also compute full actionable unhooked ceiling (all actionable patches applied together)
    let allActionablePatch = {};
    actionableSorted.forEach((lv) => {
      // Exclude switching away from the user's chosen major in the ceiling calculation unless no other path clears 20%
      if (lv.id !== "field_cap") {
        allActionablePatch = { ...allActionablePatch, ...lv.patch };
      }
    });
    const maxSameMajorEv = evalPatch(allActionablePatch);

    return {
      unitid: uid,
      school,
      baseline: {
        prob: baseProb,
        low80: baseEv.low80,
        high80: baseEv.high80,
        eligible: baseEv.eligible,
        ineligibleReason: baseEv.ineligibleReason || "",
        isBackup: baseEv.isBackup,
        category: baseEv.category,
        effBaseRate: effBase
      },
      targetProb,
      targetLabel,
      alreadyMeetsTarget: Boolean(baseEv.eligible && baseProb >= targetProb),
      lotteryCeilingNote,
      singleWinningLevers,
      combinedPath: {
        reachesTarget: Boolean(curElig && curProb >= targetProb),
        finalProb: curProb,
        steps: combinedSteps,
        patch: accPatch
      },
      maxSameMajorProb: maxSameMajorEv.eligible ? maxSameMajorEv.prob : 0,
      levers
    };
  }

  global.CollegeChancesEngine = {
    ACT_TO_SAT,
    MATH_LEVEL_ORDER,
    MATH_LEVEL_LABELS,
    DISTINCTION_TIER_LABELS,
    HOLISTIC_PORTFOLIO_UNITS,
    UCHICAGO_SSEN_GUIDANCE,
    DEFAULT_RANKING_WEIGHTS,
    RANKING_WEIGHT_PRESETS,
    normalizeRankingWeights,
    computeWeightedFieldScore,
    reweightProgramRows,
    convertIbToGpa4,
    parseAlevelString,
    concordTranscriptToGpa4,
    assessDistinctionText,
    assessDistinctionList,
    autoSenseHolisticParagraph,
    evaluateHolisticPortfolio,
    computePeerSimilarity,
    findSimilarPeers,
    normalizeProfile,
    evaluateFieldPrereqReadiness,
    evaluateSchoolSubjectGates,
    evaluateSchoolForProfile,
    rankFieldForProfile,
    simulateWhatItTakes
  };
})(typeof window !== "undefined" ? window : globalThis);
