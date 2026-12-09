// linewalk: mount the figure on a page.
// <figure class="linewalk" data-page="genealogy" data-config="linewalk-config" data-data="linewalk/data" data-passage=".node > p"></figure>
import { hash } from "./text.js";
import { TIER_LABEL, DENSITY_LABEL } from "./match.js";
import { createSceneBuilder, W, H, DEFAULT_STYLE } from "./scene.js";
import { createEmojiStore } from "./emoji-store.js";
import { renderFigure, el as svgEl } from "./render.js";
import { buildSubmission, mailtoUrl, ADDRESS_PARTS } from "./submission.js";

const EARLIER_SHOWN = 3;
const TONES = [["default", "#fcea2b"], ["light", "#fadcbc"], ["medium-light", "#debb90"], ["medium", "#c19a65"], ["medium-dark", "#a57939"], ["dark", "#6a462f"]];
let uid = 0;

const getJSON = async (url, fallback) => {
  try { const r = await fetch(url); return r.ok ? await r.json() : fallback; } catch { return fallback; }
};

/** Make an HTML element; children are strings (as text) or nodes. Reader text only ever goes in as text. */
function h(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of children) if (c != null) e.append(c);
  return e;
}

function shuffled(arr, seed) {
  return arr.map((x, i) => [hash(seed + ":" + i), x]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
}

export async function mount(figure) {
  const { page, config, data, passage: passageSel } = figure.dataset;
  const [shared, pageConf, submissions, index, synonyms] = await Promise.all([
    getJSON(`${config}/shared.json`, { overrides: {}, blocked: {} }),
    getJSON(`${config}/${page}.json`, { prompts: [], passageAssoc: {}, undepicted: [] }),
    getJSON(`${config}/submissions/${page}.json`, []),
    getJSON(`${data}/index.json`, null),
    getJSON(`${data}/synonyms.json`, { syn: {}, lemma: {} }),
  ]);
  if (!index) { figure.append(h("p", { class: "lw-error" }, "The illustration couldn't load.")); return; }

  const passageText = [...document.querySelectorAll(passageSel)].map(n => n.textContent).join(" ");
  const scenes = createSceneBuilder({ index, synonyms, shared, pageConf, passageText });
  const store = createEmojiStore({ baseUrl: data, tones: index.tones });
  const reduceMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const id = `lw${++uid}`;
  const prompts = pageConf.prompts && pageConf.prompts.length ? pageConf.prompts : ["Write a response to this passage."];
  const earlierPick = shuffled(submissions, String(Date.now())).slice(0, EARLIER_SHOWN);

  const state = { density: 3, style: { ...DEFAULT_STYLE }, prompt: Math.floor(Math.random() * prompts.length), previous: undefined, showEarlier: true };

  // ---- UI
  const promptText = h("label", { for: `${id}-text`, class: "lw-prompt-text" });
  const textarea = h("textarea", { id: `${id}-text`, class: "lw-text", rows: "5" });
  const slider = (label, key, min, max, step) => {
    const input = h("input", { type: "range", min, max, step, value: state.style[key] });
    input.addEventListener("input", () => { state.style[key] = Number(input.value); draw(); });
    return h("label", {}, label + " ", input);
  };
  const density = h("input", { type: "range", min: "1", max: "5", step: "1", value: String(state.density) });
  const densityLabel = h("span", { class: "lw-density-label" });
  const lineArt = h("input", { type: "checkbox" });
  lineArt.checked = state.style.emojiLine;              // line art by default
  lineArt.addEventListener("change", () => { state.style.emojiLine = lineArt.checked; draw(); });
  const tones = h("span", { class: "lw-tones", role: "radiogroup", "aria-label": "skin tone" }, "skin tone ",
    ...TONES.map(([name, colour], i) => {
      const r = h("input", { type: "radio", name: `${id}-tone`, value: String(i), "aria-label": name });
      if (i === 0) r.checked = true;
      r.addEventListener("change", () => { state.style.tone = i; draw(); });
      return h("label", { title: name }, r, h("i", { style: `background:${colour}` }));
    }));
  const svg = svgEl("svg", { class: "lw-figure", role: "img", "aria-label": "Line drawing of this page’s passage and your response, walked as one line", "aria-describedby": `${id}-yours`, xmlns: "http://www.w3.org/2000/svg" });
  const yours = h("div", { class: "lw-legend", id: `${id}-yours` });
  const theirs = h("div", { class: "lw-legend" });

  const earlierBox = h("input", { type: "checkbox" });
  earlierBox.checked = true;
  earlierBox.addEventListener("change", () => { state.showEarlier = earlierBox.checked; draw(); });
  const earlierToggle = earlierPick.length ? h("label", {}, earlierBox, " show earlier readers") : null;
  const nameInput = h("input", { type: "text", maxlength: "60", placeholder: "optional" });
  const status = h("p", { class: "lw-status", role: "status" });
  const currentSubmission = () => buildSubmission({ page, prompt: prompts[state.prompt], text: textarea.value, name: nameInput.value.trim(),
    density: state.density, style: { ...state.style } });
  const copy = async () => {
    const { body } = currentSubmission();
    try { await navigator.clipboard.writeText(body); status.textContent = "Copied. Paste it into an email to the address above."; }
    catch { status.textContent = "Copying isn't available here; select the text below and copy it."; status.append(h("textarea", { readonly: "", rows: "6" }, body)); }
  };
  const send = () => {
    if (!textarea.value.trim()) { status.textContent = "Write something first."; return; }
    const { url, tooLong } = mailtoUrl(currentSubmission());
    if (tooLong) { status.textContent = "This is too long for an email link. Use “Copy submission” and paste it into an email instead."; return; }
    window.location.href = url;
    status.textContent = "Your email app should open with the message ready to send. If nothing opened, use “Copy submission” and paste it into an email.";
  };
  const addressText = h("span", { class: "lw-address" });
  const optin = h("details", { class: "lw-optin" },
    h("summary", {}, "Allow my input to be used for the next reader"),
    h("p", {}, "Send your response by email to ", addressText, ". Glenn reads every submission; nothing is shown to other readers until he approves it. " +
      "The email shows him your email address; only what's in the message is kept. Shared drawings use OpenMoji emoji and are shared under CC BY-SA 4.0."),
    h("label", {}, "Name or handle to show with your line ", nameInput),
    h("div", { class: "lw-row" }, h("button", { type: "button", onclick: send }, "Send by email"), h("button", { type: "button", onclick: copy }, "Copy submission")),
    status);
  addressText.textContent = ADDRESS_PARTS.join(" [at] ");

  const download = (blob, name) => { const a = h("a", { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const svgBlob = () => new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
  const savePNG = () => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = W * 2; c.height = H * 2;
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => b && download(b, `linewalk-${page}.png`));
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(svgBlob());
  };

  figure.replaceChildren(
    svg,
    h("div", { class: "lw-prompt" }, promptText,
      h("button", { type: "button", title: "Show a different prompt", onclick: () => { state.prompt = (state.prompt + 1) % prompts.length; showPrompt(); } }, "another prompt ↻")),
    textarea,
    h("div", { class: "lw-row" }, earlierToggle, h("label", {}, "density ", density, " ", densityLabel),
      h("button", { type: "button", onclick: () => download(svgBlob(), `linewalk-${page}.svg`) }, "Save SVG"),
      h("button", { type: "button", onclick: savePNG }, "Save PNG")),
    h("div", { class: "lw-row lw-style" }, h("strong", {}, "your style"),
      slider("weight", "weight", "0.6", "5", "0.1"), slider("curve", "curve", "0", "2.5", "0.1"),
      slider("stride", "stride", "0.5", "2", "0.05"), slider("emoji size", "emojiScale", "0.5", "2.2", "0.05"),
      h("label", {}, lineArt, " line-art emoji"), tones),
    optin,
    h("p", { class: "lw-credit" }, "All emoji designed by ", h("a", { href: "https://openmoji.org/" }, "OpenMoji"),
      " – the open-source emoji and icon project. License: ", h("a", { href: "https://creativecommons.org/licenses/by-sa/4.0/" }, "CC BY-SA 4.0"),
      ". Synonyms from ", h("a", { href: "https://wordnet.princeton.edu/" }, "WordNet 3.0"), ", Princeton University (",
      h("a", { href: "https://wordnet.princeton.edu/license-and-commercial-use" }, "license"), ")."),
    h("h3", {}, "Your drawing"), yours,
    h("h3", {}, "The passage's drawing"), theirs);

  const showPrompt = () => { promptText.textContent = prompts[state.prompt]; };
  const showDensity = () => { densityLabel.textContent = DENSITY_LABEL[state.density]; };
  density.addEventListener("input", () => { state.density = Number(density.value); showDensity(); draw(); });
  textarea.addEventListener("input", () => draw());
  // many input events in one frame -> one redraw
  let pending = false;
  function draw() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; redraw(); });
  }

  // ---- legend rows: an emoji icon and text, all set as text
  const row = (hex, mode, tone, parts) => {
    const icon = svgEl("svg", { viewBox: "0 0 72 72", "aria-hidden": "true" });
    store.get(hex, mode, tone).then(m => { if (m) icon.innerHTML = m; });
    const text = h("span", {});
    for (const [kind, s] of parts) text.append(kind === "b" ? h("b", {}, s) : kind === "i" ? h("i", {}, s) : s);
    return h("div", {}, icon, text);
  };
  const how = m => ` (${TIER_LABEL[m.how]}${m.via ? ` “${m.via}”` : ""})`;

  function redraw() {
    const st = state.style;
    const scene = scenes.build({ text: textarea.value, density: state.density, style: st, earlier: state.showEarlier ? earlierPick : [] });
    const conn = { same: scene.same }, signs = scene.signs, evoked = scene.evoked, passageSigns = scene.passageSigns;
    state.previous = renderFigure(svg, scene,
      { store, style: st, animate: !reduceMotion(), previous: state.previous });

    // legends
    yours.replaceChildren();
    for (const s of conn.same) yours.append(row(s.q.hex, "line", 0, [["b", s.word], ["", ` → the passage's own ${index.names[s.q.hex] || "emoji"} (“${s.q.word}”): ${s.again ? "met again, a long link" : "your line rises to it"}`]]));
    const seen = new Set();
    for (const m of signs) {
      if (seen.has(m.word + m.hex)) continue; seen.add(m.word + m.hex);
      const ev = evoked.get(m);
      yours.append(row(m.hex, st.emojiLine ? "line" : "color", st.tone, [["b", m.word], ["", ` → ${index.names[m.hex] || "emoji"}`], ["i", how(m)],
        ...(ev ? [["", `; evokes “${ev.q.word}” via `], ["i", ev.shared.join(", ")]] : [])]));
    }
    if (!yours.childNodes.length) yours.textContent = "Nothing matched yet.";
    for (const e of scene.earlier) if (e.name) yours.append(h("div", { class: "lw-earlier" }, "An earlier reader: ", h("b", {}, String(e.name))));
    theirs.replaceChildren();
    const pseen = new Set();
    for (const q of passageSigns) {
      if (pseen.has(q.word + q.hex)) continue; pseen.add(q.word + q.hex);
      theirs.append(row(q.hex, "line", 0, [["b", q.word], ["", ` → ${index.names[q.hex] || "emoji"}`], ["i", how(q)]]));
    }
  }

  showPrompt(); showDensity(); redraw();
}
