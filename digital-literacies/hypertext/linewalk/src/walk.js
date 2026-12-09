// linewalk: writing as one line walking across the page ("taking a line for a walk").
// Pure geometry: no DOM. The same text and options always give the same steps.
import { hash } from "./text.js";

const HARD = /[bcdgkpqtxz]/g, VOW = /[aeiouy]/g;
const quad = (a, c, b, t) => [(1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0],
                              (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]];

/**
 * walk(sentences, { start, heading, bounds, match, waypoints, pull, skip, curve, stride, emojiScale }) -> Step[]
 * Step = { gi, pts, sign?, dot?, forming?, enter? }
 */
export function walk(sentences, {
  start, heading, bounds, match = () => null,
  waypoints = new Map(), pull = new Map(), skip = new Set(),
  curve = 1, stride = 1, emojiScale = 1,
}) {
  const { x0, x1, y0, y1 } = bounds;
  let [x, y] = start, h = heading;
  const out = [];

  const step = len => {
    let nx = x + Math.cos(h) * len, ny = y + Math.sin(h) * len;
    if (nx < x0 || nx > x1) { h = Math.PI - h; nx = x + Math.cos(h) * len; }
    if (ny < y0 || ny > y1) { h = -h; ny = y + Math.sin(h) * len; }
    x = Math.min(x1, Math.max(x0, nx)); y = Math.min(y1, Math.max(y0, ny));
    return [x, y];
  };
  const loop = (pts, r, turn = 2 * Math.PI) => {
    const n = 14;
    for (let k = 0; k < n; k++) { h += turn / n; pts.push(step(turn * r / n)); }
  };
  // rise to a target (a passage emoji), touch it, and come back down into this line's area
  const enter = (gi, target) => {
    const pts = [[x, y]], c = [x + Math.cos(h) * 90, y + Math.sin(h) * 90];
    for (let k = 1; k <= 16; k++) pts.push(quad([x, y], c, target, k / 16));
    const side = hash(gi + "r") > 0.5 ? 1 : -1;
    const back = [Math.max(x0, Math.min(x1, target[0] + side * 50)), Math.min(y1, y0 + 30 + hash(gi + "b") * 50)];
    const c2 = [target[0] + side * 30, target[1] - 25];
    for (let k = 1; k <= 14; k++) pts.push(quad(target, c2, back, k / 14));
    const a = pts[pts.length - 2], b = pts[pts.length - 1];
    h = Math.atan2(b[1] - a[1], b[0] - a[0]); [x, y] = b;
    out.push({ gi: gi + 0.5, pts, enter: true });
  };

  for (const sentence of sentences) for (const t of sentence) {
    const w = t.word.toLowerCase().replace(/[^a-z]/g, "");
    const sg = hash(t.key) > 0.5 ? 1 : -1, pts = [[x, y]];
    if (t.stop) pts.push(step(10));
    else if (t.emoji || !w) pts.push(step(16));
    else {
      const vow = (w.match(VOW) || []).length, hard = (w.match(HARD) || []).length;
      if (hard >= 2) h += sg * Math.min(100, hard * 22) * Math.PI / 180;
      const dist = (18 + Math.min(w.length, 14) * 7) * stride;
      if (vow / w.length >= 0.4) {
        const th = -sg * curve * Math.min(150, 30 + vow * 15) * Math.PI / 180;
        for (let k = 0; k < 10; k++) { h += th / 10; pts.push(step(dist / 10)); }
      } else for (let k = 0; k < 4; k++) pts.push(step(dist / 4));
    }
    if (pull.has(t.gi)) {                     // bend toward a related idea
      const q = pull.get(t.gi);
      let d = Math.atan2(q.y - y, q.x - x) - h;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      h += d * 0.6; pts.push(step(24));
    }
    let sign;
    const m = t.stop ? null : match(t);
    if (m && !skip.has(m.hex)) {
      const s = (t.emoji ? 20 : 12 + Math.min(w.length, 10) * 0.9) * emojiScale;
      sign = { ...m, word: t.word, x: x + Math.cos(h + sg * Math.PI / 2) * s * 1.4, y: y + Math.sin(h + sg * Math.PI / 2) * s * 1.4, s };
    }
    let dot, lift = false;
    if (!t.forming) {
      if (/[;:]/.test(t.punct)) loop(pts, 9); else if (/,/.test(t.punct)) loop(pts, 4.5);
      if (/\?/.test(t.punct)) loop(pts, 7, 1.2 * Math.PI);
      if (/[.!?]/.test(t.punct)) { dot = [x, y, /!/.test(t.punct) ? 5 : 3.5]; lift = true; }
    }
    const st = { gi: t.gi, pts };
    if (sign) st.sign = sign;
    if (dot) st.dot = dot;
    if (t.forming) st.forming = true;
    out.push(st);
    if (!t.forming && waypoints.has(t.gi)) for (const tg of waypoints.get(t.gi)) enter(t.gi, tg);
    if (lift) { h += sg * 0.7; step(28); }    // the pen lifts, moves on, comes down again
  }
  return out;
}
