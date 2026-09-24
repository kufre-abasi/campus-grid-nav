// Lightweight natural-language campus search (no external services).
// Understands phrases like "where is the bursary office", "take me to the law faculty",
// "offices in ADMIN1", "first floor of library", "UNIUYO-MC-A01".

const STOP = new Set(
  "where is are the a an of to me take show find get directions direction how do i go can you please nearest closest near located location office's which what in on at for building block room".split(
    " ",
  ),
);
const KEEP_EVEN_IF_STOP = new Set(["office", "room", "building", "block"]);

const SYNONYMS: Record<string, string[]> = {
  bursar: ["bursary", "bursar", "account", "finance", "fees"],
  vc: ["vice", "chancellor", "vc"],
  registrar: ["registrar", "registry"],
  library: ["library", "lib"],
  toilet: ["toilet", "restroom", "convenience", "wc"],
  law: ["law", "fol"],
  engineering: ["engineering", "eng"],
  agriculture: ["agriculture", "agric", "agr"],
  dean: ["dean", "deanery"],
  hod: ["hod", "head", "department"],
  lecture: ["lecture", "hall", "theatre", "theater"],
  admin: ["admin", "administrative", "administration"],
};

const FLOOR_WORDS: Record<string, string> = {
  ground: "ground",
  first: "first",
  "1st": "first",
  second: "second",
  "2nd": "second",
  third: "third",
  "3rd": "third",
};

export interface ParsedQuery {
  raw: string;
  terms: string[][]; // each term with its synonym expansions
  floor: string | null;
  within: string | null; // "offices in X" → X
  geocode: string | null;
}

export function parseQuery(q: string): ParsedQuery {
  const raw = q.trim().toLowerCase();
  const geo = raw.match(/[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{1,2}\d{2,}/i)?.[0] ?? null;
  let floor: string | null = null;
  const fm = raw.match(/\b(ground|first|1st|second|2nd|third|3rd)\s+floor\b/);
  if (fm) floor = FLOOR_WORDS[fm[1]];
  const wm = raw.match(/\b(?:offices?|rooms?)\s+(?:in|inside|at)\s+(?:the\s+)?(.+)$/);
  const within = wm ? wm[1].trim() : null;
  const cleaned = raw
    .replace(/\b(ground|first|1st|second|2nd|third|3rd)\s+floor\b/g, " ")
    .replace(/[^a-z0-9\s-]/g, " ");
  const words = cleaned.split(/\s+/).filter(Boolean);
  let tokens = words.filter((w) => !STOP.has(w) || KEEP_EVEN_IF_STOP.has(w));
  // generic words only matter when nothing else remains
  const specific = tokens.filter((w) => !KEEP_EVEN_IF_STOP.has(w));
  if (specific.length) tokens = specific;
  const terms = tokens.map((t) => {
    const hit = Object.values(SYNONYMS).find((list) => list.some((s) => t.startsWith(s) || s === t));
    return hit ? Array.from(new Set([t, ...hit])) : [t];
  });
  return { raw, terms, floor, within, geocode: geo };
}

/** Score a record's text fields against a parsed query. 0 = no match. */
export function scoreFields(p: ParsedQuery, fields: (string | null | undefined)[]): number {
  const hay = fields.filter(Boolean).join(" ").toLowerCase();
  if (!hay) return 0;
  if (p.raw && hay.includes(p.raw)) return 100;
  if (!p.terms.length) return 0;
  let score = 0;
  let matched = 0;
  for (const alts of p.terms) {
    const hit = alts.find((a) => a.length > 1 && hay.includes(a));
    if (hit) {
      matched++;
      score += new RegExp(`\\b${hit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(hay) ? 10 : 5;
    }
  }
  if (!matched) return 0;
  // require most terms to match
  if (matched < Math.ceil(p.terms.length * 0.6)) return 0;
  return score + (matched === p.terms.length ? 15 : 0);
}

export function isNaturalLanguage(q: string) {
  return /\s/.test(q.trim()) && /\b(where|how|take|show|find|nearest|offices?\s+in|floor|directions?)\b/i.test(q);
}
