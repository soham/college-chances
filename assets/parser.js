/* Full r/collegeresults Markdown & Plain-Text Profile Parser.
 *
 * Extracts demographics, hooks (safely stripping template prompt hints),
 * intended major -> best matching federal CIP or canonical field code,
 * SAT/ACT/GPA/IB/AP rigor, tiered awards, up to 10 structured activities,
 * and decision outcomes.
 */

(function (global) {
  "use strict";

  const STATE_ABBRS = {
    alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA",
    colorado: "CO", connecticut: "CT", delaware: "DE", florida: "FL", georgia: "GA",
    hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
    kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
    massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS",
    missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH",
    "new jersey": "NJ", "new mexico": "NM", "new york": "NY", "north carolina": "NC",
    "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA",
    "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN",
    texas: "TX", utah: "UT", vermont: "VT", virginia: "VA", washington: "WA",
    "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "district of columbia": "DC"
  };

  const VALID_STATE_CODES = new Set(Object.values(STATE_ABBRS));

  function matchFieldCode(majorText, catalogFields) {
    if (!majorText) return "UNDECIDED";
    if (!Array.isArray(catalogFields) || !catalogFields.length) return "GRP_ECON";
    const m = majorText.toLowerCase().trim();

    if (/^(?:undecided|undeclared|exploratory|unknown|open|none|n\/?a|not\s+sure|liberal\s+arts)$/i.test(m)) {
      return catalogFields.some((f) => f.code === "UNDECIDED") ? "UNDECIDED" : "GRP_POLISCI";
    }

    // High-precision shortcuts for common r/collegeresults major phrasings
    if (/\b(cs|comp\s*sci|computer\s+science|eecs|artificial\s+intelligence|software)\b/.test(m) && !/\beconomics\s+and\s+computer\b/.test(m)) {
      return "GRP_CS";
    }
    if (/\b(public\s+policy|social\s+policy|urban\s+policy|spia|mpp)\b/.test(m)) {
      return "GRP_POLICY";
    }
    if (/\b(econ|economics|econometrics|political\s+economy)\b/.test(m)) {
      return "GRP_ECON";
    }
    if (/\b(poli\s*sci|political\s+science|government|international\s+relations|international\s+affairs|\bir\b)\b/.test(m)) {
      return "GRP_POLISCI";
    }
    if (/\b(finance|business|wharton|management|marketing|accounting|commerce)\b/.test(m)) {
      return "GRP_BUS";
    }
    if (/\b(mechanical\s+eng)/.test(m)) return findCipOrFallback("1419", "GRP_ENG_ALL", catalogFields);
    if (/\b(electrical\s+eng|ece\b)/.test(m)) return findCipOrFallback("1410", "GRP_ENG_ALL", catalogFields);
    if (/\b(aerospace|aeronautical)/.test(m)) return findCipOrFallback("1402", "GRP_ENG_ALL", catalogFields);
    if (/\b(biomedical\s+eng|bioengineering|\bbme\b)/.test(m)) return findCipOrFallback("1405", "GRP_ENG_ALL", catalogFields);
    if (/\b(chemical\s+eng|\bcheme\b)/.test(m)) return findCipOrFallback("1407", "GRP_ENG_ALL", catalogFields);
    if (/\b(civil\s+eng)/.test(m)) return findCipOrFallback("1408", "GRP_ENG_ALL", catalogFields);
    if (/\b(computer\s+eng)/.test(m)) return findCipOrFallback("1409", "GRP_ENG_ALL", catalogFields);
    if (/\b(industrial\s+eng|operations\s+research)/.test(m)) return findCipOrFallback("1435", "GRP_ENG_ALL", catalogFields);
    if (/\b(engineering)\b/.test(m)) return "GRP_ENG_ALL";
    if (/\b(neuroscience|neurobiology)\b/.test(m)) return findCipOrFallback("2615", "GRP_BIO", catalogFields);
    if (/\b(biochem|molecular\s+bio)\b/.test(m)) return findCipOrFallback("2602", "GRP_BIO", catalogFields);
    if (/\b(bio|biology|pre[\s-]?med|biomedical)\b/.test(m)) return "GRP_BIO";
    if (/\b(math|mathematics|statistics|applied\s+math|data\s+science)\b/.test(m)) return "GRP_MATH_STAT";
    if (/\b(nursing|\brn\b)\b/.test(m)) return findCipOrFallback("5138", "GRP_BIO", catalogFields);
    if (/\b(psych|psychology)\b/.test(m)) return findCipOrFallback("4201", "GRP_BIO", catalogFields);
    if (/\b(physics)\b/.test(m)) return findCipOrFallback("4008", "GRP_MATH_STAT", catalogFields);
    if (/\b(chemistry)\b/.test(m)) return findCipOrFallback("4005", "GRP_BIO", catalogFields);
    if (/\b(history)\b/.test(m)) return findCipOrFallback("5401", "GRP_POLISCI", catalogFields);
    if (/\b(english|literature|creative\s+writing)\b/.test(m)) return findCipOrFallback("2301", "GRP_POLISCI", catalogFields);
    if (/\b(philosophy)\b/.test(m)) return findCipOrFallback("3801", "GRP_POLISCI", catalogFields);
    if (/\b(architecture)\b/.test(m)) return findCipOrFallback("0402", "GRP_ENG_ALL", catalogFields);

    // Token overlap fallback across all 330 federal fields
    const tokens = m.split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
    let bestCode = catalogFields[0].code;
    let bestScore = 0;
    for (let i = 0; i < catalogFields.length; i++) {
      const f = catalogFields[i];
      const ft = f.title.toLowerCase();
      let sc = 0;
      tokens.forEach((tok) => {
        if (ft.includes(tok)) sc += tok.length;
      });
      if (sc > bestScore) {
        bestScore = sc;
        bestCode = f.code;
      }
    }
    return bestCode;
  }

  function findCipOrFallback(cip4, fallback, catalogFields) {
    const code = `CIP_${cip4}`;
    return catalogFields.some((f) => f.code === code) ? code : fallback;
  }

  function extractSection(text, headerRegex, stopRegex) {
    const lines = text.split(/\r?\n/);
    let capturing = false;
    const buf = [];
    for (let i = 0; i < lines.length; i++) {
      const cleanLine = lines[i].replace(/^[\s#*>\-_]+/, "").trim();
      if (!capturing) {
        if (headerRegex.test(cleanLine)) {
          capturing = true;
          const afterColon = cleanLine.split(/:\s*/).slice(1).join(": ").trim();
          if (afterColon && !/^\(/.test(afterColon)) buf.push(afterColon);
        }
      } else {
        if (stopRegex.test(cleanLine)) break;
        buf.push(lines[i]);
      }
    }
    return buf.join("\n").trim();
  }

  function parseRedditProfile(rawText, catalogFields) {
    const text = String(rawText || "");
    const out = {
      gender: "unspecified",
      citizenship: "us_domestic",
      homeState: "",
      schoolType: "public",
      needsAid: false,
      round: "RD",
      hookLegacy: false,
      legacySchool: "",
      hookAthlete: false,
      hookFirstGen: false,
      hookUrm: false,
      hookQuestbridge: false,
      hookFaculty: false,
      majorFreeText: "",
      fieldCode: "GRP_CS",
      curriculum: "us_4_0",
      gpaUw: "",
      gpaW: "",
      percentGrade: "",
      alevelGrades: "",
      gcseTopCount: "",
      india10Pct: "",
      india11Pct: "",
      india12Pct: "",
      ibScore: "",
      ibMaxScale: 45,
      cegepRScore: "",
      bacScore20: "",
      abiturScore: "",
      gaokaoScore: "",
      gaokaoMax: 750,
      atarScore: "",
      score10: "",
      swissScore6: "",
      customScore: "",
      customMax: "",
      customPass: "",
      customTopDecile: "",
      customInverted: false,
      sat: "",
      act: "",
      testOptional: false,
      apIbCount: 8,
      classRankBand: "unranked",
      mathLevel: "calc_1",
      hasPhysics: true,
      hasChemistry: true,
      hasBiology: true,
      hasCsCourse: false,
      hasHumanitiesCore: true,
      foreignLanguageYears: 3,
      artSupplement: "none",
      awardTier: "auto",
      distinctionTitle: "",
      distinctionDesc: "",
      distinctionTitle2: "",
      distinctionDesc2: "",
      awardTier2: "auto",
      distinctionTitle3: "",
      distinctionDesc3: "",
      awardTier3: "auto",
      holisticMode: "paragraph",
      holisticParagraph: "",
      awardsText: "",
      activities: [],
      decisionsText: "",
      acceptedSchools: [],
      waitlistedSchools: [],
      rejectedSchools: []
    };

    if (!text.trim()) return out;

    // Gender
    const genderLine = (text.match(/\*?\*?Gender\*?\*?\s*[:\-]\s*([^\n]+)/i) || [])[1] || "";
    if (/\b(female|woman|girl|\bf\b)\b/i.test(genderLine)) out.gender = "female";
    else if (/\b(male|man|boy|\bm\b)\b/i.test(genderLine)) out.gender = "male";
    else if (/\b(non[\s-]?binary|nb|enby)\b/i.test(genderLine)) out.gender = "nonbinary";

    // Residence / Citizenship
    const resLine = (text.match(/\*?\*?(?:Residence|Location|Demographics|Country)\*?\*?\s*[:\-]\s*([^\n]+)/i) || [])[1] || text.slice(0, 600);
    if (/\b(u\.?s\.?\s*citizen\s*(?:living|studying|residing)?\s*(?:abroad|outside|in\s+[A-Za-z]+)|american\s+abroad|dual\s+citizen\s+abroad)\b/i.test(text)) {
      out.citizenship = "us_abroad";
    } else if (/\b(international|intl|non[\s-]?us\s+citizen|indian\s+citizen|chinese\s+international|canadian|uk\s+student)\b/i.test(resLine)) {
      out.citizenship = "international";
    }

    // U.S. State extraction
    const stateMatch = resLine.match(/\b([A-Z]{2})\b/);
    if (stateMatch && VALID_STATE_CODES.has(stateMatch[1]) && out.citizenship === "us_domestic") {
      out.homeState = stateMatch[1];
    } else {
      for (const [sname, abbr] of Object.entries(STATE_ABBRS)) {
        if (new RegExp(`\\b${sname}\\b`, "i").test(resLine)) {
          out.homeState = abbr;
          break;
        }
      }
    }

    // Income / Aid
    const incLine = (text.match(/\*?\*?(?:Income(?:\s+Bracket)?|Financial\s+Aid)\*?\*?\s*[:\-]\s*([^\n]+)/i) || [])[1] || "";
    if (/\b(need(?:s|ing)?\s+(?:full\s+)?aid|low[\s-]?income|fgli|pell|questbridge|efc\s*0|<\s*\$?[6789]0k|\$[234567]0,000)\b/i.test(`${incLine} ${text.slice(0, 500)}`)) {
      if (!/\b(no\s+(?:financial\s+)?aid|full[\s-]?pay|don'?t\s+need\s+aid)\b/i.test(incLine)) {
        out.needsAid = true;
      }
    }

    // School Type
    const typeLine = (text.match(/\*?\*?Type\s+of\s+School\*?\*?\s*[:\-]\s*([^\n]+)/i) || [])[1] || "";
    if (/\b(magnet|charter)\b/i.test(typeLine)) out.schoolType = "magnet";
    else if (/\b(private|independent|boarding|feeder|parochial)\b/i.test(typeLine)) out.schoolType = "private";
    else if (/\b(international)\b/i.test(typeLine)) out.schoolType = "international";

    // Class Rank detection
    const rankLine = (text.match(/\*?\*?Class\s+Rank\*?\*?\s*[:\-]\s*([^\n]+)/i) || [])[1] || "";
    if (rankLine && !/\b(unranked|none|n\/?a|doesn'?t\s+rank|does\s+not\s+rank)\b/i.test(rankLine)) {
      const frac = rankLine.match(/\b(\d{1,3})\s*\/\s*(\d{2,4})\b/);
      const topPct = rankLine.match(/\btop\s*(\d{1,2}(?:\.\d)?)\s*%/i);
      if (/\b(valedictorian|salutatorian)\b/i.test(rankLine)) {
        out.classRankBand = "top_1";
      } else if (frac && Number(frac[2]) > 0) {
        const pct = (Number(frac[1]) / Number(frac[2])) * 100;
        if (pct <= 1.5) out.classRankBand = "top_1";
        else if (pct <= 5.5) out.classRankBand = "top_5";
        else if (pct <= 10.5) out.classRankBand = "top_10";
        else if (pct <= 25.5) out.classRankBand = "top_25";
      } else if (topPct) {
        const pct = Number(topPct[1]);
        if (pct <= 1.5) out.classRankBand = "top_1";
        else if (pct <= 5.5) out.classRankBand = "top_5";
        else if (pct <= 10.5) out.classRankBand = "top_10";
        else if (pct <= 25.5) out.classRankBand = "top_25";
      }
    }

    // Hooks (strip parenthetical prompt headers FIRST so template prompt words never false-trigger!)
    const hookMatch = text.match(/\*?\*?Hooks?\s*(?:\([^)\n]{0,120}\))?\*?\*?\s*[:\-]\s*([^\n]+)/i);
    if (hookMatch) {
      const hookVal = hookMatch[1].replace(/\([^)]*\)/g, " ").trim();
      if (!/^(?:none|n\/?a|nope|no\s+hooks?|nothing|unhooked)\b/i.test(hookVal)) {
        if (/\blegacy\b/i.test(hookVal)) {
          out.hookLegacy = true;
          const legSch = hookVal.match(/legacy\s+(?:at|to|for)\s+([A-Za-z &]+)/i);
          if (legSch) out.legacySchool = legSch[1].trim();
        }
        if (/\b(recruited|athlete|athletic)\b/i.test(hookVal)) out.hookAthlete = true;
        if (/\b(first[\s-]?gen|fgli)\b/i.test(hookVal)) out.hookFirstGen = true;
        if (/\b(urm|underrepresented|black|african|hispanic|latino|indigenous|native)\b/i.test(hookVal) && !/\bnon[\s-]?urm\b/i.test(hookVal)) out.hookUrm = true;
        if (/\b(quest\s*bridge|\bqb\b)\b/i.test(hookVal)) out.hookQuestbridge = true;
        if (/\b(faculty|staff)\b/i.test(hookVal)) out.hookFaculty = true;
      }
    }

    // Intended Major
    const majMatch = text.match(/\*?\*?Intended\s+Major(?:\(s\))?\*?\*?\s*[:\-]\s*([^\n]+)/i);
    if (majMatch) {
      out.majorFreeText = majMatch[1].replace(/[*_`]/g, "").trim();
      out.fieldCode = matchFieldCode(out.majorFreeText, catalogFields);
      if (out.fieldCode === "UNDECIDED") {
        out.fieldMode = "undecided";
      }
    }

    // Multi-Curriculum Transcript Grade Detection (supports all 14 secondary school systems)
    const wMatch = text.match(/(?:\bW\b|Weighted)[^\n\d]{0,18}([345]\.\d{1,3})\b/i) ||
                   text.match(/\b([45]\.\d{1,3})\s*(?:W|weighted)\b/i);
    if (wMatch) out.gpaW = wMatch[1];

    const abMatch = text.match(/\bAbitur\s*[:=\-]?\s*([1-3]\.\d|4\.0)\b/i) || text.match(/\b([1-2]\.\d)\s*Abitur\b/i);
    const bacMatch = text.match(/\b(?:French\s+Bac|Baccalaureat|Baccalauréat|Moyenne)[^\n\d]{0,18}(1\d(?:\.\d{1,2})?|20(?:\.0)?)\s*\/\s*20\b/i);
    const atarMatch = text.match(/\bATAR\s*[:=\-]?\s*(9\d(?:\.\d{1,2})?|8\d(?:\.\d{1,2})?)\b/i) || text.match(/\b(9\d\.\d{2})\s*ATAR\b/i);
    const alevelMatch = text.match(/\b(?:A[\s\-]?Levels?|GCE|Predicted\s+A[\s\-]?Levels?)\s*[:=\-]\s*([1-6]?\s*A\*[A\*ABCDE,\s\/]{0,24}|(?:A\*|[ABC]){3,5})\b/i) ||
                        text.match(/\b([345]\s*A\*s?|(?:A\*){2,4}[AB]?)\s*(?:at\s+|in\s+|predicted\s+)?A[\s\-]?Levels?\b/i);
    const ibMatch = text.match(/\bIB(?:DP|\s+Predicted|\s+Score|\s+Diploma)?\s*[:=\-]?\s*([234]\d)\s*\/\s*(45|42)\b/i) ||
                    text.match(/\b([34]\d)\s*\/\s*(45|42)\s*IB\b/i);
    const cegepMatch = text.match(/\b(?:R[\s\-]?Score|Cote\s+R)\s*[:=\-]?\s*([23]\d(?:\.\d{1,2})?)\b/i);
    const gaokaoMatch = text.match(/\bGaokao[^\n\d]{0,14}([4567]\d{2})(?:\s*\/\s*(750))?\b/i);
    const swissMatch = text.match(/\bMatura[^\n\d]{0,14}([45]\.\d{1,2}|6\.0)\b/i);
    const uwMatch = text.match(/(?:UW|Unweighted)[^\n\d]{0,18}([23]\.\d{1,3}|4\.0{0,3})\b/i) ||
                    text.match(/\b([23]\.\d{1,3}|4\.0{1,3})\s*(?:\/\s*4\.0+)?\s*(?:UW|unweighted)/i) ||
                    text.match(/\*?\*?GPA\*?\*?\s*[:\-]\s*([23]\.\d{1,2}|4\.0{0,2})\s*(?:UW|\(|\/|\n|$)/i);
    const usCustomMatch = text.match(/\b(\d{1,2}\.\d{1,2})\s*\/\s*(4\.33|4\.3|5\.0|6\.0|12\.0)\s*(?:UW|unweighted)\b/i);

    if (abMatch) {
      out.curriculum = "german_abitur";
      out.abiturScore = abMatch[1] || abMatch[2];
      out.apIbCount = 9;
    } else if (bacMatch) {
      out.curriculum = "french_bac";
      out.bacScore20 = bacMatch[1];
      out.apIbCount = 9;
    } else if (atarMatch) {
      out.curriculum = "australia_atar";
      out.atarScore = atarMatch[1] || atarMatch[2];
      out.apIbCount = 8;
    } else if (alevelMatch) {
      out.curriculum = "uk_alevel";
      out.alevelGrades = (alevelMatch[1] || alevelMatch[2]).trim();
      const gcseM = text.match(/\b(\d{1,2})\s*(?:x\s*)?(?:9s|9\/8s|A\*s?)\s*(?:at\s+|in\s+)?(?:I?GCSE)/i) ||
                    text.match(/\bI?GCSEs?\s*[:=\-]\s*(\d{1,2})\s*(?:9s|A\*s)/i);
      if (gcseM) out.gcseTopCount = gcseM[1];
      out.apIbCount = 9;
    } else if (/\b(CBSE|CISCE|ISC|ICSE|State\s+Board)\b/i.test(text) && !uwMatch && !ibMatch) {
      out.curriculum = "india_board";
      const c10 = text.match(/\b(?:10th|Class\s*10|X|ICSE)[^\d\n]{0,14}(8\d(?:\.\d)?|9\d(?:\.\d)?)\s*%/i);
      const c11 = text.match(/\b(?:11th|Class\s*11|XI)[^\d\n]{0,14}(7\d(?:\.\d)?|8\d(?:\.\d)?|9\d(?:\.\d)?)\s*%/i);
      const c12 = text.match(/\b(?:12th|Class\s*12|XII|ISC|Predicted)[^\d\n]{0,16}(8\d(?:\.\d)?|9\d(?:\.\d)?)\s*%/i);
      const anyPct = text.match(/\b(8\d(?:\.\d)?|9\d(?:\.\d)?)\s*%/);
      if (c10) out.india10Pct = c10[1];
      if (c11) out.india11Pct = c11[1];
      if (c12) out.india12Pct = c12[1];
      else if (anyPct) out.india12Pct = anyPct[1];
      out.apIbCount = 8;
    } else if (ibMatch) {
      out.curriculum = "ib_diploma";
      out.ibScore = ibMatch[1] || ibMatch[3];
      out.ibMaxScale = Number(ibMatch[2] || ibMatch[4] || 45);
      out.apIbCount = 10;
    } else if (cegepMatch) {
      out.curriculum = "canada_pct";
      out.cegepRScore = cegepMatch[1];
      out.apIbCount = 9;
    } else if (gaokaoMatch) {
      out.curriculum = "china_gaokao";
      out.gaokaoScore = gaokaoMatch[1];
      out.gaokaoMax = 750;
      out.apIbCount = 9;
    } else if (swissMatch) {
      out.curriculum = "swiss_6";
      out.swissScore6 = swissMatch[1];
      out.apIbCount = 9;
    } else if (usCustomMatch) {
      out.curriculum = "us_custom_scale";
      out.customScore = usCustomMatch[1];
      out.customMax = usCustomMatch[2];
    } else if (uwMatch) {
      out.curriculum = "us_4_0";
      out.gpaUw = uwMatch[1];
    } else {
      const p100 = text.match(/\b(8\d(?:\.\d{1,2})?|9\d(?:\.\d{1,2})?|100)\s*(?:\/\s*100\b|%\s*(?:UW|unweighted|average|avg|OSSD|Ontario)?)/i);
      const s10 = text.match(/\b([789]\.\d{1,2}|10\.0)\s*\/\s*10(?:\.0)?\b/);
      if (p100) {
        out.percentGrade = p100[1];
        out.curriculum = /\b(Ontario|OSSD|Canada|Alberta|BC|British\s+Columbia)\b/i.test(text) ? "canada_pct" : "us_100";
      } else if (s10) {
        out.curriculum = "scale_10";
        out.score10 = s10[1];
      }
    }

    // Rigor (# of APs / Dual Enrollment) override if explicitly stated
    const apCountMatch = text.match(/\b(\d{1,2})\s*(?:APs?|AP\s+courses)\b/i);
    if (apCountMatch) {
      out.apIbCount = Math.min(24, Number(apCountMatch[1]));
    }

    // Subject Coursework & Major Prerequisite Extraction across all curricula
    if (/\b(calc(?:ulus)?\s*bc|multivariable|linear\s+algebra|diff(?:erential)?\s*eq|further\s+math(?:s|ematics)?|math(?:s|ematics)?\s*aa\s*hl|analysis\s*(?:&|and)\s*approaches\s*hl|maths?\s+expertes|mathe(?:matik)?\s*(?:lk|leistungskurs)|maths?\s+extension\s*[12]|\bpcm\b|\bpcbm\b|\bpcmb\b|\busamo\b|\baime\b)\b/i.test(text)) {
      out.mathLevel = "advanced_calc";
    } else if (/\b(calc(?:ulus)?\s*ab|ap\s+calc\b|honors\s+calc|a[\s\-]?level\s+math|math(?:s|ematics)?\s*(?:aa\s*sl|ai\s*hl)|mcv4u|sp[eé]cialit[eé]\s+math|\bcalculus\b)\b/i.test(text)) {
      out.mathLevel = "calc_1";
    }

    // Indian stream detection (PCM, PCB, PCMB, Commerce, Humanities)
    if (/\bPCB\b/.test(text) && !/\bPCMB\b/.test(text)) {
      out.hasPhysics = true;
      out.hasChemistry = true;
      out.hasBiology = true;
      if (!/\bmath/i.test(text)) out.mathLevel = "precalc_trig";
    } else if (/\bPCM\b/.test(text) && !/\bPCMB\b/.test(text)) {
      out.hasPhysics = true;
      out.hasChemistry = true;
      out.mathLevel = "advanced_calc";
      if (!/\bbio(?:logy)?\b/i.test(text)) out.hasBiology = false;
    } else if (/\b(commerce\s+stream|commerce\s+without\s+math|humanities\s+stream)\b/i.test(text)) {
      out.hasPhysics = false;
      out.hasChemistry = false;
      out.hasBiology = false;
      if (/\bwithout\s+math/i.test(text)) out.mathLevel = "precalc_trig";
    }

    // UK A-Level named subject list detection (e.g. "A-Levels: A*A*A in Maths, Further Maths, Physics")
    const alevelSubjLine = (text.match(/\bA[\s\-]?Levels?[^\n]{0,30}\bin\s+([^\n]+)/i) || [])[1] || "";
    if (alevelSubjLine) {
      const hasAlMath = /\bmath/i.test(alevelSubjLine);
      const hasAlFurther = /\bfurther\s+math/i.test(alevelSubjLine);
      out.mathLevel = hasAlFurther ? "advanced_calc" : (hasAlMath ? "calc_1" : "precalc_trig");
      out.hasPhysics = /\bphys/i.test(alevelSubjLine);
      out.hasChemistry = /\bchem/i.test(alevelSubjLine);
      out.hasBiology = /\bbio/i.test(alevelSubjLine);
      out.hasHumanitiesCore = /\b(hist|eng|lit|pol|gov|econ|phil|geog|psych|sociol|law|classics|french|spanish|german|art)\b/i.test(alevelSubjLine);
    }

    // Explicit negative / capped coursework disclosures
    if (/\b(no\s+calc(?:ulus)?|didn'?t\s+take\s+calc(?:ulus)?|highest\s+math\s*[:=\-]?\s*(?:pre[\s\-]?calc|trigonometry|ap\s+stat|statistics)|math\s*ai\s*sl)\b/i.test(text)) {
      out.mathLevel = "precalc_trig";
    }
    if (/\b(highest\s+math\s*[:=\-]?\s*(?:algebra\s*(?:2|ii)|geometry|integrated\s+math\s*[23])|no\s+pre[\s\-]?calc)\b/i.test(text)) {
      out.mathLevel = "alg2_or_lower";
    }
    if (/\b(no\s+physics|didn'?t\s+take\s+physics|skipped\s+physics)\b/i.test(text)) out.hasPhysics = false;
    if (/\b(no\s+chem(?:istry)?|didn'?t\s+take\s+chem(?:istry)?|skipped\s+chem(?:istry)?)\b/i.test(text)) out.hasChemistry = false;
    if (/\b(no\s+bio(?:logy)?|didn'?t\s+take\s+bio(?:logy)?|skipped\s+bio(?:logy)?)\b/i.test(text)) out.hasBiology = false;
    if (/\b(ap\s+cs|ap\s+computer\s+science|a[\s\-]?level\s+(?:cs|computer\s+science)|ib\s+computer\s+science|\busaco\b)\b/i.test(text)) {
      out.hasCsCourse = true;
    }

    // Foreign Language years detection
    const flMatch = text.match(/\b([0-5])\s*(?:\+\s*)?(?:yrs?|years?)\s+(?:of\s+)?(?:foreign|world|spanish|french|german|latin|mandarin|chinese|japanese)\b/i);
    if (flMatch) {
      out.foreignLanguageYears = Math.min(4, Number(flMatch[1]));
    } else if (/\b(no\s+foreign\s+language|no\s+world\s+language)\b/i.test(text)) {
      out.foreignLanguageYears = 0;
    } else if (/\b(ap\s+(?:spanish|french|german|latin|chinese|japanese)|bilingual|ib\s+lang(?:uage)?\s*b)\b/i.test(text)) {
      out.foreignLanguageYears = 4;
    }

    // Creative Portfolio / Performing Arts Audition detection
    if (/\b(art\s+portfolio|design\s+portfolio|architecture\s+portfolio|visual\s+portfolio|film\s+portfolio|slideroom)\b/i.test(text)) {
      out.artSupplement = "portfolio_ready";
    } else if (/\b(conservatory\s+audition|music\s+audition|drama\s+audition|theatre\s+audition|dance\s+audition|prescreen\s+audition|all[\s\-]?state\s+(?:orchestra|band|choir|jazz))\b/i.test(text)) {
      out.artSupplement = "audition_ready";
    }

    // SAT / ACT / Test-Optional
    const satMatch = text.match(/\*?\*?SAT\s*I?\*?\*?\s*[:\-]?\s*(1[0-5]\d0|1600)\b/i) ||
                     text.match(/\b(1[1-5]\d0|1600)\s*SAT\b/i);
    if (satMatch) out.sat = satMatch[1];

    const actMatch = text.match(/\*?\*?ACT\*?\*?\s*[:\-]?\s*(2\d|3[0-6])\b/i) ||
                     text.match(/\b(2[4-9]|3[0-6])\s*ACT\b/i);
    if (actMatch) out.act = actMatch[1];

    if (!out.sat && !out.act && /\btest[\s-]?optional\b/i.test(text)) {
      out.testOptional = true;
    }

    // Extracurriculars Section (up to 10 items)
    const ecSec = extractSection(
      text,
      /^(?:Extracurriculars?(?:\s*\(include\s+leadership[^)]*\))?|Activities)\b/i,
      /^(?:Awards?(?:\/Honors)?|Honors|Letters\s+of\s+Recommendation|LORs?|Interviews?|Essays?|Decisions?|Acceptances?|Results?)\b/i
    );
    if (ecSec) {
      const ecLines = ecSec
        .split(/\r?\n/)
        .map((l) => l.replace(/^\s*(?:\d+[\.\)\-:]|[\*\-•])\s*/, "").replace(/\*\*/g, "").trim())
        .filter((l) => l.length >= 6);
      ecLines.slice(0, 10).forEach((line) => {
        const parts = line.split(/[:\-–]\s*/);
        const roleTitle = parts[0] || line.slice(0, 50);
        const desc = parts.slice(1).join(": ") || line;
        const yrsMatch = line.match(/\b([1-5])\s*(?:yrs?|years?)\b/i);
        let category = "club_leadership";
        if (/\b(research|lab|paper|journal|professor|brief|dataset)\b/i.test(line)) category = "research";
        else if (/\b(job|work|family|care|cashier|intern|paid|restaurant|retail)\b/i.test(line)) category = "work_family";
        else if (/\b(tutor|coach|mentor|volunteer|nonprofit|service|clinic)\b/i.test(line)) category = "service_coaching";
        else if (/\b(varsity|sport|orchestra|band|music|art|theater|dance|robotics|debate)\b/i.test(line)) category = "competition_arts_sports";

        out.activities.push({
          role: roleTitle.slice(0, 48),
          title: roleTitle.slice(0, 64),
          description: desc.slice(0, 220),
          years: yrsMatch ? Number(yrsMatch[1]) : (/\b(9-12|10-12)\b/.test(line) ? 3 : 2),
          category,
          relatedToMajor: out.majorFreeText
            ? out.majorFreeText.split(/[^A-Za-z]+/).some((w) => w.length > 4 && line.toLowerCase().includes(w.toLowerCase()))
            : false
        });
      });
    }

    // Awards Section
    const awSec = extractSection(
      text,
      /^(?:Awards?(?:\/Honors)?|Honors)\b/i,
      /^(?:Letters\s+of\s+Recommendation|LORs?|Interviews?|Essays?|Decisions?|Acceptances?|Results?|Additional\s+Information)\b/i
    );
    if (awSec) {
      out.awardsText = awSec.slice(0, 600);
      if (/\b(imo|ioi|ipho|icho|ibo|isef\s+(?:grand|1st|2nd|3rd|finalist)|regeneron\s+sts\s+(?:finalist|scholar)|international\s+olympiad|world\s+championship)\b/i.test(awSec)) {
        out.awardTier = "international";
      } else if (/\b(usamo|usajmo|usaco\s+(?:platinum|gold)|usapho|usnco|usabo|national\s+merit\s+(?:finalist|semifinalist)|toc\b|national\s+champion|national\s+team|coca[\s-]?cola\s+scholar|boyd|youngarts)\b/i.test(awSec)) {
        out.awardTier = "national";
      } else if (/\b(state\s+champion|all[\s-]?state|regional\s+(?:1st|champion|winner)|aime\s+qualifier|deca\s+icdc|hosa\s+ilc|fbla\s+nlc)\b/i.test(awSec)) {
        out.awardTier = "state_regional";
      } else {
        out.awardTier = "school_local";
      }
    }

    // Populate up to 3 standout distinctions + holistic portfolio paragraph from parsed awards & activities
    const awLines = out.awardsText
      ? out.awardsText.split(/\r?\n/).map((l) => l.replace(/^\s*(?:\d+[\.\)\-:]|[\*\-•])\s*/, "").trim()).filter(Boolean)
      : [];
    if (out.activities.length > 0) {
      out.distinctionTitle = out.activities[0].title || out.activities[0].role || "";
      out.distinctionDesc = [out.activities[0].description, awLines[0] ? `Honors: ${awLines[0]}` : ""].filter(Boolean).join(". ").slice(0, 320);
      if (out.activities[1] || awLines[1]) {
        out.distinctionTitle2 = (out.activities[1] ? (out.activities[1].title || out.activities[1].role) : awLines[1] || "").slice(0, 90);
        out.distinctionDesc2 = (out.activities[1] ? [out.activities[1].description, awLines[1] ? `Honors: ${awLines[1]}` : ""].filter(Boolean).join(". ") : awLines[1] || "").slice(0, 280);
      }
      if (awLines[2] || out.activities[2]) {
        out.distinctionTitle3 = (awLines[2] || (out.activities[2] && (out.activities[2].title || out.activities[2].role)) || "").slice(0, 90);
        out.distinctionDesc3 = (out.activities[2] ? out.activities[2].description : awLines[2] || "").slice(0, 280);
      }
      out.holisticParagraph = out.activities
        .map((a) => {
          const base = `${a.role || a.title}: ${a.description}`;
          return /\b(?:yrs?|years?)\b/i.test(a.description) ? base : `${base} (${a.years || 2} yrs)`;
        })
        .join(". ")
        .slice(0, 900);
    } else if (awLines.length > 0) {
      out.distinctionTitle = (awLines[0] || "").slice(0, 80);
      out.distinctionDesc = awLines.slice(0, 2).join("; ").slice(0, 300);
      if (awLines[2]) {
        out.distinctionTitle2 = awLines[2].slice(0, 80);
        out.distinctionDesc2 = awLines[2].slice(0, 260);
      }
    }

    // Decisions Section (for Submit Data tab & SSEN/ED0 round detection!)
    const decSec = extractSection(
      text,
      /^(?:Decisions?(?:\s*\(indicate\s+ED\/EA[^)]*\))?|Acceptances?|Results?)\b/i,
      /^(?:Additional\s+Information|Reflection|Final\s+Thoughts|Note)\b/i
    );
    if (/\b(?:SSEN|ED\s*0|Summer\s+Student\s+Early\s+Notification)\b/i.test(text)) {
      out.round = "ED0_SSEN";
    } else if (decSec) {
      out.decisionsText = decSec.slice(0, 1200);
      if (/\bED[12I]?\b/.test(decSec)) out.round = "ED";
      else if (/\b(?:REA|SCEA|EA)\b/.test(decSec)) out.round = "EA";
    }
    if (decSec && !out.decisionsText) {
      out.decisionsText = decSec.slice(0, 1200);
    }

    // Structured Accepted / Waitlisted / Rejected college extraction for pre-filling Submit a New Acceptance with Proof
    let curBucket = "";
    text.split(/\r?\n/).forEach((rawLn) => {
      const clean = rawLn.replace(/^[\s#*>\-•\d\.\)]+/, "").replace(/\*\*/g, "").trim();
      if (!clean) return;
      if (/^(?:Acceptances?|Accepted|Admitted)\b/i.test(clean)) {
        curBucket = "accepted";
        const inline = clean.split(/:\s*/).slice(1).join(": ").trim();
        if (inline) out.acceptedSchools.push(...inline.split(/[,;]+/).map((s) => s.trim()).filter((s) => s.length >= 2));
        return;
      }
      if (/^(?:Waitlists?|Waitlisted|Deferrals?|Deferred)\b/i.test(clean)) {
        curBucket = "waitlisted";
        const inline = clean.split(/:\s*/).slice(1).join(": ").trim();
        if (inline) out.waitlistedSchools.push(...inline.split(/[,;]+/).map((s) => s.trim()).filter((s) => s.length >= 2));
        return;
      }
      if (/^(?:Rejections?|Rejected|Denials?|Denied)\b/i.test(clean)) {
        curBucket = "rejected";
        const inline = clean.split(/:\s*/).slice(1).join(": ").trim();
        if (inline) out.rejectedSchools.push(...inline.split(/[,;]+/).map((s) => s.trim()).filter((s) => s.length >= 2));
        return;
      }
      if (/^(?:Additional|Reflection|Final|Notes?|Comments?|Demographics|Academics|Extracurriculars|Activities|Awards|Honors)\b/i.test(clean)) {
        curBucket = "";
        return;
      }
      if (curBucket && clean.length >= 2 && clean.length <= 120 && !/^(?:none|n\/?a)$/i.test(clean)) {
        const targetArr = curBucket === "accepted"
          ? out.acceptedSchools
          : (curBucket === "waitlisted" ? out.waitlistedSchools : out.rejectedSchools);
        if (targetArr.length < 16) targetArr.push(clean);
      }
    });

    return out;
  }

  global.CollegeChancesParser = {
    matchFieldCode,
    parseRedditProfile
  };
})(typeof window !== "undefined" ? window : globalThis);
