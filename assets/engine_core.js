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


  const CoreApi = {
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
  };
  global.CollegeChancesEngineCore = CoreApi;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = CoreApi;
  }
})(typeof window !== "undefined" ? window : globalThis);
