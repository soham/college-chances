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

    // Derive traits from free-text distinctive activity + entered activities + explicit trait checkboxes
    const distinctionEval = assessDistinctionText(raw);
    const acts = Array.isArray(raw.activities) ? raw.activities.filter((a) => a && (a.title || a.description)) : [];

    const hasOwnership = Boolean(raw.traitOwnership) || distinctionEval.inferredTraits.personal_ownership || acts.length >= 4;
    const hasMultiYear = Boolean(raw.traitMultiYear) || distinctionEval.inferredTraits.multi_year;
    const hasResponsibility = Boolean(raw.traitResponsibility) || distinctionEval.inferredTraits.recurring_responsibility;
    const hasCoherence = Boolean(raw.traitCoherence) || Boolean(distinctionEval.title || distinctionEval.description) || acts.filter((a) => a.relatedToMajor).length >= 2 || acts.length >= 5;
    const hasResearch = Boolean(raw.traitResearch) || distinctionEval.inferredTraits.research;
    const hasInstitutionalAdoption = Boolean(raw.traitAdoption) || distinctionEval.inferredTraits.institutional_adoption;

    const awardTier = distinctionEval.effectiveTier;
    const hasExternalDistinction = Boolean(raw.traitDistinction) || distinctionEval.inferredTraits.external_distinction;

    return {
      fieldCode: raw.fieldCode || "GRP_CS",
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
      round: raw.round || "RD", // ED | EA | RD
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
      activitiesCount: acts.length + (distinctionEval.title || distinctionEval.description ? 1 : 0),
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

    // 1. Major / Discipline Alignment (26% normal, 28% test-blind)
    const userCluster = classifyMajorCluster(
      fieldMeta ? fieldMeta.title : profile.majorKeywords,
      fieldMeta ? fieldMeta.cip2 : "",
      profile.fieldCode
    );
    const peerCluster = classifyMajorCluster(peer && peer.major, "", "");
    let majorSim = 0.08;
    if (userCluster !== "other" && peerCluster === userCluster) {
      majorSim = 1.0;
      reasons.push("Same field");
    } else if (peerCluster === "undecided") {
      majorSim = 0.28;
    } else if (ALLIED_DISCIPLINE_CLUSTERS[userCluster] && ALLIED_DISCIPLINE_CLUSTERS[userCluster].has(peerCluster)) {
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
    if (profile.distinctionEval && profile.distinctionEval.specificityBonus > 0) {
      holisticDelta += profile.distinctionEval.specificityBonus * selectiveWeight;
    }

    logOdds += holisticDelta;
    if (Math.abs(holisticDelta) >= 0.03) {
      const distNote = profile.distinctionEval && profile.distinctionEval.title
        ? `${profile.distinctionEval.domainLabel} (${profile.distinctionEval.tierLabel})`
        : "Outside honors, research output, and recurring duties";
      factors.push({
        label: "Activities, Research & Distinctive Achievement",
        impact: `${holisticDelta >= 0 ? "+" : ""}${holisticDelta.toFixed(2)} log-odds`,
        detail: `${distNote}; calibrated from 3,901 confidence-weighted peer outcomes.`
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
    const matchedPeers = findSimilarPeers(profile, fieldMeta, school.name, crowdsourced ? crowdsourced.peers : [], 5, school.test_policy === "test_blind");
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
      matchedPeers
    };
  }

  function rankFieldForProfile(catalog, crowdsourced, rawProfile) {
    const profile = normalizeProfile(rawProfile);
    const fieldMeta = (catalog.fields || []).find((f) => f.code === profile.fieldCode) || catalog.fields[0];
    if (!fieldMeta) return null;

    const fieldPrereqReadiness = evaluateFieldPrereqReadiness(fieldMeta, profile, catalog);

    const evaluated = fieldMeta.programs.map((row) => {
      const sch = catalog.schools[row[0]];
      return evaluateSchoolForProfile(sch, row, fieldMeta, profile, crowdsourced, catalog);
    });

    const top20 = evaluated.filter((e) => e.fieldRank <= 20);
    const top20ByChance = [...top20].sort((a, b) => (b.prob - a.prob) || (a.fieldRank - b.fieldRank));

    // Realistic Backups: drawn from any program in the field's Top 21-100 (or Top 20 if one qualifies!) where isBackup === true
    const qualifiedBackups = evaluated
      .filter((e) => e.eligible && e.isBackup)
      .sort((a, b) => (b.fieldScore - a.fieldScore) || (b.prob - a.prob));

    // Also surface "Targets / Next-Closest Options (#21-#60)" and "Disqualified Trap Backups"
    // Include Top-20 public flagships with >=22% campus admit rates that enforce restricted direct-admit major caps (such as UIUC, UW Seattle, and UT Austin CS) so families never mistake them for backups!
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

    // Top overall peer matches across all schools for this applicant
    const globalPeers = findSimilarPeers(profile, fieldMeta, null, crowdsourced ? crowdsourced.peers : [], 12, false);

    return {
      profile,
      fieldMeta,
      fieldPrereqReadiness,
      top20ByRank: top20,
      top20ByChance,
      qualifiedBackups: qualifiedBackups.slice(0, 12),
      targetsOutsideTop20,
      trapDisqualified: trapDisqualified.slice(0, 10),
      globalPeers
    };
  }

  global.CollegeChancesEngine = {
    ACT_TO_SAT,
    MATH_LEVEL_ORDER,
    MATH_LEVEL_LABELS,
    DISTINCTION_TIER_LABELS,
    convertIbToGpa4,
    parseAlevelString,
    concordTranscriptToGpa4,
    assessDistinctionText,
    computePeerSimilarity,
    findSimilarPeers,
    normalizeProfile,
    evaluateFieldPrereqReadiness,
    evaluateSchoolSubjectGates,
    evaluateSchoolForProfile,
    rankFieldForProfile
  };
})(typeof window !== "undefined" ? window : globalThis);
