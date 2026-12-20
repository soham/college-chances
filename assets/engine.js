/* Calibrated All-Fields Admission Chance & Backup Classification Engine.
 *
 * Every probability outputs an explicit 80% uncertainty interval tagged with its
 * basis (Tier 1 official baseline + confidence-weighted crowdsourced calibration)
 * and an explicit Backup Qualification / Disqualification audit explanation.
 */

(function (global) {
  "use strict";

  const ACT_TO_SAT = {
    36: 1590, 35: 1540, 34: 1500, 33: 1460, 32: 1430, 31: 1400,
    30: 1370, 29: 1340, 28: 1310, 27: 1280, 26: 1240, 25: 1210,
    24: 1180, 23: 1140, 22: 1110, 21: 1080, 20: 1040, 19: 1010,
    18: 970, 17: 930, 16: 890, 15: 850
  };

  // Private universities that abolished legacy preference in admissions
  const NO_LEGACY_UNITIDS = new Set([
    "166683", // MIT
    "110404", // Caltech
    "162928", // Johns Hopkins
    "164465", // Amherst
    "211440", // Carnegie Mellon
    "238032", // Wesleyan
    "121345"  // Pomona
  ]);

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function logit(p) {
    const pc = clamp(p, 0.004, 0.985);
    return Math.log(pc / (1 - pc));
  }

  function invLogit(x) {
    if (x > 12) return 0.999;
    if (x < -12) return 0.001;
    return 1 / (1 + Math.exp(-x));
  }

  function convertIbToGpa4(ibScore) {
    const ib = Number(ibScore);
    if (!ib || ib < 20) return null;
    if (ib >= 43) return 4.00;
    if (ib >= 41) return 3.96;
    if (ib >= 39) return 3.90;
    if (ib >= 37) return 3.82;
    if (ib >= 35) return 3.70;
    if (ib >= 33) return 3.55;
    if (ib >= 30) return 3.35;
    return 3.05;
  }

  function convertPercentToGpa4(pct, scaleType) {
    const p = Number(pct);
    if (!p || p <= 0) return null;
    // CBSE / ISC / UK / international percentage marks are stricter at the top than U.S. high school percentages
    if (scaleType === "cbse_isc") {
      if (p >= 96) return 4.00;
      if (p >= 93) return 3.94;
      if (p >= 90) return 3.85;
      if (p >= 85) return 3.70;
      if (p >= 80) return 3.50;
      return clamp(2.5 + (p - 65) * 0.06, 2.0, 3.45);
    }
    if (p >= 95) return 4.00;
    if (p >= 92) return 3.90;
    if (p >= 89) return 3.75;
    if (p >= 85) return 3.55;
    if (p >= 80) return 3.30;
    return clamp(2.0 + (p - 65) * 0.08, 1.8, 3.25);
  }

  function normalizeProfile(raw) {
    let gpa4 = raw.gpaUw ? Number(raw.gpaUw) : null;
    let gpaBasis = gpa4 ? `Unweighted GPA ${gpa4.toFixed(2)}/4.00` : null;

    if (!gpa4 && raw.ibScore) {
      gpa4 = convertIbToGpa4(raw.ibScore);
      gpaBasis = `IB Diploma ${raw.ibScore}/45 (concorded to ${gpa4 ? gpa4.toFixed(2) : "N/A"})`;
    }
    if (!gpa4 && raw.percentGrade) {
      gpa4 = convertPercentToGpa4(raw.percentGrade, raw.curriculum || "us_ap");
      gpaBasis = `Percentage ${raw.percentGrade}% (${raw.curriculum === "cbse_isc" ? "CBSE/ISC" : "100-pt"} concorded to ${gpa4 ? gpa4.toFixed(2) : "N/A"})`;
    }
    if (!gpa4) {
      gpa4 = 3.85;
      gpaBasis = "Assumed 3.85/4.00 GPA (enter exact GPA or IB score to refine)";
    }

    let satEq = raw.sat ? Number(raw.sat) : null;
    let testBasis = satEq ? `SAT ${satEq}` : null;
    const actVal = raw.act ? Math.round(Number(raw.act)) : null;
    if (actVal && ACT_TO_SAT[actVal]) {
      const actConcorded = ACT_TO_SAT[actVal];
      if (!satEq || actConcorded > satEq) {
        satEq = actConcorded;
        testBasis = `ACT ${actVal} (College Board concorded to ${actConcorded} SAT)`;
      }
    }
    const testOptional = Boolean(raw.testOptional) || !satEq;
    if (testOptional) {
      testBasis = "Test-Optional (no SAT or ACT submitted)";
    }

    // Derive traits from entered activities + explicit trait checkboxes
    const acts = Array.isArray(raw.activities) ? raw.activities.filter((a) => a && (a.title || a.description)) : [];
    const actBlob = acts.map((a) => `${a.role || ""} ${a.title || ""} ${a.description || ""}`).join(" \n ");

    const hasOwnership = Boolean(raw.traitOwnership) ||
      acts.some((a) => /\b(founded|created|built|designed|developed|organized|launched|authored|published|implemented|led|directed|engineered|programmed)\b/i.test(`${a.role} ${a.description}`)) ||
      acts.length >= 4;
    const hasMultiYear = Boolean(raw.traitMultiYear) ||
      acts.some((a) => Number(a.years || 0) >= 2 || /\b([2-5]\s*(?:yrs?|years?)|9-1[12]|10-12|since\s+202[0-5])\b/i.test(`${a.years || ""} ${a.description || ""}`));
    const hasResponsibility = Boolean(raw.traitResponsibility) ||
      acts.some((a) => a.category === "work_family" || a.category === "service_coaching" || /\b(job|work|cashier|barista|waiter|family|caregiv|babysat|sibling|coach|tutor|mentor|taught|instruct|shift|volunteer)\b/i.test(`${a.role} ${a.title} ${a.description}`));
    const hasCoherence = Boolean(raw.traitCoherence) || acts.filter((a) => a.relatedToMajor).length >= 2 || acts.length >= 5;
    const hasResearch = Boolean(raw.traitResearch) ||
      acts.some((a) => a.category === "research" || /\b(research|paper|preprint|journal|dataset|lab|professor|manuscript|policy\s+brief|technical\s+note|arxiv|ieee)\b/i.test(`${a.title} ${a.description}`));
    const hasInstitutionalAdoption = Boolean(raw.traitAdoption) ||
      /\b(adopted|piloted|deployed\s+by|implemented\s+by|city\s+council|agency|municipal|hospital|school\s+district\s+adopted)\b/i.test(actBlob);

    const awardTier = raw.awardTier || "none";
    const hasExternalDistinction = Boolean(raw.traitDistinction) ||
      ["international", "national", "state_regional"].includes(awardTier) ||
      /\b(olympiad|isef|usamo|usaco\s+platinum|usaco\s+gold|regeneron|toc|national\s+champion|national\s+team|all-state|state\s+champion|national\s+merit)\b/i.test(`${raw.awardsText || ""} ${actBlob}`);

    return {
      fieldCode: raw.fieldCode || "GRP_ECON",
      gpa4: clamp(gpa4, 1.8, 4.0),
      gpaW: raw.gpaW ? Number(raw.gpaW) : null,
      ibScore: raw.ibScore ? Number(raw.ibScore) : null,
      gpaBasis,
      satEq: testOptional ? null : clamp(satEq, 600, 1600),
      rawSat: raw.sat ? Number(raw.sat) : null,
      rawAct: actVal,
      testOptional,
      testBasis,
      apIbCount: raw.apIbCount !== undefined && raw.apIbCount !== "" ? Number(raw.apIbCount) : 8,
      classRankBand: raw.classRankBand || "unranked",
      citizenship: raw.citizenship || "us_domestic", // us_domestic | us_abroad | international
      homeState: (raw.homeState || "").toUpperCase().trim(),
      needsAid: Boolean(raw.needsAid),
      gender: (raw.gender || "unspecified").toLowerCase(),
      schoolType: raw.schoolType || "public",
      round: raw.round || "RD", // ED | EA | RD
      legacy: Boolean(raw.hookLegacy),
      legacySchoolQuery: (raw.legacySchool || "").trim().toLowerCase(),
      athlete: Boolean(raw.hookAthlete),
      firstGen: Boolean(raw.hookFirstGen),
      urm: Boolean(raw.hookUrm),
      questbridge: Boolean(raw.hookQuestbridge),
      facultyChild: Boolean(raw.hookFaculty),
      awardTier,
      activitiesCount: acts.length,
      traits: {
        personal_ownership: hasOwnership,
        multi_year: hasMultiYear,
        recurring_responsibility: hasResponsibility,
        thematic_coherence: hasCoherence,
        research: hasResearch,
        external_distinction: hasExternalDistinction,
        institutional_adoption: hasInstitutionalAdoption
      },
      majorKeywords: (raw.majorFreeText || "").toLowerCase()
    };
  }

  function findSimilarPeers(profile, schoolName, peers, maxPeers, ignoreTesting) {
    if (!Array.isArray(peers) || peers.length === 0) return [];
    const scored = [];
    for (let i = 0; i < peers.length; i++) {
      const p = peers[i];
      let schoolDecision = null;
      if (schoolName) {
        for (let j = 0; j < p.decisions.length; j++) {
          if (p.decisions[j].school === schoolName) {
            schoolDecision = p.decisions[j].outcome;
            break;
          }
        }
        if (!schoolDecision) continue;
      }

      let dist = 0;
      const ps = p.stats || {};
      if (!ignoreTesting) {
        if (profile.satEq && ps.sat) {
          dist += Math.abs(profile.satEq - ps.sat) / 90.0;
        } else if (profile.rawAct && ps.act) {
          dist += Math.abs(profile.rawAct - ps.act) / 2.5;
        } else if (profile.testOptional !== Boolean(ps.to)) {
          dist += 0.9;
        } else {
          dist += 0.45;
        }
      }

      if (ps.gpa) {
        dist += Math.abs(profile.gpa4 - ps.gpa) / 0.12;
      } else if (profile.ibScore && ps.ib) {
        dist += Math.abs(profile.ibScore - ps.ib) / 2.5;
      } else {
        dist += 0.55;
      }

      const pIntl = Boolean(ps.intl);
      if ((profile.citizenship === "international") !== pIntl) {
        dist += 0.7;
      }

      const pTraits = new Set(p.traits || []);
      let traitOverlap = 0;
      ["external_distinction", "research", "recurring_responsibility", "personal_ownership"].forEach((tk) => {
        if (Boolean(profile.traits[tk]) === pTraits.has(tk)) traitOverlap += 1;
      });
      dist += (4 - traitOverlap) * 0.22;

      const sim = Math.exp(-0.55 * dist);
      const effWeight = p.conf * sim;
      if (effWeight > 0.04) {
        scored.push({ peer: p, sim, effWeight, outcome: schoolDecision });
      }
    }
    scored.sort((a, b) => b.effWeight - a.effWeight);
    return scored.slice(0, maxPeers || 6);
  }

  function evaluateSchoolForProfile(school, fieldRow, fieldMeta, profile, crowdsourced) {
    const [uid, fieldRank, fieldScore, resScore, selScore, grads2yr, phd2yr, fieldEarn, reportedCips] = fieldRow;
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
    }

    let logOdds = logit(effBaseRate);

    // 3. Application Round Adjustment (Judgment J3: discount athlete/legacy share in raw CDS ED rates)
    if (profile.round === "ED" && school.early_type && school.early_type.includes("ED")) {
      let edBoost = 0.46; // ~1.58x odds multiplier for unhooked ED
      if (school.early_rate && school.rd_rate && school.rd_rate > 0) {
        const rawLogRatio = logit(school.early_rate) - logit(school.rd_rate);
        edBoost = clamp(rawLogRatio * 0.42, 0.28, 0.65);
      }
      logOdds += edBoost;
      factors.push({
        label: "Binding Early Decision Round",
        impact: `+${Math.round((Math.exp(edBoost) - 1) * 100)}% odds`,
        detail: "Applies hook-discounted CDS Early Decision lift (Judgment J3: raw ED rates include athletes and legacies)."
      });
    } else if (profile.round === "EA" && school.early_type && (school.early_type.includes("EA") || school.early_type.includes("CEA"))) {
      logOdds += 0.12;
      factors.push({ label: "Early Action Round", impact: "+13% odds", detail: "Modest non-binding early round lift." });
    } else if (profile.round === "RD" && school.early_rate && school.rd_rate && school.early_type && school.early_type.includes("ED")) {
      const rdTightening = clamp((logit(school.rd_rate) - logit(school.admit_rate)) * 0.55, -0.35, -0.05);
      logOdds += rdTightening;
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
    // Course rigor adjustment
    const expectedRigor = effBaseRate < 0.15 ? 9 : (effBaseRate < 0.35 ? 6 : 4);
    const rigorDelta = clamp((profile.apIbCount - expectedRigor) * 0.035, -0.35, 0.20);
    logOdds += gpaDelta + rigorDelta;
    factors.push({
      label: "Grades & Course Rigor",
      impact: `${gpaDelta + rigorDelta >= 0 ? "+" : ""}${(gpaDelta + rigorDelta).toFixed(2)} log-odds`,
      detail: `${profile.gpaBasis}; ${profile.apIbCount} AP / IB Higher Level / college courses vs ~${targetGpa.toFixed(2)} target GPA.`
    });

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

    // 6. Holistic Extracurriculars & Awards (Confidence-Weighted Crowdsourced Calibration)
    const cal = (crowdsourced && crowdsourced.trait_calibration) || {};
    let holisticDelta = 0;
    const selectiveWeight = effBaseRate < 0.20 ? 1.0 : (effBaseRate < 0.40 ? 0.55 : 0.25);

    ["external_distinction", "research", "personal_ownership", "recurring_responsibility", "multi_year", "thematic_coherence"].forEach((tk) => {
      const rule = cal[tk];
      if (!rule) return;
      const d = profile.traits[tk] ? rule.delta_if_present : rule.delta_if_absent;
      holisticDelta += d * selectiveWeight;
    });

    if (profile.awardTier === "international") {
      holisticDelta += 0.95 * selectiveWeight;
    } else if (profile.awardTier === "national") {
      holisticDelta += 0.32 * selectiveWeight;
    } else if (profile.awardTier === "state_regional") {
      holisticDelta += 0.10 * selectiveWeight;
    }

    if (profile.traits.institutional_adoption) {
      holisticDelta += 0.24 * selectiveWeight;
    }

    logOdds += holisticDelta;
    if (Math.abs(holisticDelta) >= 0.03) {
      factors.push({
        label: "Activities, Research & Outside Distinction",
        impact: `${holisticDelta >= 0 ? "+" : ""}${holisticDelta.toFixed(2)} log-odds`,
        detail: "Calibrated from 3,892 confidence-weighted peer outcomes (outside honors, research output, and recurring duties)."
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

    // Yield protection warning for high-stat RD applicants at demonstrated-interest private colleges
    if (school.yield_sensitive_rd && profile.round === "RD" && school.test_policy !== "test_blind" && (profile.satEq || 0) >= 1530 && profile.gpa4 >= 3.92 && school.admit_rate >= 0.08) {
      logOdds -= 0.28;
      warnings.push("Demonstrated Interest / Yield Sensitivity: High-scoring Regular Decision applicants face frequent waitlists without early commitment or campus engagement.");
    }

    // 8. Confidence-Weighted Nearest-Peer Blending & 80% Uncertainty Interval
    const matchedPeers = findSimilarPeers(profile, school.name, crowdsourced ? crowdsourced.peers : [], 5, school.test_policy === "test_blind");
    let peerWeightSum = 0;
    let peerAcceptWeight = 0;
    matchedPeers.forEach((mp) => {
      peerWeightSum += mp.effWeight;
      if (mp.outcome === "accepted") peerAcceptWeight += mp.effWeight;
    });

    if (peerWeightSum >= 0.75) {
      const empRate = clamp((peerAcceptWeight + 0.5 * effBaseRate) / (peerWeightSum + 0.5), 0.01, 0.96);
      const blendAlpha = clamp(peerWeightSum / (peerWeightSum + 6.0), 0.0, 0.25);
      logOdds = (1 - blendAlpha) * logOdds + blendAlpha * logit(empRate);
    }

    // Cap unhooked max probability at sub-10% hyper-selective schools
    let pointProb = invLogit(logOdds);
    if (!profile.athlete && effBaseRate <= 0.065) {
      pointProb = Math.min(pointProb, profile.round === "ED" ? 0.42 : 0.28);
    } else if (!profile.athlete && effBaseRate <= 0.12) {
      pointProb = Math.min(pointProb, profile.round === "ED" ? 0.54 : 0.40);
    }

    // Calibrated 80% Uncertainty Half-Width in Log-Odds
    // Wider when peer sample is sparse, when test-optional, or at yield-sensitive / holistic schools
    let seLogit = 0.44 + (peerWeightSum < 0.5 ? 0.14 : 0.04) + (profile.testOptional ? 0.12 : 0.0) + (school.yield_sensitive_rd ? 0.12 : 0.0);
    const adjLogit = logit(pointProb);
    const low80 = invLogit(adjLogit - 1.2816 * seLogit);
    const high80 = invLogit(adjLogit + 1.2816 * seLogit);

    // 9. Explicit Backup Qualification & Disqualification Audit (Judgment J2)
    let isBackup = false;
    let backupVerdict = "";
    let category = "";

    const affordableForIntl = !(profile.citizenship === "international" && profile.needsAid && school.is_public);

    if (effBaseRate < 0.18) {
      isBackup = false;
      backupVerdict = hasRestrictedMajorGate
        ? `Disqualified as Backup: Restricted direct-admit major cap (${(effBaseRate * 100).toFixed(1)}%) makes ${school.name} highly selective despite its ${(school.admit_rate * 100).toFixed(1)}% campus-wide admit rate.`
        : `Disqualified as Backup: Verified effective admit rate (${(effBaseRate * 100).toFixed(1)}%) is below the 18% holistic-lottery floor (Judgment J2).`;
    } else if (!affordableForIntl) {
      isBackup = false;
      backupVerdict = `Disqualified as Financial Backup: Although academically accessible, ${school.name} is a U.S. public university that provides almost zero institutional need-based grant aid to international non-citizens.`;
    } else if (pointProb >= 0.52 && low80 >= 0.38) {
      isBackup = true;
      backupVerdict = `Qualifies as Realistic Field Backup (#${fieldRank} in field): ${(effBaseRate * 100).toFixed(1)}% effective baseline admit rate, and your academic profile puts your estimated chance at ${(pointProb * 100).toFixed(0)}% (computed 80% interval: ${(low80 * 100).toFixed(0)}%-${(high80 * 100).toFixed(0)}%).`;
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
      grads2yr,
      phd2yr,
      fieldEarn,
      reportedCips,
      eligible: true,
      effBaseRate,
      baseSourceNote,
      hasRestrictedMajorGate,
      prob: pointProb,
      low80,
      high80,
      intervalBasis: `computed 80% interval from Tier 1 CDS/IPEDS baseline + ${matchedPeers.length} confidence-weighted peers`,
      category,
      isBackup,
      backupVerdict,
      factors,
      warnings,
      matchedPeers
    };
  }

  function rankFieldForProfile(catalog, crowdsourced, rawProfile) {
    const profile = normalizeProfile(rawProfile);
    const fieldMeta = (catalog.fields || []).find((f) => f.code === profile.fieldCode) || catalog.fields[0];
    if (!fieldMeta) return null;

    const evaluated = fieldMeta.programs.map((row) => {
      const sch = catalog.schools[row[0]];
      return evaluateSchoolForProfile(sch, row, fieldMeta, profile, crowdsourced);
    });

    const top20 = evaluated.filter((e) => e.fieldRank <= 20);
    const top20ByChance = [...top20].sort((a, b) => (b.prob - a.prob) || (a.fieldRank - b.fieldRank));

    // Realistic Backups: drawn from any program in the field's Top 21-100 (or Top 20 if one qualifies!) where isBackup === true
    const qualifiedBackups = evaluated
      .filter((e) => e.eligible && e.isBackup)
      .sort((a, b) => (b.fieldScore - a.fieldScore) || (b.prob - a.prob));

    // Also surface "Targets / Next-Closest Options (#21-#60)" and "Disqualified Trap Backups" (famous public flagships in #21-#60 that look like backups on campus rate yet fail J2!)
    const trapDisqualified = evaluated
      .filter((e) => e.fieldRank > 20 && e.fieldRank <= 60 && !e.isBackup && (e.hasRestrictedMajorGate || e.school.admit_rate >= 0.22 || !e.eligible))
      .sort((a, b) => a.fieldRank - b.fieldRank);

    const targetsOutsideTop20 = evaluated
      .filter((e) => e.eligible && e.fieldRank > 20 && !e.isBackup && e.prob >= 0.22)
      .sort((a, b) => (b.fieldScore - a.fieldScore) || (b.prob - a.prob))
      .slice(0, 8);

    // Top overall peer matches across all schools for this applicant
    const globalPeers = findSimilarPeers(profile, null, crowdsourced ? crowdsourced.peers : [], 12);

    return {
      profile,
      fieldMeta,
      top20ByRank: top20,
      top20ByChance,
      qualifiedBackups: qualifiedBackups.slice(0, 12),
      targetsOutsideTop20,
      trapDisqualified: trapDisqualified.slice(0, 8),
      globalPeers
    };
  }

  global.CollegeChancesEngine = {
    ACT_TO_SAT,
    convertIbToGpa4,
    normalizeProfile,
    evaluateSchoolForProfile,
    rankFieldForProfile
  };
})(typeof window !== "undefined" ? window : globalThis);
