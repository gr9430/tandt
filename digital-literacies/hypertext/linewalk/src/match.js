// linewalk: finding an emoji for a word. Rule-based and deterministic; no AI.
import { variants, stripVS } from "./text.js";

/** Match strength, strongest first. The density slider shows tiers up to its value. */
export const TIER = { typed: 0, chosen: 1, name: 1, keyword: 2, tag: 3, synonym: 4, broader: 5 };
export const TIER_LABEL = {
  chosen: "chosen association", name: "emoji name", keyword: "Unicode keyword", tag: "OpenMoji tag",
  synonym: "WordNet synonym", broader: "WordNet broader term", typed: "typed",
};
export const DENSITY_LABEL = ["", "sparse: emoji names", "+ Unicode keywords", "+ OpenMoji tags",
  "+ WordNet synonyms", "dense: + broader terms"];

const STRENGTH_TO_HOW = s => (s >= 3 ? "name" : s === 2 ? "keyword" : "tag");

/**
 * createMatcher({ index, synonyms, overrides, blocked, neverAuto }) -> (token, { density, assoc, undepicted }) -> Match | null
 * overrides / assoc: word -> emoji character; blocked: word -> [emoji characters never to use];
 * neverAuto: emoji characters never drawn for a word by automatic matching (still drawn if typed or chosen).
 */
export function createMatcher({ index, synonyms, overrides = {}, blocked = {}, neverAuto = [] }) {
  const hexOf = e => index.chars[stripVS(e)];
  const never = new Set(neverAuto.map(hexOf).filter(Boolean));
  const blockedHex = Object.fromEntries(Object.entries(blocked).map(([w, es]) => [w, new Set(es.map(hexOf).filter(Boolean))]));

  return function match(token, { density = 3, assoc = overrides, undepicted = [] } = {}) {
    if (!token) return null;
    if (token.emoji) {
      const plain = stripVS(token.word);
      const hex = index.chars[plain] || index.chars[plain.replace(/\p{Emoji_Modifier}/gu, "")];
      return hex ? { hex, how: "typed" } : null;
    }
    const w = token.word.toLowerCase().replace(/[^a-z]/g, "");
    const forms = [...new Set(variants(w).flatMap(v => [v, synonyms.lemma[v]]).filter(Boolean))];
    if ([w, ...forms].some(v => undepicted.includes(v))) return null;

    for (const v of forms) if (assoc[v] && hexOf(assoc[v])) return { hex: hexOf(assoc[v]), how: "chosen" };

    const isBlocked = hex => forms.some(v => blockedHex[v] && blockedHex[v].has(hex));
    let best = null;
    const consider = (hex, how, via) => {
      if (never.has(hex) || isBlocked(hex) || TIER[how] > density) return;
      if (!best || TIER[how] < TIER[best.how]) best = via ? { hex, how, via } : { hex, how };
    };
    for (const v of forms) { const d = index.words[v]; if (d) consider(d[0], STRENGTH_TO_HOW(d[1])); }
    for (const v of forms) {
      const s = synonyms.syn[v];
      if (s && index.words[s[0]]) consider(index.words[s[0]][0], s[1], s[0]);
    }
    return best;
  };
}
