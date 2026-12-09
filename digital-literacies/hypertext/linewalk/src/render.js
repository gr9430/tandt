// linewalk: drawing a scene into an SVG. Lines draw at once; emoji arrive as their files load.
import { hash } from "./text.js";

const NS = "http://www.w3.org/2000/svg";
export const INK = "#1d1d1b";
export const CREDIT = "Emoji: OpenMoji (openmoji.org), CC BY-SA 4.0";

const f = n => n.toFixed(1);
const polyD = pts => "M" + pts.map(p => f(p[0]) + "," + f(p[1])).join("L");

export function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

/** An emoji group; its drawing is filled in when the store delivers it (or left empty if it can't). */
export function emojiGroup(parent, store, hex, cx, cy, s, { mode = "color", tone = 0, opacity = 1 } = {}) {
  const g = el("g", { transform: `translate(${f(cx - s)},${f(cy - s)}) scale(${(2 * s / 72).toFixed(3)})`, opacity }, parent);
  store.get(hex, mode, tone).then(markup => { if (markup) g.innerHTML = markup; });   // build-sanitized OpenMoji markup only
  return g;
}

function fadeIn(node, to, delay, animate) {
  if (!animate) return;
  node.style.opacity = 0;
  node.style.transition = `opacity 600ms ${delay}ms`;
  requestAnimationFrame(() => { node.style.opacity = to; });
}

/**
 * renderFigure(svg, scene, { store, style, animate, previous }) -> previous (for the next call)
 * scene = { W, H, passageSteps, passageSigns, readerSteps, earlier: [{ steps, style }], links: [{ from, q, key }], lit: Set }
 * previous = { drawn: Set<gi>, links: Set<key>, lit: Set<i> } — only new things animate.
 */
export function renderFigure(svg, scene, { store, style, animate = true, previous = { drawn: new Set(), links: new Set(), lit: new Set() } }) {
  const { W, H } = scene;
  svg.replaceChildren();
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

  // the passage's line
  const pg = el("g", {}, svg);
  for (const st of scene.passageSteps) {
    el("path", { d: polyD(st.pts), fill: "none", stroke: INK, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round" }, pg);
    if (st.dot) el("circle", { cx: f(st.dot[0]), cy: f(st.dot[1]), r: st.dot[2], fill: INK }, pg);
  }

  // earlier readers, faint, in their own style
  for (const e of scene.earlier) {
    const g = el("g", { opacity: 0.28 }, svg);
    for (const st of e.steps) {
      el("path", { d: polyD(st.pts), fill: "none", stroke: INK, "stroke-width": e.style.weight, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
      if (st.sign) emojiGroup(g, store, st.sign.hex, st.sign.x, st.sign.y, st.sign.s, { mode: e.style.emojiLine ? "line" : "color", tone: e.style.tone });
      if (st.dot) el("circle", { cx: f(st.dot[0]), cy: f(st.dot[1]), r: st.dot[2] * e.style.weight / 1.7, fill: INK }, g);
    }
  }

  // the reader
  const rg = el("g", {}, svg), drawn = new Set(), inking = [];
  for (const st of scene.readerSteps) {
    const isNew = animate && !st.forming && !previous.drawn.has(st.gi);
    const p = el("path", { d: polyD(st.pts), fill: "none", stroke: INK, "stroke-width": st.enter ? style.weight * 1.6 : style.weight,
      "stroke-linecap": "round", "stroke-linejoin": "round", opacity: st.forming ? 0.55 : 1 }, rg);
    if (st.forming) p.setAttribute("stroke-dasharray", "3 4");
    if (isNew && p.getTotalLength) inking.push(p);
    if (st.sign) {
      const g = emojiGroup(rg, store, st.sign.hex, st.sign.x, st.sign.y, st.sign.s,
        { mode: style.emojiLine ? "line" : "color", tone: style.tone, opacity: st.forming ? 0.35 : 1 });
      if (isNew) fadeIn(g, 1, 300, animate);
    }
    if (st.dot) el("circle", { cx: f(st.dot[0]), cy: f(st.dot[1]), r: st.dot[2] * style.weight / 1.7, fill: INK }, rg);
    if (!st.forming) drawn.add(st.gi);
  }

  // ink in new lines: read every length first, then write styles, so the browser lays out once
  if (inking.length) {
    const lens = inking.map(p => p.getTotalLength());
    inking.forEach((p, k) => { p.style.strokeDasharray = lens[k]; p.style.strokeDashoffset = lens[k]; });
    svg.getBoundingClientRect();
    inking.forEach(p => { p.style.transition = "stroke-dashoffset 450ms ease-out"; });
    requestAnimationFrame(() => inking.forEach(p => { p.style.strokeDashoffset = 0; }));
  }

  // long links to the passage
  const lg = el("g", {}, svg), links = new Set();
  for (const ln of scene.links) {
    links.add(ln.key);
    const [x, y] = ln.from, q = ln.q;
    const mx = (x + q.x) / 2 + (hash(ln.key) - 0.5) * 80, my = (y + q.y) / 2;
    const p = el("path", { d: `M${f(x)},${f(y)}Q${f(mx)},${f(my)} ${f(q.x)},${f(q.y)}`, fill: "none", stroke: INK,
      "stroke-width": Math.max(0.6, style.weight * 0.45), opacity: 0.55, "stroke-linecap": "round" }, lg);
    if (!previous.links.has(ln.key)) fadeIn(p, 0.55, 400, animate);
  }

  // the passage's emoji, on top, at full strength; a small pop when first reached
  for (const q of scene.passageSigns) {
    const g = el("g", {}, svg);
    emojiGroup(g, store, q.hex, q.x, q.y, q.s, { mode: "line" });
    el("title", {}, g).textContent = q.word;
    if (animate && scene.lit.has(q.i) && !previous.lit.has(q.i)) {
      g.style.transformOrigin = `${q.x}px ${q.y}px`; g.style.transformBox = "view-box";
      g.style.transform = "scale(1.35)"; g.getBoundingClientRect();
      g.style.transition = "transform 500ms cubic-bezier(.3,1.6,.5,1)";
      requestAnimationFrame(() => { g.style.transform = "scale(1)"; });
    }
  }

  el("text", { x: W - 10, y: H - 9, "text-anchor": "end", "font-size": 10, "font-family": "Georgia, serif", fill: "#8a857a" }, svg).textContent = CREDIT;
  return { drawn, links, lit: new Set(scene.lit) };
}

