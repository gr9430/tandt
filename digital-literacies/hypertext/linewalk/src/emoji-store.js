// linewalk: load OpenMoji drawings on demand, from self-hosted files, and remember them.

/**
 * createEmojiStore({ baseUrl, tones, fetch }) -> { get(hex, mode, tone) -> Promise<string|null> }
 * mode "color" | "line"; tone 1–5 picks a skin-tone variant (colour only). Never rejects.
 */
export function createEmojiStore({ baseUrl, tones = {}, fetch = globalThis.fetch }) {
  const cache = new Map();
  const load = async url => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const text = await res.text();
      const open = text.indexOf(">", text.indexOf("<svg")), close = text.lastIndexOf("</svg>");
      return open < 0 || close < 0 ? null : text.slice(open + 1, close);
    } catch {
      return null;
    }
  };
  return {
    get(hex, mode = "color", tone = 0) {
      const file = mode === "line" ? hex.replace(/-1F3F[B-F]/g, "")          // line art has no skin tones
        : tone >= 1 && tone <= 5 && tones[hex] ? tones[hex][tone - 1] : hex;
      const url = `${baseUrl}/emoji/${mode}/${file}.svg`;
      if (!cache.has(url)) cache.set(url, load(url));
      return cache.get(url);
    },
  };
}
