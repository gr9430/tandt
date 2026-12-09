// linewalk: splitting writing into words, punctuation and emoji.

export const STOP = new Set(("a an the and or but of to in on at by for with as is are was were be been it its this that " +
  "these those i my me we our you your she he her his they them their so too into from up out not no than then there " +
  "what which who").split(" "));

const WORD = "A-Za-z’'\\-";
const EMOJI = "\\p{Extended_Pictographic}(?:\\uFE0F|\\u20E3|\\u200D\\p{Extended_Pictographic}\\uFE0F?|\\p{Emoji_Modifier})*";
const TOKEN = new RegExp(`(${EMOJI}|[${WORD}]+)([^${WORD}\\p{Extended_Pictographic}]*)`, "gu");
const IS_EMOJI = /\p{Extended_Pictographic}/u;
const ENDS_MID_WORD = new RegExp(`[${WORD}]$`);

export const stripVS = s => s.replace(/\uFE0F/g, "");

function normWord(w) {
  w = w.toLowerCase().replace(/[^a-z]/g, "");
  return w.length > 3 ? w.replace(/s$/, "") : w;
}

/** Split text into sentences of tokens. A full stop, ! or ? ends a sentence. */
export function tokenize(text, { markForming = false } = {}) {
  const sentences = [[]];
  let gi = 0, last = null;
  for (const m of text.matchAll(TOKEN)) {
    const word = m[1], punct = m[2] || "", emoji = IS_EMOJI.test(word);
    const key = emoji ? "emoji:" + stripVS(word) : normWord(word);
    if (!key) continue;
    last = { word, key, punct, emoji, stop: !emoji && STOP.has(key), gi: gi++ };
    sentences[sentences.length - 1].push(last);
    if (/[.!?]/.test(punct)) sentences.push([]);
  }
  if (markForming && last && ENDS_MID_WORD.test(text)) last.forming = true;
  return sentences.filter(s => s.length);
}

/** The word plus simple base forms: plural -s/-es/-ies, -ing, -ed. */
export function variants(w) {
  const v = [w];
  if (w.endsWith("ies")) v.push(w.slice(0, -3) + "y");
  if (w.endsWith("es")) v.push(w.slice(0, -2));
  if (w.endsWith("s")) v.push(w.slice(0, -1));
  if (w.endsWith("ing")) v.push(w.slice(0, -3), w.slice(0, -3) + "e");
  if (w.endsWith("ed")) v.push(w.slice(0, -2), w.slice(0, -1));
  return v.filter(x => x.length >= 3);
}

/** Stable hash of a string or number to [0, 1). */
export function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}
