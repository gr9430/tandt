// linewalk: "allow my input to be used for the next reader" — submissions by email, curated by Glenn.

export const ADDRESS_PARTS = ["hypertext", "glennritchey.xyz"];
const BEGIN = "--- linewalk record v1 ---", END = "--- end ---";
const MAILTO_BUDGET = 1800;
const RANGES = { weight: [0.6, 5, 1.7], curve: [0, 2.5, 1], stride: [0.5, 2, 1], emojiScale: [0.5, 2.2, 1] };
const clamp = (v, lo, hi, dflt) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);

/** The submission address, assembled so it never appears whole in page source. */
export const address = () => ADDRESS_PARTS.join("@");

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/** buildSubmission({ page, prompt, text, name, density, style, date }) -> { subject, body, record } */
export function buildSubmission({ page, prompt, text, name = "", density, style, date = new Date().toISOString().slice(0, 10) }) {
  const record = { v: 1, page, prompt, text, name, density, style, date };
  const body = [
    `Page: ${page}`,
    `Prompt: ${prompt}`,
    `Name: ${name || "(none)"}`,
    "",
    text,
    "",
    BEGIN,
    JSON.stringify(record),
    END,
  ].join("\n");
  return { subject: `linewalk submission: ${page}`, body, record };
}

/** mailtoUrl(submission) -> { url, tooLong }  (long bodies get cut off by some mail apps; offer "copy" instead) */
export function mailtoUrl({ subject, body }) {
  const url = `mailto:${address()}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return { url, tooLong: url.length > MAILTO_BUDGET };
}

/** Check a record's types and clamp its numbers to the documented ranges; null if it isn't a record. */
export function validateRecord(rec) {
  if (!rec || rec.v !== 1 || typeof rec.text !== "string") return null;
  const s = rec.style && typeof rec.style === "object" ? rec.style : {};
  const style = Object.fromEntries(Object.entries(RANGES).map(([k, [lo, hi, d]]) => [k, clamp(s[k], lo, hi, d)]));
  style.emojiLine = s.emojiLine === true;
  style.tone = Number.isInteger(s.tone) && s.tone >= 0 && s.tone <= 5 ? s.tone : 0;
  const str = v => (typeof v === "string" ? v : "");
  return { v: 1, page: str(rec.page), prompt: str(rec.prompt), text: rec.text, name: str(rec.name),
    density: Math.round(clamp(rec.density, 1, 5, 3)), style, date: str(rec.date) };
}

/**
 * Read the machine-readable record back out of an email body. Returns null if it is absent or broken,
 * or if its text or name differ from the readable part Glenn approves.
 */
export function parseRecord(body) {
  const a = body.indexOf(BEGIN), b = body.indexOf(END, a + 1);
  if (a < 0 || b < 0) return null;
  let rec;
  try { rec = validateRecord(JSON.parse(body.slice(a + BEGIN.length, b).trim())); } catch { return null; }
  if (!rec) return null;
  const nameLine = body.match(/^Name: (.*)$/m), textStart = body.indexOf("\n\n");
  if (!nameLine || textStart < 0) return null;
  const readableText = body.slice(textStart + 2, a).replace(/\n\n$/, "");
  const readableName = nameLine[1] === "(none)" ? "" : nameLine[1];
  return readableText === rec.text && readableName === rec.name ? rec : null;
}
