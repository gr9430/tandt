// linewalk nav: a site's map drawn as one line drawing.
// Each page is a knot walked from its own label, with its emoji (line art) at the centre.
// Each link is a line walked from its link text, leaving the page it's written on and stopping at the
// page it points to. All lines black. The drawing is the same on every visit.
//
// <div class="lw-nav" data-current="genealogy" data-site="nav-site.json" data-data="linewalk/data">
//   <ul class="lw-nav-list">…plain links, shown if the drawing can't load…</ul>
// </div>
// nav-site.json = { pages: [{ id, href, label, map: [x, y], emoji }], links: [{ from, to, text }] }
import { tokenize, hash } from "./text.js";
import { walk } from "./walk.js";
import { createEmojiStore } from "./emoji-store.js";
import { el, emojiGroup, CREDIT } from "./render.js";

export const NAV = { W: 1000, H: 720, knot: 34, margin: 12, bottom: 28, emoji: 19 };
const f = n => n.toFixed(1);
const polyD = pts => "M" + pts.map(p => f(p[0]) + "," + f(p[1])).join("L");
const lerp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];

/** A link's line: its words walked freely, then turned and scaled to run from page a to the edge of page b. */
export function linkPath(text, a, b, key) {
  const { W, H, knot, margin, bottom } = NAV;
  const free = { x0: -1e5, x1: 1e5, y0: -1e5, y1: 1e5 };
  const heading = Math.atan2(b[1] - a[1], b[0] - a[0]) + (hash(key) - 0.5) * 0.6;
  const raw = walk(tokenize(text || "link"), { start: [0, 0], heading, bounds: free, stride: 1.2 }).flatMap(s => s.pts);
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const s0 = lerp(a, b, knot * 0.5 / d), t = lerp(b, a, knot / d);
  const want = [t[0] - s0[0], t[1] - s0[1]];
  const end = raw[raw.length - 1], chord = Math.hypot(end[0], end[1]);
  let length = 0;
  for (let k = 1; k < raw.length; k++) length += Math.hypot(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1]);

  let pts;
  if (chord < 0.25 * length || chord < 1) {           // a walk that curls back on itself: lean it onto the target
    const n = raw.length - 1 || 1;
    pts = raw.map((p, k) => [s0[0] + p[0] + (want[0] - end[0]) * k / n, s0[1] + p[1] + (want[1] - end[1]) * k / n]);
  } else {                                             // keep its shape: rotate and scale start→end onto s0→t
    const rot = Math.atan2(want[1], want[0]) - Math.atan2(end[1], end[0]), sc = Math.hypot(...want) / chord;
    const c = Math.cos(rot) * sc, sn = Math.sin(rot) * sc;
    pts = raw.map(([x, y]) => [s0[0] + x * c - y * sn, s0[1] + x * sn + y * c]);
  }

  // if it swings out of the drawing, ease its swings toward the straight line until it fits (never clamp flat)
  const n = pts.length - 1 || 1, lo = [margin, margin], hi = [W - margin, H - bottom];
  let fit = 1;
  pts.forEach((p, k) => {
    const base = lerp(s0, t, k / n);
    for (const i of [0, 1]) {
      const dev = p[i] - base[i];
      if (dev > 0 && p[i] > hi[i]) fit = Math.min(fit, (hi[i] - base[i]) / dev);
      if (dev < 0 && p[i] < lo[i]) fit = Math.min(fit, (lo[i] - base[i]) / dev);
    }
  });
  if (fit < 1) pts = pts.map((p, k) => { const base = lerp(s0, t, k / n); return [base[0] + (p[0] - base[0]) * fit, base[1] + (p[1] - base[1]) * fit]; });
  pts[pts.length - 1] = t;
  return pts;
}

/** A page's knot: its label walked three times, looping at the comma and semicolon, in a small box around it. */
export function knotPath(label, [x, y], key) {
  const k = NAV.knot, bounds = { x0: x - k, x1: x + k, y0: y - k * 0.8, y1: y + k * 0.8 };
  return walk(tokenize(`${label}, ${label}; ${label}.`), { start: [x - k * 0.5, y], heading: hash(key) * 6.28, bounds, stride: 0.45 })
    .flatMap(s => s.pts);
}

export async function mountNav(box) {
  const { current, site, data } = box.dataset;
  let nav, index;
  try {
    [nav, index] = await Promise.all([fetch(site).then(r => r.json()), fetch(`${data}/index.json`).then(r => r.json())]);
  } catch { return; }                                  // the plain list stays
  const { W, H, knot } = NAV;
  const store = createEmojiStore({ baseUrl: data, tones: index.tones });
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const byId = Object.fromEntries(nav.pages.map(p => [p.id, p]));
  const svg = el("svg", { class: "lw-nav-figure" + (current ? " focus" : ""), viewBox: `0 0 ${W} ${H}`, role: "group",
    "aria-label": "Map of this site: each knot is a page, each line a link written into its text", xmlns: "http://www.w3.org/2000/svg" });

  const linkG = el("g", {}, svg), pageG = el("g", {}, svg);
  const linksOf = new Map(nav.pages.map(p => [p.id, []]));
  const inking = [];
  nav.links.forEach(l => {
    const a = byId[l.from], b = byId[l.to];
    if (!a || !b) return;
    const g = el("a", { href: b.href, class: "lw-nav-link" + (current && (l.from === current || l.to === current) ? " hl" : "") }, linkG);
    el("title", {}, g).textContent = l.text ? `${a.label} → ${b.label}: “${l.text}”` : `${a.label} → ${b.label}`;
    const pts = linkPath(l.text, a.map, b.map, l.from + ">" + l.to);
    el("path", { d: polyD(pts), class: "hit" }, g);
    inking.push(el("path", { d: polyD(pts), class: "ink" }, g));
    const e = pts[pts.length - 1];
    el("circle", { cx: f(e[0]), cy: f(e[1]), r: 2.6, class: "arrive" }, g);
    linksOf.get(l.from).push(g); linksOf.get(l.to).push(g);
  });

  const rest = () => {
    for (const g of svg.querySelectorAll(".hl")) g.classList.remove("hl");
    if (!current || !byId[current]) { svg.classList.remove("focus"); return; }
    pageG.querySelector(`[data-id="${current}"]`).classList.add("hl");
    linksOf.get(current).forEach(g => g.classList.add("hl"));
  };
  for (const pg of nav.pages) {
    const [x, y] = pg.map;
    const g = el("a", { href: pg.href, class: "lw-nav-page" + (pg.id === current ? " current" : ""), "data-id": pg.id }, pageG);
    if (pg.id === current) g.setAttribute("aria-current", "page");
    el("title", {}, g).textContent = pg.label;
    el("circle", { cx: x, cy: y, r: knot + 8, class: "hit" }, g);
    el("path", { d: polyD(knotPath(pg.label, pg.map, pg.id)), class: "ink" }, g);
    if (pg.emoji) {                                   // a clearing, so no line crosses the emoji
      el("circle", { cx: x, cy: y, r: NAV.emoji + 4, class: "clearing" }, g);
      emojiGroup(g, store, pg.emoji, x, y, NAV.emoji, { mode: "line" });
    }
    el("text", { x, y: y + knot + 18, class: "label" }, g).textContent = pg.label;
    const on = () => { rest(); svg.classList.add("focus"); g.classList.add("hl"); linksOf.get(pg.id).forEach(l => l.classList.add("hl")); };
    g.addEventListener("pointerenter", on); g.addEventListener("focus", on);
    g.addEventListener("pointerleave", rest); g.addEventListener("blur", rest);
  }
  rest();
  el("text", { x: W - 10, y: H - 9, class: "credit", "text-anchor": "end" }, svg).textContent = CREDIT;

  const list = box.querySelector(".lw-nav-list");
  if (list) list.hidden = true;
  box.prepend(svg);

  if (!reduce) {                                       // the links ink in, one after another
    const lens = inking.map(p => p.getTotalLength());
    inking.forEach((p, k) => { p.style.strokeDasharray = lens[k]; p.style.strokeDashoffset = lens[k]; });
    svg.getBoundingClientRect();
    inking.forEach((p, k) => { p.style.transition = `stroke-dashoffset 900ms ease-out ${k * 40}ms`; });
    requestAnimationFrame(() => inking.forEach(p => { p.style.strokeDashoffset = 0; }));
  }
}
