// linewalk: everything that goes into one drawing, worked out without the DOM.
// Caches the passage drawing per density and match / evocation answers, so each keystroke is cheap.
import { tokenize, hash } from "./text.js";
import { createMatcher } from "./match.js";
import { walk } from "./walk.js";
import { connect, evokes } from "./connect.js";
import { validateRecord } from "./submission.js";

export const W = 960, H = 820, MID = 410;
export const DEFAULT_STYLE = { weight: 1.7, curve: 1, stride: 1, emojiScale: 1, emojiLine: true, tone: 0 };
const PASSAGE = { start: [40, MID * 0.55], heading: 0.1, bounds: { x0: 28, x1: W - 28, y0: 26, y1: MID - 26 } };
const READER = { start: [50, MID + (H - MID) * 0.55], heading: -0.2, bounds: { x0: 28, x1: W - 28, y0: MID + 26, y1: H - 28 } };
const PASSAGE_EMOJI_SCALE = 1.35;

/**
 * createSceneBuilder({ index, synonyms, shared, pageConf, passageText }) -> { build({ text, density, style, earlier }) -> scene }
 * scene = { W, H, passageSteps, passageSigns, readerSteps, earlier: [{ steps, style, name }], links, lit, same, signs, evoked }
 */
export function createSceneBuilder({ index, synonyms, shared = {}, pageConf = {}, passageText }) {
  const matcher = createMatcher({ index, synonyms, overrides: shared.overrides || {}, blocked: shared.blocked || {},
    neverAuto: shared.neverAuto || [] });
  const undepicted = pageConf.undepicted || [];
  const passageAssoc = { ...(shared.overrides || {}), ...(pageConf.passageAssoc || {}) };
  const passageTokens = tokenize(passageText || "");
  const passageByDensity = new Map(), answers = new Map();

  const remembered = (side, density, fn) => t => {
    const key = `${side}|${density}|${t.emoji ? t.word : t.word.toLowerCase()}`;
    if (!answers.has(key)) answers.set(key, fn(t));
    return answers.get(key);
  };
  const readerMatch = density => remembered("r", density, t => matcher(t, { density, undepicted }));

  function passageFor(density) {
    if (!passageByDensity.has(density)) {
      const match = remembered("p", density, t => matcher(t, { density, assoc: passageAssoc, undepicted }));
      const seen = new Set();                 // one emoji per kind: only its first occurrence is drawn
      const steps = walk(passageTokens, { ...PASSAGE, match }).map(st => {
        if (!st.sign) return st;
        if (seen.has(st.sign.hex)) { const { sign, ...rest } = st; return rest; }
        seen.add(st.sign.hex);
        return st;
      });
      const signs = steps.filter(s => s.sign).map((s, i) => ({ ...s.sign, s: s.sign.s * PASSAGE_EMOJI_SCALE, i }));
      passageByDensity.set(density, { steps, signs });
    }
    return passageByDensity.get(density);
  }

  function build({ text, density, style, earlier = [] }) {
    const { steps: passageSteps, signs: passageSigns } = passageFor(density);
    const match = readerMatch(density);
    const sentences = tokenize(text, { markForming: true });
    const done = sentences.flat().filter(t => !t.forming);
    const conn = connect(done, passageSigns, match, index);
    const readerSteps = walk(sentences, { ...READER, match, waypoints: conn.waypoints, pull: conn.pull,
      skip: new Set(passageSigns.map(q => q.hex)), curve: style.curve, stride: style.stride, emojiScale: style.emojiScale });

    const earlierScenes = earlier.map(validateRecord).filter(Boolean).map((rec, k) => {
      const start = [40 + hash(`e${k}x`) * (W - 80), READER.bounds.y0 + 20 + hash(`e${k}y`) * (READER.bounds.y1 - READER.bounds.y0 - 40)];
      return { style: rec.style, name: rec.name, steps: walk(tokenize(rec.text), { ...READER, start, heading: 0.15 + k,
        match: readerMatch(rec.density), curve: rec.style.curve, stride: rec.style.stride, emojiScale: rec.style.emojiScale }) };
    });

    const signs = readerSteps.filter(s => s.sign && !s.forming).map(s => s.sign);
    const links = [], evoked = new Map();
    for (const m of signs) {
      const ev = evokes(m.hex, m.word, passageSigns, index);
      if (ev) { evoked.set(m, ev); links.push({ from: [m.x, m.y], q: ev.q, key: `${m.word}>${ev.q.i}` }); }
    }
    const endOf = new Map(readerSteps.map(s => [s.gi, s.pts[s.pts.length - 1]]));
    for (const r of conn.repeats) {
      const at = endOf.get(r.gi);
      if (at) links.push({ from: at, q: r.q, key: `${r.word}#${r.gi}>${r.q.i}` });
    }
    return { W, H, passageSteps, passageSigns, readerSteps, earlier: earlierScenes, links, lit: conn.lit,
      same: conn.same, signs, evoked };
  }
  return { build };
}
