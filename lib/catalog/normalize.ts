/** Shared catalog text helpers (previously duplicated across five files). */

export function cleanText(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

export function normalizeSearch(value: unknown) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[-_/.,:;()|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const SEARCH_ALIASES: [RegExp, string][] = [
  [/\bcc\b/g, "comfort colors"],
  [/\bcomfortcolors\b/g, "comfort colors"],
  [/\bbella\b(?! canvas)/g, "bella canvas"],
  [/\bt ?shirts?\b|\btees?\b/g, "t-shirt"],
  [/\bsweatshirts?\b|\bcrewnecks?\b/g, "sweatshirt"],
  [/\bwomen\b|\bfemale\b/g, "woman"],
  [/\bmen\b|\bmale\b/g, "man"],
];

/** Turns a free-text query into search terms (each term must match). */
export function searchTerms(query: string) {
  let q = normalizeSearch(query);
  for (const [re, rep] of SEARCH_ALIASES) q = q.replace(re, rep);
  return q.split(/\s+/).filter((t) => t.length > 0).slice(0, 8);
}

/** "Comfort Colors C1717 Bundle 209" → "comfort-colors-c1717-bundle-209" */
export function slugify(value: string) {
  return normalizeSearch(value).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

export function garmentCodeFromFileNumber(fileNumber: string) {
  const v = String(fileNumber ?? "").toLowerCase().trim();
  for (const code of ["5000b", "c1717", "c1566", "18000", "64000", "3001", "5000"]) {
    if (v.endsWith(`.${code}`) || v.includes(`.${code}.`)) return code;
  }
  return "";
}
