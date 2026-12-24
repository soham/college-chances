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

  const MATH_LEVEL_ORDER = {
    alg2_or_lower: 0,
    precalc_trig: 1,
    calc_1: 2,
    advanced_calc: 3
  };

  const MATH_LEVEL_LABELS = {
    alg2_or_lower: "Algebra II / Integrated Math 3 or lower",
    precalc_trig: "Pre-Calculus / Trigonometry / Statistics",
    calc_1: "Calculus I / AP Calculus AB / A-Level Mathematics",
    advanced_calc: "Advanced Calculus / AP Calculus BC / Further Mathematics / IB Math HL"
  };

  const SCIENCE_LABELS = {
    physics: "Physics",
    chemistry: "Lab Chemistry",
    biology: "Lab Biology"
  };

  const FALLBACK_PREREQ_ARCHETYPE = {
    id: "policy_social_hum",
    label: "College-Preparatory Core",
    min_math: "precalc_trig",
    backup_min_math: "alg2_or_lower",
    prefer_adv_calc: false,
    required_sciences: [],
    recommended_sciences: [],
    requires_humanities: true,
    min_foreign_lang_years: 2,
    supplement: "none",
    summary: "Expects 4-year English/Writing core, college-prep Mathematics, Lab Science, and 2+ years of World Language.",
    trap_note: ""
  };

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

  const ALEVEL_STOPWORDS = new Set([
    "CAB", "BAD", "DAD", "BED", "ADD", "ADDED", "DEAD", "BEAD", "ACED", "CAFE", "FACE", "DEAF", "BEE", "CEE", "DEC", "FEB"
  ]);

  function numOrNull(v) {
    if (v === undefined || v === null || String(v).trim() === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function convertIbToGpa4(ibScore, maxScale) {
    const ib = numOrNull(ibScore);
    if (!ib || ib < 18) return null;
    const mx = Number(maxScale) === 42 ? 42 : 45;
    const scaled45 = mx === 42 ? ib * (45.0 / 42.0) : ib;
    if (scaled45 >= 43) return 4.00;
    if (scaled45 >= 41) return 3.96;
    if (scaled45 >= 39) return 3.90;
    if (scaled45 >= 37) return 3.82;
    if (scaled45 >= 35) return 3.70;
    if (scaled45 >= 33) return 3.55;
    if (scaled45 >= 30) return 3.35;
    return 3.05;
  }

  function parseAlevelString(gradesStr) {
    let s = String(gradesStr || "").trim().toUpperCase();
    if (!s) return { gpa4: null, rigor: 8 };
    s = s.replace(/\bA[\s\-]*LEVELS?\b/g, " ");
    const tokens = [];
    const cntRe = /(?<![A-Z])([1-6])\s*(A\*|[ABCDE])S?(?![A-Z])/g;
    let m;
    while ((m = cntRe.exec(s)) !== null) {
      const cnt = Number(m[1]);
      for (let k = 0; k < cnt; k++) tokens.push(m[2]);
    }
    if (!tokens.length) {
      const scanRe = /(?<![A-Z])((?:A\*|[ABCDE]){2,6})(?![A-Z])|(?<![A-Z])(A\*|[ABCDE])(?![A-Z\*])/g;
      while ((m = scanRe.exec(s)) !== null) {
        if (m[1]) {
          if (ALEVEL_STOPWORDS.has(m[1])) continue;
          const parts = m[1].match(/A\*|[ABCDE]/g) || [];
          parts.forEach((p) => tokens.push(p));
        } else if (m[2]) {
          tokens.push(m[2]);
        }
      }
    }
    if (tokens.length < 2) return { gpa4: null, rigor: 8 };
    const ptsMap = { "A*": 4.04, A: 3.92, B: 3.54, C: 3.05, D: 2.40, E: 1.85 };
    const vals = tokens.map((t) => ptsMap[t]).filter((v) => v !== undefined).sort((a, b) => b - a);
    if (vals.length < 2) return { gpa4: null, rigor: 8 };
    const top3 = vals.slice(0, 3);
    const mean3 = top3.reduce((acc, v) => acc + v, 0) / top3.length;
    const bonus = vals.length >= 4 && vals[3] >= 3.90 ? 0.03 : 0.0;
    const gpa4 = clamp(Number((mean3 + bonus).toFixed(2)), 1.8, 4.0);
    const rigor = 9 + Math.max(0, Math.min(4, vals.length - 3) * 2);
    return { gpa4, rigor };
  }

  function concordTranscriptToGpa4(raw, explicitCur) {
    const cur = String(explicitCur || raw.curriculum || "us_4_0").trim().toLowerCase();
    const rigorIn = numOrNull(raw.apIbCount);

    if (cur === "us_4_0" || cur === "us_ap") {
      const g = numOrNull(raw.gpaUw);
      if (g !== null) {
        const gc = clamp(g, 1.8, 4.0);
        return {
          curriculum: "us_4_0",
          gpa4: gc,
          gpaBasis: `U.S. Unweighted GPA ${gc.toFixed(2)}/4.00`,
          defaultRigor: rigorIn !== null ? rigorIn : 8
        };
      }
    }

    if (cur === "us_100") {
      const p = numOrNull(raw.percentGrade);
      if (p !== null) {
        let g;
        if (p >= 95) g = 4.00;
        else if (p >= 93) g = 3.94;
        else if (p >= 90) g = 3.82;
        else if (p >= 87) g = 3.55;
        else if (p >= 83) g = 3.25;
        else if (p >= 80) g = 3.00;
        else g = clamp(2.0 + (p - 70.0) * 0.10, 1.8, 2.95);
        return {
          curriculum: "us_100",
          gpa4: Number(g.toFixed(2)),
          gpaBasis: `U.S. 100-Point Average ${p.toFixed(1)}/100 (concorded to ${g.toFixed(2)})`,
          defaultRigor: rigorIn !== null ? rigorIn : 8
        };
      }
    }

    if (cur === "us_custom_scale") {
      const sc = numOrNull(raw.customScore);
      const mx = numOrNull(raw.customMax) || 5.0;
      if (sc !== null && mx > 0) {
        let g;
        if (mx <= 4.35) {
          g = clamp(sc, 1.8, 4.0);
        } else {
          const ratio = sc / mx;
          g = ratio >= 0.93 ? 4.00 : clamp(2.0 + ((ratio - 0.60) / 0.33) * 2.0, 1.8, 3.98);
        }
        return {
          curriculum: "us_custom_scale",
          gpa4: Number(g.toFixed(2)),
          gpaBasis: `U.S. Scale ${sc}/${mx} (concorded to ${g.toFixed(2)})`,
          defaultRigor: rigorIn !== null ? rigorIn : 8
        };
      }
    }

    if (cur === "uk_alevel" || cur === "alevel") {
      const astr = String(raw.alevelGrades || "").trim();
      const parsed = parseAlevelString(astr);
      const gcse = numOrNull(raw.gcseTopCount);
      if (parsed.gpa4 !== null) {
        let g = parsed.gpa4;
        if (gcse !== null && gcse >= 7) g = clamp(Number((g + 0.02).toFixed(2)), 1.8, 4.0);
        return {
          curriculum: "uk_alevel",
          gpa4: g,
          gpaBasis: `GCE A-Levels (${astr.toUpperCase()}${gcse ? ", " + gcse + " top GCSEs" : ""}) concorded to ${g.toFixed(2)}`,
          defaultRigor: rigorIn !== null ? rigorIn : parsed.rigor
        };
      }
    }

    if (cur === "india_board" || cur === "cbse_isc") {
      const p10 = numOrNull(raw.india10Pct);
      const p11 = numOrNull(raw.india11Pct);
      const p12 = numOrNull(raw.india12Pct) !== null ? numOrNull(raw.india12Pct) : numOrNull(raw.percentGrade);
      let eff = null;
      const parts = [];
      if (p10 && p11 && p12) {
        const adj11 = Math.min(0.5 * (p10 + p12), p11 + 5.0);
        eff = 0.40 * p12 + 0.40 * p10 + 0.20 * adj11;
        parts.push(`10th ${p10}%, 11th ${p11}% deflation-adj, 12th ${p12}%`);
      } else if (p10 && p12) {
        eff = 0.55 * p12 + 0.45 * p10;
        parts.push(`10th ${p10}%, 12th ${p12}%`);
      } else if (p12 || p10 || p11) {
        eff = p12 || p10 || (p11 ? p11 + 4.0 : 88.0);
        parts.push(`${eff}%`);
      }
      if (eff !== null) {
        let g;
        if (eff >= 95.5) g = 4.00;
        else if (eff >= 93.0) g = 3.95;
        else if (eff >= 90.0) g = 3.86;
        else if (eff >= 86.0) g = 3.74;
        else if (eff >= 82.0) g = 3.56;
        else if (eff >= 76.0) g = 3.30;
        else g = clamp(2.2 + (eff - 60.0) * 0.065, 1.8, 3.25);
        return {
          curriculum: "india_board",
          gpa4: Number(g.toFixed(2)),
          gpaBasis: `Indian Board (${parts.join(", ")}) concorded to ${g.toFixed(2)}`,
          defaultRigor: rigorIn !== null ? rigorIn : 8
        };
      }
    }

    if (cur === "ib_diploma" || cur === "ib") {
      const ib = numOrNull(raw.ibScore);
      const mx = Number(raw.ibMaxScale) === 42 ? 42 : 45;
      const g = convertIbToGpa4(ib, mx);
      if (g !== null) {
        return {
          curriculum: "ib_diploma",
          gpa4: g,
          gpaBasis: `IB Diploma ${ib}/${mx} (concorded to ${g.toFixed(2)})`,
          defaultRigor: rigorIn !== null ? rigorIn : 10
        };
      }
    }

    if (cur === "canada_pct") {
      const rsc = numOrNull(raw.cegepRScore);
      const p = numOrNull(raw.percentGrade);
      if (rsc !== null && rsc >= 15) {
        let g;
        if (rsc >= 35.0) g = 4.00;
        else if (rsc >= 33.0) g = 3.94;
        else if (rsc >= 31.0) g = 3.84;
        else if (rsc >= 28.0) g = 3.62;
        else g = 3.25;
        return {
          curriculum: "canada_pct",
          gpa4: g,
          gpaBasis: `Quebec CEGEP R-Score ${rsc} (concorded to ${g.toFixed(2)})`,
          defaultRigor: rigorIn !== null ? rigorIn : 9
        };
      }
      if (p !== null) {
        let g;
        if (p >= 95) g = 4.00;
        else if (p >= 92) g = 3.95;
        else if (p >= 89) g = 3.87;
        else if (p >= 85) g = 3.74;
        else if (p >= 80) g = 3.55;
        else g = clamp(2.3 + (p - 65.0) * 0.08, 1.8, 3.50);
        return {
          curriculum: "canada_pct",
          gpa4: Number(g.toFixed(2)),
          gpaBasis: `Canadian Senior Average ${p}% (concorded to ${g.toFixed(2)})`,
          defaultRigor: rigorIn !== null ? rigorIn : 8
        };
      }
    }

    if (cur === "french_bac") {
      const b = numOrNull(raw.bacScore20);
      if (b !== null) {
        let g;
        if (b >= 17.0) g = 4.00;
        else if (b >= 16.0) g = 3.96;
        else if (b >= 15.0) g = 3.88;
        else if (b >= 14.0) g = 3.78;
        else if (b >= 12.0) g = 3.40 + (b - 12.0) * 0.18;
        else if (b >= 10.0) g = 2.85 + (b - 10.0) * 0.27;
        else g = 2.20;
        return {
          curriculum: "french_bac",
          gpa4: Number(g.toFixed(2)),
          gpaBasis: `French Baccalaureat ${b}/20 (concorded to ${g.toFixed(2)})`,
          defaultRigor: rigorIn !== null ? rigorIn : 9
        };
      }
    }

    if (cur === "german_abitur") {
      const ab = numOrNull(raw.abiturScore);
      if (ab !== null) {
        let g;
        if (ab <= 1.2) g = 4.00;
        else if (ab <= 1.5) g = 3.92 + (1.5 - ab) * 0.25;
        else if (ab <= 2.0) g = 3.68 + (2.0 - ab) * 0.48;
        else if (ab <= 2.5) g = 3.35 + (2.5 - ab) * 0.65;
        else if (ab <= 4.0) g = 2.00 + (4.0 - ab) * 0.90;
        else g = 1.80;
        const gc = Number(clamp(g, 1.8, 4.0).toFixed(2));
        return {
          curriculum: "german_abitur",
          gpa4: gc,
          gpaBasis: `German Abitur ${ab.toFixed(1)} on inverted 1.0-4.0 scale (concorded to ${gc.toFixed(2)})`,
          defaultRigor: rigorIn !== null ? rigorIn : 9
        };
      }
    }

    if (cur === "china_gaokao") {
      const gk = numOrNull(raw.gaokaoScore);
      const gkmx = numOrNull(raw.gaokaoMax) || 750.0;
      const p = numOrNull(raw.percentGrade);
      if (gk !== null && gkmx > 0) {
        const ratio = gk / gkmx;
        let g;
        if (ratio >= 0.88) g = 4.00;
        else if (ratio >= 0.83) g = 3.92;
        else if (ratio >= 0.77) g = 3.78;
        else g = clamp(2.5 + (ratio - 0.55) * 5.5, 1.8, 3.74);
        return {
          curriculum: "china_gaokao",
          gpa4: Number(g.toFixed(2)),
          gpaBasis: `Gaokao ${gk}/${gkmx} (concorded to ${g.toFixed(2)})`,
          defaultRigor: rigorIn !== null ? rigorIn : 9
        };
      }
      if (p !== null) {
        const g = p >= 94 ? 4.00 : (p >= 90 ? 3.92 : (p >= 85 ? 3.76 : 3.45));
        return {
          curriculum: "china_gaokao",
          gpa4: g,
          gpaBasis: `Chinese High School Average ${p}% (concorded to ${g.toFixed(2)})`,
          defaultRigor: rigorIn !== null ? rigorIn : 9
        };
      }
    }

    if (cur === "australia_atar") {
      const at = numOrNull(raw.atarScore);
      if (at !== null) {
        let g;
        if (at >= 99.0) g = 4.00;
        else if (at >= 97.5) g = 3.95;
        else if (at >= 95.0) g = 3.87;
        else if (at >= 90.0) g = 3.72;
        else if (at >= 80.0) g = 3.45;
        else g = clamp(2.4 + (at - 60.0) * 0.05, 1.8, 3.40);
        return {
          curriculum: "australia_atar",
          gpa4: Number(g.toFixed(2)),
          gpaBasis: `Australian ATAR ${at.toFixed(2)} (concorded to ${g.toFixed(2)})`,
          defaultRigor: rigorIn !== null ? rigorIn : 8
        };
      }
    }

    if (cur === "scale_10") {
      const s10 = numOrNull(raw.score10);
      if (s10 !== null) {
        let g;
        if (s10 >= 9.5) g = 4.00;
        else if (s10 >= 9.0) g = 3.90;
        else if (s10 >= 8.5) g = 3.75;
        else if (s10 >= 8.0) g = 3.55;
        else g = clamp(2.0 + (s10 - 6.0) * 0.75, 1.8, 3.50);
        return {
          curriculum: "scale_10",
          gpa4: Number(g.toFixed(2)),
          gpaBasis: `10-Point Transcript ${s10}/10 (concorded to ${g.toFixed(2)})`,
          defaultRigor: rigorIn !== null ? rigorIn : 8
        };
      }
    }

    if (cur === "swiss_6") {
      const s6 = numOrNull(raw.swissScore6);
      if (s6 !== null) {
        let g;
        if (s6 >= 5.5) g = 4.00;
        else if (s6 >= 5.2) g = 3.92;
        else if (s6 >= 4.8) g = 3.76;
        else if (s6 >= 4.0) g = 3.00 + (s6 - 4.0) * 0.90;
        else g = 2.20;
        return {
          curriculum: "swiss_6",
          gpa4: Number(g.toFixed(2)),
          gpaBasis: `Swiss Matura ${s6}/6.0 (concorded to ${g.toFixed(2)})`,
          defaultRigor: rigorIn !== null ? rigorIn : 9
        };
      }
    }

    if (cur === "custom_any") {
      const sc = numOrNull(raw.customScore);
      const mx = numOrNull(raw.customMax) || 100.0;
      const ps = numOrNull(raw.customPass);
      const topD = numOrNull(raw.customTopDecile);
      const inv = Boolean(raw.customInverted);
      if (sc !== null) {
        let g;
        if (inv) {
          let highBest;
          let lowPass;
          if (ps !== null && mx < ps) {
            highBest = mx;
            lowPass = ps;
          } else if (ps !== null) {
            highBest = 1.0;
            lowPass = ps;
          } else {
            highBest = 1.0;
            lowPass = mx > 1.5 ? mx : 4.0;
          }
          const topCut = topD !== null ? topD : (highBest + 0.16 * (lowPass - highBest));
          if (sc <= highBest) g = 4.00;
          else if (sc <= topCut) g = 3.93 + 0.07 * clamp((topCut - sc) / Math.max(0.05, topCut - highBest), 0.0, 1.0);
          else if (sc <= lowPass) g = 2.05 + 1.88 * ((lowPass - sc) / Math.max(0.1, lowPass - topCut));
          else g = 1.85;
        } else {
          const passMark = ps !== null ? ps : 0.60 * mx;
          const topCut = topD !== null ? topD : (passMark + 0.82 * (mx - passMark));
          if (sc >= topCut) g = 3.93 + 0.07 * clamp((sc - topCut) / Math.max(0.05, mx - topCut), 0.0, 1.0);
          else if (sc >= passMark) g = 2.10 + 1.83 * ((sc - passMark) / Math.max(0.1, topCut - passMark));
          else g = 1.85;
        }
        const gc = Number(clamp(g, 1.8, 4.0).toFixed(2));
        return {
          curriculum: "custom_any",
          gpa4: gc,
          gpaBasis: `Custom Scale ${sc}${inv ? " (inverted)" : "/" + mx} concorded to ${gc.toFixed(2)}`,
          defaultRigor: rigorIn !== null ? rigorIn : 8
        };
      }
    }

    // Cross-field fallback if caller passed a specific grade field without matching curriculum string
    if (!explicitCur) {
      const fallbacks = [
        ["us_4_0", "gpaUw"],
        ["uk_alevel", "alevelGrades"],
        ["india_board", "india12Pct"],
        ["ib_diploma", "ibScore"],
        ["french_bac", "bacScore20"],
        ["german_abitur", "abiturScore"],
        ["australia_atar", "atarScore"],
        ["canada_pct", "cegepRScore"],
        ["scale_10", "score10"],
        ["swiss_6", "swissScore6"],
        ["us_100", "percentGrade"],
        ["custom_any", "customScore"]
      ];
      for (let i = 0; i < fallbacks.length; i++) {
        const [fbCur, fbKey] = fallbacks[i];
        if (raw[fbKey] !== undefined && raw[fbKey] !== null && String(raw[fbKey]).trim() !== "") {
          return concordTranscriptToGpa4(raw, fbCur);
        }
      }
    }

    return {
      curriculum: cur || "us_4_0",
      gpa4: 3.85,
      gpaBasis: "Default 3.85/4.00 baseline (enter your high school grades to personalize)",
      defaultRigor: rigorIn !== null ? rigorIn : 8
    };
  }

  const DISTINCTION_TIER_LABELS = {
    none: "No Separate External Distinction",
    school_local: "School or Community Leadership & Impact",
    state_regional: "State or Regional Selection & Sustained Impact",
    national: "National Selective Recognition or Adopted Impact",
    international: "Global / Tier-1 Selective Distinction"
  };

  const DISTINCTION_TIER_BASE_LIFT = {
    none: 0.0,
    school_local: 0.06,
    state_regional: 0.16,
    national: 0.42,
    international: 1.00
  };

  // Unified 6-unit Holistic Portfolio taxonomy replacing separate abstract trait chips and optional activity slots.
  const HOLISTIC_PORTFOLIO_UNITS = {
    research: {
      id: "research",
      label: "Research & Independent Scholarship",
      shortLabel: "Research",
      defaultLevel: "published_mentored",
      levels: {
        working_paper: { label: "Independent study, lab assistance, or working paper", short: "Working paper / lab", lift: 0.11 },
        published_mentored: { label: "Faculty-mentored manuscript, conference paper, or journal output", short: "Published / mentored", lift: 0.20 },
        external_adoption: { label: "External adoption of research (used or cited by agency, lab, hospital, or org)", short: "Externally adopted", lift: 0.34 }
      }
    },
    leadership: {
      id: "leadership",
      label: "Leadership, Student Club, Editorial, or Civic Org",
      shortLabel: "Leadership / Club",
      defaultLevel: "multi_year_officer",
      levels: {
        active_1yr: { label: "Single-year organizer, committee lead, or active member (1 yr)", short: "1-yr organizer", lift: 0.06 },
        multi_year_officer: { label: "Multi-year club officer, editor, or captain (2+ yrs)", short: "Multi-year officer (2+ yrs)", lift: 0.13 },
        founder_scaled: { label: "Founder or president scaling measurable school/community impact (2+ yrs)", short: "Founder / president (2+ yrs)", lift: 0.21 }
      }
    },
    project: {
      id: "project",
      label: "Self-Directed Project, Startup, Technical Build, or Creative Series",
      shortLabel: "Project / Build",
      defaultLevel: "multi_year_users",
      levels: {
        prototype_portfolio: { label: "Self-initiated prototype, codebase, publication, or creative portfolio", short: "Prototype / portfolio", lift: 0.09 },
        multi_year_users: { label: "Multi-year build or creative body with active users/audience (2+ yrs)", short: "Multi-year active users", lift: 0.16 },
        external_adoption: { label: "Externally adopted product, nonprofit, open-source tool, or commissioned work", short: "Externally adopted", lift: 0.27 }
      }
    },
    work_service: {
      id: "work_service",
      label: "Paid Work, Family Caregiving, Coaching, or Regular Service",
      shortLabel: "Work / Coaching / Care",
      defaultLevel: "multi_year_mentor",
      levels: {
        weekly_service: { label: "Weekly tutoring, youth coaching, or community volunteering (3-7 hrs/wk)", short: "Weekly tutoring / service", lift: 0.08 },
        multi_year_mentor: { label: "Multi-year coaching, clinic/shelter shift, or mentorship (2+ yrs)", short: "Multi-year coaching (2+ yrs)", lift: 0.13 },
        heavy_work_family: { label: "Substantial paid job shifts or daily family caregiving (8+ hrs/wk)", short: "8+ hr/wk job or caregiving", lift: 0.19 }
      }
    },
    team: {
      id: "team",
      label: "Varsity Athletics, Ensemble Arts, Debate, or Robotics Circuit",
      shortLabel: "Varsity / Ensemble / Team",
      defaultLevel: "multi_year_member",
      levels: {
        multi_year_member: { label: "Multi-year varsity, ensemble, debate, or robotics team commitment (2+ yrs)", short: "Multi-year team (2+ yrs)", lift: 0.06 },
        captain_principal: { label: "Varsity captain, principal chair, or competitive squad lead (2+ yrs)", short: "Captain / principal chair", lift: 0.13 }
      }
    },
    coherence: {
      id: "coherence",
      label: "Portfolio-Wide Major Coherence",
      shortLabel: "Major Coherence",
      defaultLevel: "connected",
      levels: {
        connected: { label: "2+ activities directly reinforce my intended major(s)", short: "Aligned with major", lift: 0.09 },
        deep_thread: { label: "Sustained multi-year thread linking coursework, reading & projects to major", short: "Deep multi-year thread", lift: 0.15 }
      }
    }
  };

  const UCHICAGO_SSEN_GUIDANCE = {
    headline: "UChicago ED0 / SSEN (Summer Student Early Notification) Research & Strategy",
    eligibility: "Open Sept 1 to Oct 15 exclusively to rising seniors who completed any residential or online UChicago Pre-College Summer Session course (or eligible 2026+ Partner Program / STARS Fly-In).",
    turnaroundAndRelease: "Rolling binding decisions arrive within ~1 to 3 weeks (before Nov 1). Deferred or denied applicants receive a written release freeing them to apply ED I or ED II elsewhere.",
    commonAppRule: "Common App Trap: Select 'Early Action (EA)' on Common App / Coalition and submit the binding SSEN Interest Form + ED Agreement inside your UChicago Account (picking ED on Common App locks your Nov 1 ED I dropdown if deferred).",
    recAndEssayRule: "No counselor letter is required if unready, and rising-senior Summer Session alumni can reuse their Summer Session teacher letter as their sole teacher recommendation. Do not rush essays: documented 1570-SAT summer-A applicants with rushed essays were rejected in 12 days while lower-stat peers with strong essay voice were admitted."
  };

  const DEFAULT_RANKING_WEIGHTS = {
    research: 48,
    selectivity: 30,
    resources: 10,
    earnings: 12
  };

  const RANKING_WEIGHT_PRESETS = {
    balanced: { label: "Balanced Default", research: 48, selectivity: 30, resources: 10, earnings: 12 },
    outcomes_pay: { label: "Career & Pay Focus", research: 20, selectivity: 25, resources: 10, earnings: 45 },
    faculty_research: { label: "Faculty & Research", research: 68, selectivity: 17, resources: 10, earnings: 5 },
    peer_caliber: { label: "Selectivity & Peer Caliber", research: 25, selectivity: 55, resources: 10, earnings: 10 },
    teaching_resources: { label: "Teaching & Resources", research: 22, selectivity: 23, resources: 40, earnings: 15 }
  };

  function normalizeRankingWeights(rawW) {
    const w = rawW || {};
    const r = clamp(numOrNull(w.research) !== null ? Number(w.research) : DEFAULT_RANKING_WEIGHTS.research, 0, 100);
    const s = clamp(numOrNull(w.selectivity) !== null ? Number(w.selectivity) : DEFAULT_RANKING_WEIGHTS.selectivity, 0, 100);
    const q = clamp(numOrNull(w.resources) !== null ? Number(w.resources) : DEFAULT_RANKING_WEIGHTS.resources, 0, 100);
    const e = clamp(numOrNull(w.earnings) !== null ? Number(w.earnings) : DEFAULT_RANKING_WEIGHTS.earnings, 0, 100);
    const total = r + s + q + e;
    if (total <= 0) {
      return {
        raw: { research: 0, selectivity: 0, resources: 0, earnings: 0 },
        share: { research: 0.25, selectivity: 0.25, resources: 0.25, earnings: 0.25 },
        pct: { research: 25, selectivity: 25, resources: 25, earnings: 25 },
        isDefault: false,
        isZeroFallback: true
      };
    }
    const share = {
      research: r / total,
      selectivity: s / total,
      resources: q / total,
      earnings: e / total
    };
    const pRes = Math.round(share.research * 100);
    const pSel = Math.round(share.selectivity * 100);
    const pResrc = Math.round(share.resources * 100);
    const pEarn = Math.max(0, 100 - pRes - pSel - pResrc);
    const isDefault = pRes === 48 && pSel === 30 && pResrc === 10 && pEarn === 12;
    return {
      raw: { research: r, selectivity: s, resources: q, earnings: e },
      share,
      pct: { research: pRes, selectivity: pSel, resources: pResrc, earnings: pEarn },
      isDefault,
      isZeroFallback: false
    };
  }

  function computeWeightedFieldScore(row, normWeights) {
    const nw = normWeights || normalizeRankingWeights(DEFAULT_RANKING_WEIGHTS);
    const origComp = Number(row[2] || 0);
    const res = row[3] !== undefined && row[3] !== null ? Number(row[3]) : origComp;
    const sel = row[4] !== undefined && row[4] !== null ? Number(row[4]) : origComp;
    const resrc = row[9] !== undefined && row[9] !== null ? Number(row[9]) : origComp;
    const earn = row[10] !== undefined && row[10] !== null ? Number(row[10]) : origComp;
    const score = nw.share.research * res + nw.share.selectivity * sel + nw.share.resources * resrc + nw.share.earnings * earn;
    return Number(score.toFixed(1));
  }

  function reweightProgramRows(programRows, normWeights, schoolsMap) {
    if (!Array.isArray(programRows) || !programRows.length) return [];
    const nw = normWeights || normalizeRankingWeights(DEFAULT_RANKING_WEIGHTS);
    const decorated = programRows.map((row) => ({
      row,
      uid: row[0],
      origRank: Number(row[1] || 999),
      score: computeWeightedFieldScore(row, nw),
      admitRate: (schoolsMap && schoolsMap[row[0]] && schoolsMap[row[0]].admit_rate) || 0.5
    }));
    decorated.sort((a, b) => (b.score - a.score) || (a.admitRate - b.admitRate) || (a.origRank - b.origRank));
    return decorated.map((d, idx) => {
      const next = d.row.slice();
      next[1] = idx + 1;
      next[2] = d.score;
      return next;
    });
  }

  function parseLargestNumberInText(text, pattern) {
    let best = 0;
    const matches = String(text || "").matchAll(pattern);
    for (const m of matches) {
      const rawNum = String(m[1] || "").replace(/,/g, "");
      let val = parseFloat(rawNum);
      if (!Number.isFinite(val)) continue;
      const suffix = String(m[2] || "").toLowerCase();
      if (suffix === "k" || suffix === "thousand") val *= 1000;
      else if (suffix === "m" || suffix === "million") val *= 1000000;
      if (val > best) best = val;
    }
    return best;
  }

  function assessDistinctionText(rawInput) {
    const raw = rawInput || {};
    const title = String(raw.distinctionTitle || "").trim();
    const desc = String(raw.distinctionDesc || "").trim();
    const awardsText = String(raw.awardsText || "").trim();
    const acts = Array.isArray(raw.activities) ? raw.activities.filter((a) => a && (a.title || a.description || a.role)) : [];
    const actText = acts.map((a) => `${a.role || ""} ${a.title || ""} ${a.description || ""}`).join(" \n ");

    const primaryText = `${title} ${desc}`.trim();
    const fullBlob = `${primaryText} \n ${awardsText} \n ${actText}`.trim();

    // Detect broad domain without biasing toward STEM contests
    let domainLabel = "General Leadership & Personal Initiative";
    if (/\b(orchestra|symphony|conservatory|cello|violin|piano|flute|clarinet|trumpet|choir|jazz|music|recital|poetry|poet|literary|novel|short\s+story|creative\s+writing|film|documentary|theatre|drama|acting|dance|ballet|painting|sculpture|gallery|exhibition|visual\s+art|design|architecture|portfolio|youngarts|scholastic\s+art)\b/i.test(fullBlob)) {
      domainLabel = "Creative Arts, Music, Design & Literature";
    } else if (/\b(newspaper|journalis|investigative|op-ed|editorial|reporter|editor-in-chief|policy|city\s+council|school\s+board|legislat|bill|ordinance|municipal|transit|civic|advocacy|voter|campaign|debate|mock\s+trial|model\s+un|speech|forensics)\b/i.test(fullBlob)) {
      domainLabel = "Journalism, Public Policy, Debate & Civic Impact";
    } else if (/\b(research|manuscript|preprint|peer[\s-]?reviewed|journal|lab|archive|ethnograph|econometric|dataset|professor|principal\s+investigator|symposium|poster|thesis|technical\s+note|arxiv)\b/i.test(primaryText || fullBlob)) {
      domainLabel = "Academic Research & Independent Scholarship";
    } else if (/\b(startup|founded|business|revenue|customers|clients|users|downloads|app\s+store|open[\s-]?source|github|patent|prototype|hardware|pcb|robotics|frc|ftc|nonprofit|501\s*\(?c\)?\s*3|grant)\b/i.test(fullBlob)) {
      domainLabel = "Entrepreneurship, Engineering & Applied Building";
    } else if (/\b(olympiad|isef|sts|usamo|usaco|aime|varsity|all[\s-]?state|all[\s-]?american|state\s+champion|national\s+champion|tournament|junior\s+olympics|fbla|deca|hosa)\b/i.test(fullBlob)) {
      domainLabel = "Competitive Selection, Scholarship & Athletics";
    } else if (/\b(job|shift|cashier|barista|waiter|server|retail|warehouse|farm|family\s+business|caregiv|babysat|sibling|household|elder|hours\/week|hrs\/wk|hours\s+per\s+week|eagle\s+scout|gold\s+award|shelter|clinic|food\s+bank|tutor|coach|mentored)\b/i.test(primaryText || fullBlob)) {
      domainLabel = "Family Responsibility, Employment & Community Service";
    }

    // Quantified scale extraction (audience/people reached, dollars raised/earned, weekly hours, multi-year span)
    const maxPeople = parseLargestNumberInText(
      fullBlob,
      /\b(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|m|thousand|million)?\+?\s*(?:users|readers|students|residents|patients|downloads|subscribers|listeners|viewers|attendees|participants|families|members|children|youth|customers|clients)\b/gi
    );
    const maxDollars = parseLargestNumberInText(
      fullBlob,
      /\$\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|m|thousand|million)?\b/gi
    );
    const maxWeeklyHours = parseLargestNumberInText(
      fullBlob,
      /\b(\d{1,2}(?:\.\d+)?)\s*()\+?\s*(?:hrs?\/wk|hours?\/week|hrs?\s+per\s+week|hours?\s+per\s+week|hours?\s+a\s+week)\b/gi
    );

    const hasOwnershipSignal = /\b(founded|co-founded|created|built|designed|developed|organized|launched|authored|co-authored|published|reported|edited|produced|performed|curated|managed|implemented|led|directed|engineered|programmed|spearheaded|initiated|choreographed|composed|investigated|commissioned)\b/i.test(fullBlob);
    const hasMultiYearSignal = /\b([2-6]\+?\s*(?:yrs?|years?|seasons?)|9-1[12]|10-12|three\s+years|four\s+years|two\s+years|since\s+202[0-4])\b/i.test(fullBlob) ||
      acts.some((a) => Number(a.years || 0) >= 2);
    const hasResponsibilitySignal = maxWeeklyHours >= 8 ||
      /\b(job|paid\s+work|work\s+shift|cashier|barista|waiter|family|caregiv|sibling|household|coach|coached|tutor|tutored|mentor|mentored|taught|instruct|captain|volunteer|shift)\b/i.test(fullBlob) ||
      acts.some((a) => a.category === "work_family" || a.category === "service_coaching");
    const hasResearchSignal = /\b(research|paper|preprint|peer[\s-]?reviewed|journal|dataset|lab|archive|ethnograph|econometric|professor|manuscript|policy\s+brief|technical\s+note|arxiv|ieee|symposium|thesis)\b/i.test(fullBlob) ||
      acts.some((a) => a.category === "research");
    const hasAdoptionSignal = /\b(adopted\s+by|piloted\s+(?:by|with|at)|deployed\s+(?:by|at|across)|implemented\s+by|cited\s+by|commissioned\s+by|acquired\s+by|contracted\s+by|city\s+council|transit\s+agency|municipal|school\s+board\s+adopted|school\s+district\s+adopted|hospital\s+adopted|ordinance|legislation)\b/i.test(fullBlob);
    const hasGatekeptReview = /\b(peer[\s-]?reviewed|juried|auditioned|selected\s+from|shortlisted|finalist|semifinalist|medalist|1st\s+place|first\s+place|grand\s+prize|winner|champion|published\s+in|fellow|scholar|all[\s-]?state|all[\s-]?american|national\s+team)\b/i.test(fullBlob);

    // Broad multi-domain tier inference
    let autoTier = "none";
    if (
      /\b(imo|ioi|ipho|icho|ibo|international\s+[a-z]+\s+olympiad|isef\s+(?:grand|1st|2nd|3rd|finalist|award)|regeneron\s+sts\s+finalist|world\s+(?:champion|championship\s+finalist|medalist)|venice\s+biennale|carnegie\s+hall\s+soloist|junior\s+national\s+team|olympic\s+trials|international\s+(?:finalist|medalist|champion|grand\s+prize)|rsi\b|telluride\s+tasp|tass\s+scholar)\b/i.test(fullBlob) ||
      (maxPeople >= 50000 && (hasGatekeptReview || hasAdoptionSignal)) ||
      maxDollars >= 100000
    ) {
      autoTier = "international";
    } else if (
      /\b(national\s+(?:finalist|winner|champion|medalist|award|fellow|scholar|panel|press|team|merit)|youngarts|scholastic\s+(?:national|gold\s+medal|silver\s+medal|american\s+voices)|adroit|new\s+york\s+times|npr\b|pbs\b|washington\s+post|citizen\s+matters|ideas\s+for\s+india|peer[\s-]?reviewed\s+journal|published\s+in\s+[a-z\s]+(?:journal|review|quarterly)|usamo|usajmo|usaco\s+(?:platinum|gold)|usapho|usnco|usabo|regeneron\s+sts\s+scholar|coca[\s-]?cola\s+scholar|coolidge\s+scholar|ussyp|boys\s+nation|girls\s+nation|all[\s-]?american|tournament\s+of\s+champions|\btoc\b|deca\s+icdc\s+(?:finalist|winner|[1-5]th)|fbla\s+nlc\s+(?:finalist|winner)|eagle\s+scout|girl\s+scout\s+gold\s+award)\b/i.test(fullBlob) ||
      hasAdoptionSignal ||
      maxPeople >= 5000 ||
      maxDollars >= 10000
    ) {
      autoTier = "national";
    } else if (
      /\b(state\s+(?:finalist|winner|champion|medalist|qualifier|conference|symposium|orchestra|band|choir|debate)|all[\s-]?state|regional\s+(?:1st|first|winner|champion|finalist|award|symposium)|county\s+(?:board|advisory|winner|champion)|city[\s-]?wide|district[\s-]?wide|aime|usaco\s+silver|first[\s-]?author|co[\s-]?authored|editor[\s-]?in[\s-]?chief|principal\s+(?:cellist|violinist|flutist|chair|oboist|clarinetist)|varsity\s+captain|student\s+body\s+president)\b/i.test(fullBlob) ||
      maxWeeklyHours >= 12 ||
      maxPeople >= 400 ||
      maxDollars >= 1500
    ) {
      autoTier = "state_regional";
    } else if (primaryText.length >= 12 || acts.length > 0 || awardsText.length >= 6) {
      autoTier = "school_local";
    }

    const requestedScope = raw.awardTier || "auto";
    let effectiveTier = autoTier;
    let isManualOverride = false;
    if (requestedScope && requestedScope !== "auto") {
      // If user left legacy default "none" yet typed a rich activity description, honor the description!
      if (requestedScope === "none" && primaryText.length >= 15 && autoTier !== "none") {
        effectiveTier = autoTier;
      } else {
        effectiveTier = requestedScope;
        isManualOverride = requestedScope !== autoTier && primaryText.length > 0;
      }
    }

    const detectedSignals = [];
    if (hasAdoptionSignal) detectedSignals.push("Real-world institutional or community adoption");
    if (hasGatekeptReview) detectedSignals.push("Selective external review or competitive vetting");
    if (maxPeople >= 50) detectedSignals.push(`Quantified reach (${Math.round(maxPeople).toLocaleString()}+ people)`);
    if (maxDollars >= 500) detectedSignals.push(`Measured financial scale ($${Math.round(maxDollars).toLocaleString()}+)`);
    if (maxWeeklyHours >= 8) detectedSignals.push(`Sustained weekly duty (${maxWeeklyHours}+ hrs/wk)`);
    if (hasResearchSignal) detectedSignals.push("Original research or scholarly output");
    if (hasResponsibilitySignal && maxWeeklyHours < 8) detectedSignals.push("Ongoing responsibility to others");
    if (hasMultiYearSignal) detectedSignals.push("Multi-year duration (2+ years)");
    if (hasOwnershipSignal) detectedSignals.push("Personal initiative & ownership");

    // Specificity bonus rewards well-evidenced concrete achievements in ANY field (up to +0.16 log-odds at selective colleges)
    let specificityBonus = 0;
    if (primaryText.length >= 25) {
      if (maxPeople >= 100 || maxDollars >= 1000 || maxWeeklyHours >= 10) specificityBonus += 0.06;
      if (hasGatekeptReview || hasAdoptionSignal) specificityBonus += 0.06;
      if (hasMultiYearSignal && hasOwnershipSignal) specificityBonus += 0.04;
    }
    specificityBonus = clamp(specificityBonus, 0, 0.16);

    const missingTips = [];
    if (!primaryText) {
      missingTips.push("Describe your standout project, creative work, leadership, research, or family/work duty in plain words so we evaluate its real scope before scoring.");
    } else {
      if (!hasMultiYearSignal) missingTips.push("mention how many years or hours/week you sustained it");
      if (maxPeople === 0 && maxDollars === 0 && !hasGatekeptReview && !hasAdoptionSignal) {
        missingTips.push("name who used/reviewed it or how many people it reached");
      }
    }
    const coachingHint = !primaryText
      ? missingTips[0]
      : (missingTips.length
          ? `To sharpen this assessment before trusting the numbers, ${missingTips.join(" and ")}.`
          : "Concrete scope, duration, and external validation detected and factored into your holistic estimate.");

    const baseTierLift = DISTINCTION_TIER_BASE_LIFT[effectiveTier] || 0;
    const totalSlotLift = Number((baseTierLift + specificityBonus).toFixed(4));

    return {
      title,
      description: desc,
      domainLabel,
      autoTier,
      effectiveTier,
      tierLabel: DISTINCTION_TIER_LABELS[effectiveTier] || DISTINCTION_TIER_LABELS.none,
      isManualOverride,
      detectedSignals,
      specificityBonus,
      baseTierLift,
      totalSlotLift,
      coachingHint,
      inferredTraits: {
        personal_ownership: hasOwnershipSignal,
        multi_year: hasMultiYearSignal,
        recurring_responsibility: hasResponsibilitySignal,
        research: hasResearchSignal,
        institutional_adoption: hasAdoptionSignal,
        external_distinction: ["international", "national", "state_regional"].includes(effectiveTier) || hasGatekeptReview
      }
    };
  }

  const TIER_RANK_ORDER = { none: 0, school_local: 1, state_regional: 2, national: 3, international: 4 };

  function assessDistinctionList(rawInput) {
    const raw = rawInput || {};
    let rawSlots = [];
    if (Array.isArray(raw.distinctions) && raw.distinctions.length > 0) {
      rawSlots = raw.distinctions.slice(0, 3).map((d) => ({
        distinctionTitle: d && (d.title !== undefined ? d.title : d.distinctionTitle) || "",
        distinctionDesc: d && (d.desc !== undefined ? d.desc : d.distinctionDesc) || "",
        awardTier: (d && d.awardTier) || "auto"
      }));
    } else {
      rawSlots = [
        {
          distinctionTitle: raw.distinctionTitle || "",
          distinctionDesc: raw.distinctionDesc || "",
          awardTier: raw.awardTier || "auto",
          awardsText: raw.awardsText || ""
        },
        {
          distinctionTitle: raw.distinctionTitle2 || "",
          distinctionDesc: raw.distinctionDesc2 || "",
          awardTier: raw.awardTier2 || "auto"
        },
        {
          distinctionTitle: raw.distinctionTitle3 || "",
          distinctionDesc: raw.distinctionDesc3 || "",
          awardTier: raw.awardTier3 || "auto"
        }
      ];
    }
    while (rawSlots.length < 3) {
      rawSlots.push({ distinctionTitle: "", distinctionDesc: "", awardTier: "auto" });
    }

    const slots = rawSlots.slice(0, 3).map((s) => assessDistinctionText(s));
    const activeSlots = slots.filter((ev, idx) => {
      const src = rawSlots[idx] || {};
      return Boolean(ev.title || ev.description || (src.awardTier && src.awardTier !== "auto" && src.awardTier !== "none"));
    });

    const sortedLifts = activeSlots
      .map((s) => s.totalSlotLift)
      .sort((a, b) => b - a);

    const weights = [1.0, 0.50, 0.28];
    let combinedLift = 0;
    sortedLifts.forEach((lf, idx) => {
      combinedLift += lf * (weights[idx] || 0.20);
    });
    combinedLift = Number(clamp(combinedLift, 0, 1.48).toFixed(4));

    let topTier = "none";
    activeSlots.forEach((s) => {
      if ((TIER_RANK_ORDER[s.effectiveTier] || 0) > (TIER_RANK_ORDER[topTier] || 0)) {
        topTier = s.effectiveTier;
      }
    });

    return {
      slots,
      activeSlots,
      count: activeSlots.length,
      topTier,
      topTierLabel: DISTINCTION_TIER_LABELS[topTier] || DISTINCTION_TIER_LABELS.none,
      combinedLift,
      primaryEval: activeSlots[0] || slots[0]
    };
  }

  function autoSenseHolisticParagraph(paragraphText, majorHintText) {
    const txt = String(paragraphText || "").trim();
    const emptyUnits = {};
    Object.keys(HOLISTIC_PORTFOLIO_UNITS).forEach((k) => {
      emptyUnits[k] = { enabled: false, level: HOLISTIC_PORTFOLIO_UNITS[k].defaultLevel };
    });
    if (!txt) {
      return summarizeHolisticUnits(emptyUnits, "paragraph", "");
    }

    const hasMultiYr = /\b([2-6]\+?\s*(?:yrs?|years?|seasons?)|9-1[12]|10-12|two\s+years|three\s+years|four\s+years|multi[\s-]?year|since\s+202[0-5])\b/i.test(txt);
    const hasAdopt = /\b(adopted\s+by|piloted\s+(?:by|with|at)|deployed\s+(?:by|at|across)|implemented\s+by|cited\s+by|commissioned\s+by|used\s+by\s+[a-z0-9,\s]*(?:agency|council|board|district|hospital|clinic|department|transit|city|municipality|organization)|ordinance|policy\s+adopted)\b/i.test(txt);

    // 1. Research & Scholarship
    const hasRes = /\b(research|manuscript|preprint|peer[\s-]?reviewed|journal|lab\b|wet[\s-]?lab|archive|ethnograph|econometric|dataset|professor|principal\s+investigator|symposium|poster|thesis|policy\s+brief|technical\s+note|arxiv|working\s+paper)\b/i.test(txt);
    if (hasRes) {
      let lvl = "working_paper";
      if (hasAdopt && /\b(research|brief|study|paper|audit|report|model|protocol|dataset)\b/i.test(txt)) {
        lvl = "external_adoption";
      } else if (/\b(published|peer[\s-]?reviewed|journal|conference|symposium|poster|co[\s-]?authored|mentored|professor|arxiv|shortlisted)\b/i.test(txt)) {
        lvl = "published_mentored";
      }
      emptyUnits.research = { enabled: true, level: lvl };
    }

    // 2. Club / Student Org / Editorial / Civic Leadership
    const hasLead = /\b(president|vice\s+president|founder|co[\s-]?founder|founded|chair|co[\s-]?chair|director|editor[\s-]?in[\s-]?chief|managing\s+editor|editor|officer|treasurer|secretary|student\s+council|student\s+government|school\s+board|delegate|club|society|union|committee|organized\s+weekly|led\s+[0-9]*\s*[\-\s]*(?:student|member))\b/i.test(txt);
    if (hasLead) {
      let lvl = "active_1yr";
      if (/\b(founded|co[\s-]?founded|founder|president|editor[\s-]?in[\s-]?chief)\b/i.test(txt) && (hasMultiYr || /\b(\d{2,})\s*(?:students|members|schools|delegates|participants)\b/i.test(txt))) {
        lvl = "founder_scaled";
      } else if (hasMultiYr || /\b(president|officer|editor|chair|director|delegate)\b/i.test(txt)) {
        lvl = "multi_year_officer";
      }
      emptyUnits.leadership = { enabled: true, level: lvl };
    }

    // 3. Self-Directed Project, Startup, Technical Build, or Creative Series
    const hasProj = /\b(built|created|developed|launched|designed|engineered|programmed|app\b|platform|open[\s-]?source|github|startup|business|revenue|nonprofit|501\s*\(?c\)?\s*3|podcast|newsletter|substack|magazine|zine|portfolio|exhibition|film|documentary|prototype|hardware|sensor|network)\b/i.test(txt);
    if (hasProj) {
      let lvl = "prototype_portfolio";
      if (hasAdopt && (!hasRes || /\b(app|tool|software|platform|sensor|network|nonprofit|startup|system|dashboard)\b/i.test(txt))) {
        lvl = "external_adoption";
      } else if (hasMultiYr || /\b(\d{2,}|thousand|\d+k)\+?\s*(?:users|readers|downloads|subscribers|clients|customers|residents|students)\b/i.test(txt)) {
        lvl = "multi_year_users";
      }
      emptyUnits.project = { enabled: true, level: lvl };
    }

    // 4. Paid Work, Family Caregiving, Coaching, or Regular Service
    const hrs = parseLargestNumberInText(
      txt,
      /\b(\d{1,2}(?:\.\d+)?)\s*()\+?\s*(?:hrs?\/wk|hours?\/week|hrs?\s+per\s+week|hours?\s+per\s+week|hours?\s+a\s+week)\b/gi
    );
    const hasWork = hrs >= 3 || /\b(job|paid\s+work|shift|cashier|barista|waiter|server|retail|warehouse|lifeguard|intern|caregiv|babysat|sibling|household|elder|family\s+business|family\s+farm|tutor|tutored|coach|coached|mentor|mentored|volunteer|hospital|clinic|shelter|food\s+bank)\b/i.test(txt);
    if (hasWork) {
      let lvl = "weekly_service";
      if (hrs >= 8 || /\b(paid\s+job|cashier|barista|waiter|server|retail|shift|caregiv|sibling|household|family\s+business)\b/i.test(txt)) {
        lvl = "heavy_work_family";
      } else if (hasMultiYr || /\b(\d{3,})\s*hours\b/i.test(txt)) {
        lvl = "multi_year_mentor";
      }
      emptyUnits.work_service = { enabled: true, level: lvl };
    }

    // 5. Varsity Athletics, Music/Arts Ensemble, Debate, or Robotics Team
    const hasTeam = /\b(varsity|track|cross\s+country|swim|soccer|tennis|basketball|rowing|crew|fencing|lacrosse|baseball|football|volleyball|orchestra|symphony|band|choir|jazz|conservatory|chamber|cello|violin|piano|debate|forensics|mock\s+trial|model\s+un|robotics|frc|ftc|quiz\s+bowl|science\s+olympiad)\b/i.test(txt);
    if (hasTeam) {
      const isCap = /\b(captain|co[\s-]?captain|principal|concertmaster|first\s+chair|lead|team\s+captain|squad\s+leader)\b/i.test(txt);
      emptyUnits.team = { enabled: true, level: isCap ? "captain_principal" : "multi_year_member" };
    }

    // 6. Portfolio-Wide Major Coherence
    const activeNonCoh = ["research", "leadership", "project", "work_service", "team"].filter((k) => emptyUnits[k].enabled);
    const majTokens = String(majorHintText || "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !["group", "merged", "sciences", "general", "studies", "analysis", "all"].includes(w));
    const majorHits = majTokens.filter((w) => txt.toLowerCase().includes(w)).length;
    if (activeNonCoh.length >= 2 && (majorHits >= 1 || (emptyUnits.research.enabled && (emptyUnits.project.enabled || emptyUnits.leadership.enabled)))) {
      emptyUnits.coherence = { enabled: true, level: (hasMultiYr && activeNonCoh.length >= 3) ? "deep_thread" : "connected" };
    }

    return summarizeHolisticUnits(emptyUnits, "paragraph", txt);
  }

  function summarizeHolisticUnits(unitsMap, mode, paragraphText) {
    const cleanUnits = {};
    const activeSummaries = [];
    let rawLift = 0;

    Object.keys(HOLISTIC_PORTFOLIO_UNITS).forEach((uk) => {
      const spec = HOLISTIC_PORTFOLIO_UNITS[uk];
      const incoming = (unitsMap && unitsMap[uk]) || {};
      const enabled = Boolean(incoming.enabled);
      const levelKey = spec.levels[incoming.level] ? incoming.level : spec.defaultLevel;
      const levelSpec = spec.levels[levelKey];
      cleanUnits[uk] = { enabled, level: levelKey };
      if (enabled) {
        rawLift += levelSpec.lift;
        activeSummaries.push({
          id: uk,
          shortLabel: spec.shortLabel,
          levelKey,
          levelShort: levelSpec.short,
          levelLabel: levelSpec.label,
          lift: levelSpec.lift
        });
      }
    });

    // Smooth monotonic damping above +0.55 so all 6 units and every dropdown tier remain strictly positive
    const dampedLift = rawLift <= 0.55
      ? rawLift
      : Math.min(0.95, 0.55 + 0.48 * (rawLift - 0.55));

    const hasMultiYrUnit = (cleanUnits.leadership.enabled && cleanUnits.leadership.level !== "active_1yr") ||
      (cleanUnits.project.enabled && cleanUnits.project.level !== "prototype_portfolio") ||
      (cleanUnits.work_service.enabled && cleanUnits.work_service.level !== "weekly_service") ||
      cleanUnits.team.enabled ||
      (cleanUnits.coherence.enabled && cleanUnits.coherence.level === "deep_thread");

    const hasAdoptUnit = (cleanUnits.research.enabled && cleanUnits.research.level === "external_adoption") ||
      (cleanUnits.project.enabled && cleanUnits.project.level === "external_adoption");

    return {
      mode: mode || "structured",
      paragraph: String(paragraphText || ""),
      units: cleanUnits,
      activeCount: activeSummaries.length,
      activeSummaries,
      rawLift: Number(rawLift.toFixed(4)),
      dampedLift: Number(dampedLift.toFixed(4)),
      derivedTraits: {
        personal_ownership: Boolean(cleanUnits.project.enabled || (cleanUnits.leadership.enabled && cleanUnits.leadership.level === "founder_scaled")),
        multi_year: Boolean(hasMultiYrUnit),
        recurring_responsibility: Boolean(cleanUnits.work_service.enabled || (cleanUnits.leadership.enabled && cleanUnits.leadership.level !== "active_1yr") || (cleanUnits.team.enabled && cleanUnits.team.level === "captain_principal")),
        thematic_coherence: Boolean(cleanUnits.coherence.enabled),
        research: Boolean(cleanUnits.research.enabled),
        institutional_adoption: Boolean(hasAdoptUnit)
      }
    };
  }

  function evaluateHolisticPortfolio(rawInput, majorHintText) {
    const raw = rawInput || {};
    const mode = String(raw.holisticMode || "").toLowerCase();

    if (mode === "paragraph") {
      return autoSenseHolisticParagraph(raw.holisticParagraph || "", majorHintText);
    }

    if (raw.holisticUnits && typeof raw.holisticUnits === "object") {
      return summarizeHolisticUnits(raw.holisticUnits, "structured", raw.holisticParagraph || "");
    }

    if (String(raw.holisticParagraph || "").trim().length > 0 && raw.traitOwnership === undefined && raw.traitResearch === undefined) {
      return autoSenseHolisticParagraph(raw.holisticParagraph, majorHintText);
    }

    // Backwards-compatible mapping from legacy trait booleans or imported activities[]
    const hasExplicitLegacyBooleans = [
      "traitOwnership", "traitMultiYear", "traitResponsibility",
      "traitCoherence", "traitResearch", "traitAdoption"
    ].some((k) => raw[k] !== undefined);

    if (hasExplicitLegacyBooleans) {
      const units = {};
      const own = Boolean(raw.traitOwnership);
      const multi = Boolean(raw.traitMultiYear);
      const resp = Boolean(raw.traitResponsibility);
      const coh = Boolean(raw.traitCoherence);
      const res = Boolean(raw.traitResearch);
      const adopt = Boolean(raw.traitAdoption);

      units.research = {
        enabled: res,
        level: adopt ? "external_adoption" : "published_mentored"
      };
      units.leadership = {
        enabled: multi,
        level: own ? "founder_scaled" : "multi_year_officer"
      };
      units.project = {
        enabled: own || (adopt && !res),
        level: (adopt && !res) ? "external_adoption" : (multi ? "multi_year_users" : "prototype_portfolio")
      };
      units.work_service = {
        enabled: resp,
        level: multi ? "multi_year_mentor" : "weekly_service"
      };
      units.team = {
        enabled: false,
        level: "multi_year_member"
      };
      units.coherence = {
        enabled: coh,
        level: multi ? "deep_thread" : "connected"
      };
      return summarizeHolisticUnits(units, "structured", "");
    }

    const acts = Array.isArray(raw.activities) ? raw.activities.filter((a) => a && (a.title || a.description || a.role)) : [];
    if (acts.length > 0) {
      const joined = acts.map((a) => `${a.role || ""} ${a.title || ""}: ${a.description || ""} (${a.years || 2} yrs)`).join(". ");
      return autoSenseHolisticParagraph(joined, majorHintText);
    }

    return summarizeHolisticUnits({}, "structured", "");
  }

  function normalizeProfile(raw) {
    const concorded = concordTranscriptToGpa4(raw);
    const gpa4 = concorded.gpa4;
    const gpaBasis = concorded.gpaBasis;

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

    // Evaluate Step 5 Standout Distinctions (up to 3) strictly separately from Step 6 Unified Holistic Portfolio.
    const distinctionsEval = assessDistinctionList(raw);
    const distinctionEval = distinctionsEval.primaryEval;
    const holisticEval = evaluateHolisticPortfolio(raw, raw.majorFreeText || raw.fieldCode || "");
    const acts = Array.isArray(raw.activities) ? raw.activities.filter((a) => a && (a.title || a.description)) : [];

    const awardTier = distinctionsEval.topTier;
    const hasExternalDistinction = Boolean(raw.traitDistinction) ||
      distinctionsEval.activeSlots.some((s) => s.inferredTraits.external_distinction);

    const rawMode = String(raw.fieldMode || (raw.fieldCode === "UNDECIDED" ? "undecided" : "single")).toLowerCase();
    const rawCandidates = Array.isArray(raw.candidateFieldCodes)
      ? Array.from(new Set(raw.candidateFieldCodes.map((c) => String(c || "").trim()).filter((c) => c && c !== "UNDECIDED")))
      : [];
    let fieldMode = "single";
    let fieldCode = raw.fieldCode || "GRP_CS";
    let candidateFieldCodes = rawCandidates;

    if (rawMode === "undecided" || (rawMode === "single" && fieldCode === "UNDECIDED")) {
      fieldMode = "undecided";
      fieldCode = "UNDECIDED";
    } else if (rawMode === "multi") {
      if (rawCandidates.length === 0) {
        fieldMode = "undecided";
        fieldCode = "UNDECIDED";
      } else if (rawCandidates.length === 1) {
        fieldMode = "single";
        fieldCode = rawCandidates[0];
      } else {
        fieldMode = "multi";
        fieldCode = rawCandidates[0];
      }
    }

    const rankingWeights = normalizeRankingWeights(raw.rankingWeights);

    return {
      fieldMode,
      fieldCode,
      candidateFieldCodes,
      rankingWeights,
      curriculum: concorded.curriculum,
      gpa4: clamp(gpa4, 1.8, 4.0),
      gpaW: raw.gpaW ? Number(raw.gpaW) : null,
      ibScore: raw.ibScore ? Number(raw.ibScore) : null,
      gpaBasis,
      satEq: testOptional ? null : clamp(satEq, 600, 1600),
      rawSat: raw.sat ? Number(raw.sat) : null,
      rawAct: actVal,
      testOptional,
      testBasis,
      apIbCount: concorded.defaultRigor,
      classRankBand: raw.classRankBand || "unranked",
      mathLevel: MATH_LEVEL_ORDER[raw.mathLevel] !== undefined ? raw.mathLevel : "calc_1",
      hasPhysics: raw.hasPhysics !== undefined ? Boolean(raw.hasPhysics) : true,
      hasChemistry: raw.hasChemistry !== undefined ? Boolean(raw.hasChemistry) : true,
      hasBiology: raw.hasBiology !== undefined ? Boolean(raw.hasBiology) : true,
      hasCsCourse: raw.hasCsCourse !== undefined ? Boolean(raw.hasCsCourse) : false,
      hasHumanitiesCore: raw.hasHumanitiesCore !== undefined ? Boolean(raw.hasHumanitiesCore) : true,
      foreignLanguageYears: raw.foreignLanguageYears !== undefined && raw.foreignLanguageYears !== "" ? Number(raw.foreignLanguageYears) : 3,
      artSupplement: raw.artSupplement || "none", // none | portfolio_ready | audition_ready
      citizenship: raw.citizenship || "us_domestic", // us_domestic | us_abroad | international
      homeState: (raw.homeState || "").toUpperCase().trim(),
      needsAid: Boolean(raw.needsAid),
      gender: (raw.gender || "unspecified").toLowerCase(),
      schoolType: raw.schoolType || "public",
      round: raw.round || "RD", // RD | EA | ED | ED0_SSEN
      legacy: Boolean(raw.hookLegacy),
      legacySchoolQuery: (raw.legacySchool || "").trim().toLowerCase(),
      athlete: Boolean(raw.hookAthlete),
      firstGen: Boolean(raw.hookFirstGen),
      urm: Boolean(raw.hookUrm),
      questbridge: Boolean(raw.hookQuestbridge),
      facultyChild: Boolean(raw.hookFaculty),
      awardTier,
      awardScopeInput: raw.awardTier || "auto",
      distinctionTitle: distinctionEval.title,
      distinctionDesc: distinctionEval.description,
      distinctionEval,
      distinctionsEval,
      holisticEval,
      activitiesCount: holisticEval.activeCount + distinctionsEval.count + acts.length,
      traits: {
        personal_ownership: holisticEval.derivedTraits.personal_ownership,
        multi_year: holisticEval.derivedTraits.multi_year,
        recurring_responsibility: holisticEval.derivedTraits.recurring_responsibility,
        thematic_coherence: holisticEval.derivedTraits.thematic_coherence,
        research: holisticEval.derivedTraits.research,
        external_distinction: hasExternalDistinction,
        institutional_adoption: holisticEval.derivedTraits.institutional_adoption
      },
      majorKeywords: (raw.majorFreeText || "").toLowerCase()
    };
  }

  const ALLIED_DISCIPLINE_CLUSTERS = {
    cs_comp: new Set(["engineering", "math_phys"]),
    engineering: new Set(["cs_comp", "math_phys"]),
    math_phys: new Set(["cs_comp", "engineering", "econ"]),
    econ: new Set(["business", "policy", "math_phys", "polisci_ir"]),
    business: new Set(["econ", "policy"]),
    policy: new Set(["econ", "polisci_ir", "humanities", "business"]),
    polisci_ir: new Set(["policy", "humanities", "econ"]),
    bio_chem: new Set(["health_nursing", "math_phys", "psych_social"]),
    health_nursing: new Set(["bio_chem", "psych_social"]),
    psych_social: new Set(["bio_chem", "humanities", "policy", "health_nursing"]),
    humanities: new Set(["polisci_ir", "policy", "psych_social", "arts_arch"]),
    arts_arch: new Set(["humanities", "engineering"])
  };

  function classifyMajorCluster(textOrTitle, cip2Hint, fieldCodeHint) {
    const code = String(fieldCodeHint || "");
    if (code === "UNDECIDED" || cip2Hint === "00") return "undecided";
    if (code === "GRP_CS" || cip2Hint === "11") return "cs_comp";
    if (code === "GRP_ENG_ALL" || cip2Hint === "14" || cip2Hint === "15") return "engineering";
    if (code === "GRP_ECON") return "econ";
    if (code === "GRP_BUS" || cip2Hint === "52") return "business";
    if (code === "GRP_POLICY" || cip2Hint === "44") return "policy";
    if (code === "GRP_POLISCI") return "polisci_ir";
    if (code === "GRP_BIO" || cip2Hint === "26") return "bio_chem";
    if (code === "GRP_MATH_STAT" || cip2Hint === "27") return "math_phys";

    const m = String(textOrTitle || "").toLowerCase().trim();
    if (!m || /\b(undecided|undeclared|unknown|liberal\s+arts|exploratory)\b/.test(m)) return "undecided";
    if (/\b(cs|comp\s*sci|computer\s+science|eecs|data\s+science|artificial\s+intelligence|machine\s+learning|cyber|informatics|computing|software)\b/.test(m)) return "cs_comp";
    if (/\b(engineering|mech\s*e|ece|electrical|aerospace|biomedical\s+eng|bioengineering|chemical\s+eng|civil\s+eng|computer\s+eng|industrial\s+eng|materials\s+science|robotics)\b/.test(m)) return "engineering";
    if (/\b(econ|economics|econometrics|political\s+economy)\b/.test(m)) return "econ";
    if (/\b(business|finance|wharton|management|marketing|accounting|commerce|entrepreneur)\b/.test(m)) return "business";
    if (/\b(public\s+policy|social\s+policy|urban\s+policy|urban\s+studies|public\s+affairs|spia)\b/.test(m)) return "policy";
    if (/\b(poli\s*sci|political\s+science|government|international\s+relations|international\s+affairs|global\s+affairs|law|legal)\b/.test(m)) return "polisci_ir";
    if (/\b(nursing|public\s+health|global\s+health|kinesiology|nutrition|pharmacy|allied\s+health|clinical)\b/.test(m)) return "health_nursing";
    if (/\b(bio|biology|biochem|neuro|neuroscience|molecular|genetics|pre[\s-]?med|chemistry|ecology|environmental\s+science)\b/.test(m)) return "bio_chem";
    if (/\b(math|mathematics|statistics|applied\s+math|physics|astrophysics|astronomy|geology)\b/.test(m)) return "math_phys";
    if (/\b(psych|psychology|cognitive\s+science|sociology|anthropology|criminology|human\s+development|education)\b/.test(m)) return "psych_social";
    if (/\b(architecture|fine\s+arts|visual\s+art|design|music|theatre|drama|film|cinema|dance|media\s+arts)\b/.test(m)) return "arts_arch";
    if (/\b(history|english|literature|philosophy|classics|linguistics|comparative|religion|french|spanish|german|east\s+asian|journalism|communications)\b/.test(m)) return "humanities";

    if (cip2Hint === "40") return "math_phys";
    if (cip2Hint === "51") return "health_nursing";
    if (cip2Hint === "42") return "psych_social";
    if (cip2Hint === "04" || cip2Hint === "50") return "arts_arch";
    if (["09", "16", "23", "24", "38", "54"].includes(cip2Hint)) return "humanities";
    if (cip2Hint === "45") return "polisci_ir";
    return "other";
  }

  function computePeerSimilarity(profile, fieldMeta, peer, ignoreTesting) {
    const ps = (peer && peer.stats) || {};
    const reasons = [];

    // 1. Major / Discipline Alignment (26% normal, 28% test-blind; supports Single, Undecided & Multi-Field N choices)
    const peerCluster = classifyMajorCluster(peer && peer.major, "", "");
    let userClusters = [];
    if (fieldMeta && Array.isArray(fieldMeta.subFields) && fieldMeta.subFields.length) {
      userClusters = Array.from(new Set(fieldMeta.subFields.map((sf) => classifyMajorCluster(sf.title, sf.cip2, sf.code))));
    } else {
      userClusters = [
        classifyMajorCluster(
          fieldMeta ? fieldMeta.title : profile.majorKeywords,
          fieldMeta ? fieldMeta.cip2 : "",
          profile.fieldCode
        )
      ];
    }

    let majorSim = 0.08;
    if (userClusters.includes("undecided")) {
      if (peerCluster === "undecided") {
        majorSim = 0.92;
        reasons.push("Exploratory / Undecided");
      } else {
        majorSim = 0.72;
        reasons.push("Multi-disciplinary peer");
      }
    } else if (userClusters.some((uc) => uc !== "other" && uc === peerCluster)) {
      majorSim = 1.0;
      reasons.push(userClusters.length > 1 ? "Matches selected field" : "Same field");
    } else if (peerCluster === "undecided") {
      majorSim = 0.34;
    } else if (userClusters.some((uc) => ALLIED_DISCIPLINE_CLUSTERS[uc] && ALLIED_DISCIPLINE_CLUSTERS[uc].has(peerCluster))) {
      majorSim = 0.68;
      reasons.push("Allied field");
    }

    // 2. Standardized Testing Proximity (26% normal, 0% test-blind)
    const peerActVal = ps.act ? Math.round(Number(ps.act)) : null;
    const peerSatEq = ps.sat ? Number(ps.sat) : (peerActVal && ACT_TO_SAT[peerActVal] ? ACT_TO_SAT[peerActVal] : null);
    let testSim = 0.22;
    if (!ignoreTesting) {
      if (profile.testOptional) {
        if (Boolean(ps.to)) {
          testSim = 0.94;
          reasons.push("Both Test-Optional");
        } else if (!peerSatEq) {
          testSim = 0.55;
        } else {
          testSim = 0.26;
        }
      } else if (profile.satEq) {
        if (peerSatEq) {
          const diff = Math.abs(profile.satEq - peerSatEq);
          if (diff <= 10) testSim = 1.0;
          else if (diff <= 30) testSim = 0.93;
          else if (diff <= 60) testSim = 0.80;
          else testSim = Math.max(0.04, Math.exp(-(diff - 30) / 85.0));
          if (diff <= 40) reasons.push(`Tests within ${Math.round(diff)} pts`);
        } else if (Boolean(ps.to)) {
          testSim = 0.16;
        } else {
          // Penalize missing test score so complete peer profiles rank ahead of partial posts
          testSim = 0.22;
        }
      }
    }

    // 3. Transcript 4.0-Index Proximity (24% normal, 36% test-blind)
    const peerGpa4 = ps.gpa ? Number(ps.gpa) : (ps.ib ? convertIbToGpa4(ps.ib, 45) : null);
    let gpaSim = 0.24;
    if (peerGpa4) {
      const gDiff = Math.abs(profile.gpa4 - peerGpa4);
      if (gDiff <= 0.03) gpaSim = 1.0;
      else if (gDiff <= 0.08) gpaSim = 0.91;
      else if (gDiff <= 0.15) gpaSim = 0.75;
      else gpaSim = Math.max(0.05, Math.exp(-(gDiff - 0.08) / 0.22));
      if (gDiff <= 0.08) reasons.push("Close GPA/Index");
    }

    // 4. Citizenship Pool & Hook Parity (14% normal, 20% test-blind)
    const uIntl = profile.citizenship === "international";
    const pIntl = Boolean(ps.intl);
    const citSim = uIntl === pIntl ? 1.0 : 0.18;

    const pHooks = new Set((ps.hooks || []).map((h) => String(h).toLowerCase()));
    const pAthlete = pHooks.has("athlete") || pHooks.has("recruited_athlete");
    const pLegacy = pHooks.has("legacy");
    const pFirstGen = pHooks.has("first_gen") || pHooks.has("fgli");
    let hookSim = 1.0;
    if (Boolean(profile.athlete) !== pAthlete) {
      hookSim = 0.08;
    } else {
      if (Boolean(profile.legacy) !== pLegacy) hookSim -= 0.35;
      if (Boolean(profile.firstGen) !== pFirstGen) hookSim -= 0.25;
      hookSim = Math.max(0.25, hookSim);
    }
    const poolSim = 0.55 * citSim + 0.45 * hookSim;
    if (citSim === 1.0 && hookSim >= 0.9) {
      reasons.push(uIntl ? "Intl pool match" : "Domestic pool match");
    }

    // 5. Extracurricular & Distinction Trait Alignment (10% normal, 16% test-blind)
    const pTraitArr = Array.isArray(peer && peer.traits) ? peer.traits : [];
    let traitSim = 0.42;
    if (pTraitArr.length > 0) {
      const pTraits = new Set(pTraitArr);
      let overlap = 0;
      ["external_distinction", "research", "recurring_responsibility", "personal_ownership"].forEach((tk) => {
        if (Boolean(profile.traits[tk]) === pTraits.has(tk)) overlap += 1;
      });
      traitSim = 0.25 + 0.75 * (overlap / 4.0);
      if (overlap >= 3) reasons.push("Similar activities");
    }

    const rawSim = ignoreTesting
      ? (0.28 * majorSim + 0.36 * gpaSim + 0.20 * poolSim + 0.16 * traitSim)
      : (0.26 * majorSim + 0.26 * testSim + 0.24 * gpaSim + 0.14 * poolSim + 0.10 * traitSim);

    const sim = clamp(rawSim, 0.05, 0.98);
    const matchPct = Math.round(sim * 100);
    return {
      sim,
      matchPct,
      reasons
    };
  }

  function findSimilarPeers(profile, fieldMetaOrSchool, schoolOrPeers, peersOrMax, maxOrIgnore, maybeIgnoreTesting) {
    // Support both 6-arg (profile, fieldMeta, schoolName, peers, maxPeers, ignoreTesting)
    // and legacy 5-arg (profile, schoolName, peers, maxPeers, ignoreTesting) signatures
    let fieldMeta = null;
    let schoolName = null;
    let peers = [];
    let maxPeers = 6;
    let ignoreTesting = false;

    if (Array.isArray(schoolOrPeers)) {
      schoolName = fieldMetaOrSchool;
      peers = schoolOrPeers;
      maxPeers = peersOrMax || 6;
      ignoreTesting = Boolean(maxOrIgnore);
    } else {
      fieldMeta = fieldMetaOrSchool;
      schoolName = schoolOrPeers;
      peers = peersOrMax || [];
      maxPeers = maxOrIgnore || 6;
      ignoreTesting = Boolean(maybeIgnoreTesting);
    }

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

      const simInfo = computePeerSimilarity(profile, fieldMeta, p, ignoreTesting);
      const sim = simInfo.sim;
      // Rank primarily by profile closeness (82%) with source verification confidence (18%) breaking ties
      const rankScore = sim * (0.82 + 0.18 * (p.conf || 0.5));
      // For empirical log-odds blending, require both high closeness and high verification confidence
      const effWeight = (p.conf || 0.5) * Math.pow(sim, 1.6);

      if (simInfo.matchPct >= (schoolName ? 48 : 55)) {
        scored.push({
          peer: p,
          sim,
          matchPct: simInfo.matchPct,
          matchReasons: simInfo.reasons,
          rankScore,
          effWeight,
          outcome: schoolDecision
        });
      }
    }
    scored.sort((a, b) => (b.rankScore - a.rankScore) || (b.effWeight - a.effWeight));
    return scored.slice(0, maxPeers || 6);
  }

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
