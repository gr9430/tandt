// linewalk: how a reader's writing connects to the passage's drawing.
import { variants } from "./text.js";

const wordForms = word => variants(word.toLowerCase().replace(/[^a-z]/g, ""));

// Per passage drawing: each sign's tag list (built once) and remembered answers.
const memo = new WeakMap();
function tablesFor(passageSigns, index) {
  let t = memo.get(passageSigns);
  if (!t) {
    t = { theirs: passageSigns.map(q => [...new Set([...(index.tags[q.hex] || []), ...wordForms(q.word)])]), answers: new Map() };
    memo.set(passageSigns, t);
  }
  return t;
}

/** The passage sign whose emoji shares the most tags with this emoji (or the reader's word); never the same emoji. */
export function evokes(hex, word, passageSigns, index) {
  const t = tablesFor(passageSigns, index), key = hex + "|" + word.toLowerCase();
  if (t.answers.has(key)) return t.answers.get(key);
  const mine = new Set([...(index.tags[hex] || []), ...wordForms(word)]);
  let best = null;
  passageSigns.forEach((q, k) => {
    if (q.hex === hex) return;
    const shared = t.theirs[k].filter(x => mine.has(x));
    if (shared.length && (!best || shared.length > best.shared.length)) best = { q, shared };
  });
  t.answers.set(key, best);
  return best;
}

/**
 * connect(readerTokens, passageSigns, match, index) -> { waypoints, pull, repeats, same, lit }
 * First meeting with a passage emoji: the reader's line rises to it (waypoint).
 * Meeting it again: a long link (repeats). A related emoji: the line bends toward it (pull).
 */
export function connect(readerTokens, passageSigns, match, index) {
  const byHex = new Map();
  for (const q of passageSigns) if (!byHex.has(q.hex)) byHex.set(q.hex, q);
  const waypoints = new Map(), pull = new Map(), repeats = [], same = [], lit = new Set(), met = new Set();

  for (const t of readerTokens) {
    if (t.stop || t.forming) continue;
    const m = match(t);
    if (!m) continue;
    const q = byHex.get(m.hex);
    if (q) {
      const again = met.has(q.i);
      same.push({ word: t.word, q, again });
      lit.add(q.i);
      if (again) { repeats.push({ gi: t.gi, q, word: t.word }); continue; }
      met.add(q.i);
      waypoints.set(t.gi, [...(waypoints.get(t.gi) || []), [q.x, q.y]]);
    } else {
      const ev = evokes(m.hex, t.word, passageSigns, index);
      if (ev) { pull.set(t.gi, ev.q); lit.add(ev.q.i); }
    }
  }
  return { waypoints, pull, repeats, same, lit };
}
