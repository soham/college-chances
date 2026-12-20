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
    if (!majorText || !Array.isArray(catalogFields) || !catalogFields.length) return "GRP_ECON";
    const m = majorText.toLowerCase();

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
      fieldCode: "GRP_ECON",
      gpaUw: "",
      gpaW: "",
      ibScore: "",
      percentGrade: "",
      curriculum: "us_ap",
      sat: "",
      act: "",
      testOptional: false,
      apIbCount: 8,
      classRankBand: "unranked",
      awardTier: "none",
      awardsText: "",
      activities: [],
      decisionsText: ""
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

    // School Type / Curriculum
    const typeLine = (text.match(/\*?\*?Type\s+of\s+School\*?\*?\s*[:\-]\s*([^\n]+)/i) || [])[1] || "";
    if (/\b(magnet|charter)\b/i.test(typeLine)) out.schoolType = "magnet";
    else if (/\b(private|independent|boarding|feeder|parochial)\b/i.test(typeLine)) out.schoolType = "private";
    else if (/\b(international)\b/i.test(typeLine)) out.schoolType = "international";

    if (/\b(ib\s+diploma|ibdp|\bib\s*[:\/]?\s*[34]\d\s*\/\s*4[25])\b/i.test(text)) out.curriculum = "ib";
    else if (/\b(cbse|icse|isc)\b/i.test(text)) out.curriculum = "cbse_isc";
    else if (/\b(a[\s-]?levels?)\b/i.test(text)) out.curriculum = "alevel";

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
    }

    // GPA / IB / Percentage
    const uwMatch = text.match(/(?:UW|Unweighted)[^\n\d]{0,18}([23]\.\d{1,3}|4\.0{0,3})\b/i) ||
                    text.match(/\b([23]\.\d{1,3}|4\.0{1,3})\s*(?:\/\s*4\.0+)?\s*(?:UW|unweighted)/i) ||
                    text.match(/\*?\*?GPA\*?\*?\s*[:\-]\s*([23]\.\d{1,2}|4\.0{0,2})\s*(?:UW|\(|\/|\n|$)/i);
    if (uwMatch) out.gpaUw = uwMatch[1];

    const wMatch = text.match(/(?:\bW\b|Weighted)[^\n\d]{0,18}([345]\.\d{1,3})\b/i) ||
                   text.match(/\b([45]\.\d{1,3})\s*(?:W|weighted)\b/i);
    if (wMatch) out.gpaW = wMatch[1];

    const ibMatch = text.match(/\bIB(?:\s+Predicted|\s+Score|\s+Diploma)?\s*[:\-]?\s*([234]\d)\s*\/\s*4[25]\b/i) ||
                    text.match(/\b([34]\d)\s*\/\s*45\s*IB\b/i);
    if (ibMatch) {
      out.ibScore = ibMatch[1];
      out.curriculum = "ib";
    }

    const pctMatch = text.match(/\b(8\d(?:\.\d)?|9\d(?:\.\d)?)\s*%\s*(?:CBSE|ISC|ICSE|overall|avg|average)?/i);
    if (pctMatch && !out.gpaUw && !out.ibScore) {
      out.percentGrade = pctMatch[1];
    }

    // Rigor (# of APs / IB HLs)
    const apCountMatch = text.match(/\b(\d{1,2})\s*APs?\b/i);
    if (apCountMatch) {
      out.apIbCount = Math.min(24, Number(apCountMatch[1]));
    } else if (out.curriculum === "ib") {
      out.apIbCount = 10;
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

    // Decisions Section (for Submit Data tab!)
    const decSec = extractSection(
      text,
      /^(?:Decisions?(?:\s*\(indicate\s+ED\/EA[^)]*\))?|Acceptances?|Results?)\b/i,
      /^(?:Additional\s+Information|Reflection|Final\s+Thoughts|Note)\b/i
    );
    if (decSec) {
      out.decisionsText = decSec.slice(0, 1200);
      if (/\bED[12I0]?\b/.test(decSec) || /\bSSEN\b/i.test(decSec)) out.round = "ED";
      else if (/\b(?:REA|SCEA|EA)\b/.test(decSec)) out.round = "EA";
    }

    return out;
  }

  global.CollegeChancesParser = {
    matchFieldCode,
    parseRedditProfile
  };
})(typeof window !== "undefined" ? window : globalThis);
