#!/usr/bin/env python3
"""Put the site map, drawn by linewalk, and the reader's trail on every page of the hypertext site.

nav.json is the single source for the pages: label, place on the map, emoji. The links are read from
the pages themselves: every <a> in a page's text that points to another page of the site (the map and
trail blocks are skipped). Both go into nav-site.json, which linewalk/src/nav.js draws in the browser.

The map: each page gets it above its first heading (and above the trail), between <!-- MAP START --> and
<!-- MAP END -->, with that page marked as the current page. Inside the map is a plain list of the pages, which shows if the
drawing can't load. index.html's map replaces its old figure the first time; its caption keeps its other
sentences. The old map script (hypertext-map.js) is unlinked from every page.

The trail: each page gets, just before its <h2>, between <!-- TRAIL START --> and <!-- TRAIL END -->, one
passage for every link in the site's text that leads to it: the sentence the link sits in, quoted, with
the link's words linking back. trail.js shows the passage for the link the reader actually clicked. With
no click to follow (a direct visit, or a click on the map), the passage from the page above it in its
branch shows, if that page links to it; otherwise none.

Pages listed under "retired" in nav.json are left alone. Run again after editing nav.json or changing
links in the pages.

    python3 -I build_map.py --dry-run   # report what would change, write nothing
    python3 -I build_map.py             # write nav-site.json and the pages
"""
import html
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
START, END = "<!-- MAP START -->", "<!-- MAP END -->"
TSTART, TEND = "<!-- TRAIL START -->", "<!-- TRAIL END -->"
OLD_SCRIPT = '<script src="hypertext-map.js" defer></script>\n'
CSS_AFTER = '<link rel="stylesheet" href="hypertext.css">'
CSS = '\n  <link rel="stylesheet" href="linewalk/src/nav.css">'
SCRIPT = ('<script type="module">import { mountNav } from "./linewalk/src/nav.js"; '
          'document.querySelectorAll(".lw-nav").forEach(mountNav);</script>\n')
TRAIL_SCRIPT = '<script src="trail.js" defer></script>\n'
INDEX_FIGURE = re.compile(r'<figure class="placeholder-figure map-figure">.*?</figure>\n', re.S)
OLD_CAPTION_SENTENCE = re.compile(r"Map of this site: each sheet is a page, each arrow a link written into its text\. "
                                  r"Drag the pages; click one to go there\. ?")
DESCRIBE = ("Each knot is a page of this site, each line a link written into its text, walked from the "
            "link&rsquo;s own words. Click a page to go there.")
ANCHOR = re.compile(r'<a href="([^"#]+)"[^>]*>(.*?)</a>', re.S)
SENTENCE_END = re.compile(r"(?<=[.?!”)])\s+(?=[A-Z“‘<])")


def file_of(p):
    return "index.html" if p["href"] == "./" else p["href"]


def text_part(page):
    """The part of a page whose links count: its text, without the map or the trail."""
    body = re.search(r'<div class="wrapper node">(.*?)</main>', page, re.S)
    if not body:
        return ""
    s = re.sub(re.escape(START) + ".*?" + re.escape(END), "", body.group(1), flags=re.S)
    s = re.sub(re.escape(TSTART) + ".*?" + re.escape(TEND), "", s, flags=re.S)
    s = INDEX_FIGURE.sub("", s)
    return re.sub(r"<svg.*?</svg>", "", s, flags=re.S)


def plain(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s)).strip()


def sentences_with_links(paragraph):
    """Split a paragraph's HTML into sentences (never inside a tag); yield (sentence html, [anchor matches])."""
    para = re.sub(r"<!--.*?-->", "", paragraph, flags=re.S)
    cuts = [0]
    for m in SENTENCE_END.finditer(para):
        before = para[:m.start()]
        if before.rfind("<") <= before.rfind(">"):          # not inside a tag
            cuts.append(m.end())
    cuts.append(len(para))
    for a, b in zip(cuts, cuts[1:]):
        s = para[a:b].strip()
        if s:
            yield s


def read_links(pages):
    """Every text link between site pages: (from id, to id, link text, sentence html), in page order."""
    by_href = {p["href"]: p["id"] for p in pages}
    by_href["index.html"] = "index"
    out = []
    for p in pages:
        text = text_part((HERE / file_of(p)).read_text(encoding="utf-8"))
        for branch in re.findall(r'<p class="branch">(.*?)</p>', text, re.S):   # on the map, not in the trail
            for m in ANCHOR.finditer(branch):
                to = by_href.get(m.group(1))
                if to and to != p["id"]:
                    out.append((p["id"], to, plain(m.group(2)), None, m))
        for para in re.findall(r"<p>(.*?)</p>", text, re.S):          # paragraphs: on the map and in the trail
            for sentence in sentences_with_links(para):
                for m in ANCHOR.finditer(sentence):
                    to = by_href.get(m.group(1))
                    if to and to != p["id"]:
                        out.append((p["id"], to, plain(m.group(2)), sentence, m))
    return out


def map_links(found):
    links, seen = [], set()
    for frm, to, text, _, _ in found:
        if (frm, to) not in seen:
            seen.add((frm, to))
            links.append({"from": frm, "to": to, "text": text})
    return links


def trail_block(page, pages, found):
    """The passages for every link leading to `page`; the one from its branch parent is shown by default."""
    by_id = {p["id"]: p for p in pages}
    text = (HERE / file_of(page)).read_text(encoding="utf-8")
    parent = re.search(r'<p class="branch"><a href="([^"]+)"', text)
    parent_id = next((p["id"] for p in pages if parent and p["href"] == parent.group(1)), None)
    items, shown, seen = [], False, set()
    for frm, to, words, sentence, m in found:
        if to != page["id"] or sentence is None or (frm, words) in seen:
            continue
        seen.add((frm, words))
        src = by_id[frm]
        back = f'<a class="trail-clicked" href="{src["href"]}">{m.group(2)}</a>'
        pre, post = (re.sub(r'<a href="%s"[^>]*>(.*?)</a>' % re.escape(page["href"]), r"\1", s, flags=re.S)
                     for s in (sentence[:m.start()], sentence[m.end():]))   # no links to the page you're on
        quoted = pre + back + post
        default = not shown and frm == parent_id
        shown = shown or default
        hidden = "" if default else " hidden"
        items.append(f'  <blockquote class="trail-from" data-from="{frm}" data-text="{html.escape(words, quote=True)}"{hidden}>\n'
                     f'    <p class="trail-source">&#8617; from <a href="{src["href"]}">{html.escape(src["label"])}</a></p>\n'
                     f'    <p>{quoted}</p>\n  </blockquote>')
    body = "\n".join(items)
    return (f'{TSTART}\n<aside class="trail" aria-label="How you got here">\n{body}\n</aside>\n{TEND}\n' if items
            else f"{TSTART}\n{TEND}\n")


def map_block(pages, current, caption):
    items = []
    for p in pages:
        here = ' aria-current="page"' if p["id"] == current else ""
        items.append(f'    <li><a href="{p["href"]}"{here}>{html.escape(p["label"])}</a></li>')
    data_current = f' data-current="{current}"' if current else ""
    return (f'{START}\n<a class="skip-link" href="#page-text">Skip the map</a>\n<figure class="map-figure page-map">\n'
            f'  <div class="lw-nav"{data_current} data-site="nav-site.json" data-data="linewalk/data">\n'
            f'   <ul class="lw-nav-list">\n' + "\n".join(items) + "\n   </ul>\n  </div>\n"
            f'  <figcaption>{caption}</figcaption>\n</figure>\n<div id="page-text" tabindex="-1"></div>\n{END}\n')


def update(text, name, pages, page, trail):
    current, label = (page["id"], page["label"]) if page else (None, None)
    if name == "index.html" and START not in text:
        old = INDEX_FIGURE.search(text)
        if not old:
            sys.exit("index.html: no map figure and no MAP START; nothing written")
        cap = re.search(r"<figcaption>(.*?)</figcaption>", old.group(0), re.S).group(1)
        caption = OLD_CAPTION_SENTENCE.sub(DESCRIBE + " ", cap).strip()
        text = text.replace(old.group(0), map_block(pages, current, caption), 1)
    caption = (f"You are here: {html.escape(label)}. " if label else "") + DESCRIBE
    if name == "index.html":
        caption = re.search(re.escape(START) + r".*?<figcaption>(.*?)</figcaption>", text, re.S).group(1)
    # the trail sits just before the first heading
    if trail is not None:
        if TSTART in text:
            text = re.sub(re.escape(TSTART) + r".*?" + re.escape(TEND) + r"\n?", lambda m: trail, text, count=1, flags=re.S)
        elif "<h2>" in text:
            text = text.replace("<h2>", trail + "<h2>", 1)
        else:
            sys.exit(f"{name}: no <h2> to put the trail before; nothing written")
        if TRAIL_SCRIPT not in text:
            text = text.replace("</body>", TRAIL_SCRIPT + "</body>", 1)
    # the map sits above the first heading (and above the trail), wherever it was before
    text = re.sub(re.escape(START) + r".*?" + re.escape(END) + r"\n?", "", text, count=1, flags=re.S)
    above = TSTART if TSTART in text else "<h2>"
    if above not in text:
        sys.exit(f"{name}: no heading to put the map above; nothing written")
    text = text.replace(above, map_block(pages, current, caption) + above, 1)
    text = text.replace(OLD_SCRIPT, "")
    if CSS.strip() not in text:
        if CSS_AFTER not in text:
            sys.exit(f"{name}: hypertext.css link not found; nothing written")
        text = text.replace(CSS_AFTER, CSS_AFTER + CSS, 1)
    if SCRIPT not in text:
        text = text.replace("</body>", SCRIPT + "</body>", 1)
    return text


def main():
    dry = "--dry-run" in sys.argv
    conf = json.loads((HERE / "nav.json").read_text(encoding="utf-8"))
    pages, retired = conf["pages"], set(conf.get("retired", []))
    for p in pages:
        if not (HERE / file_of(p)).exists():
            sys.exit(f"nav.json: {file_of(p)} does not exist; nothing written")
    found = read_links(pages)
    links = map_links(found)
    site = json.dumps({"pages": [{k: p[k] for k in ("id", "href", "label", "map", "emoji")} for p in pages],
                       "links": links}, ensure_ascii=False, indent=1) + "\n"

    by_file = {file_of(p): p for p in pages}
    writes = []
    nav_site = HERE / "nav-site.json"
    if not nav_site.exists() or nav_site.read_text(encoding="utf-8") != site:
        writes.append((nav_site, site, f"{len(pages)} pages, {len(links)} links"))
    for path in sorted(HERE.glob("*.html")):
        if path.name in retired:
            print(f"skipped:      {path.name} (retired)")
            continue
        old = path.read_text(encoding="utf-8")
        p = by_file.get(path.name)
        trail = trail_block(p, pages, found) if p else None
        new = update(old, path.name, pages, p, trail)
        if new != old:
            n = trail.count("<blockquote") if trail else 0
            writes.append((path, new, f"current = {p['id'] if p else '(none)'}; trail passages = {n}"))
        else:
            print(f"unchanged:    {path.name}")
    for path, text, what in writes:
        print(f"{'would update' if dry else 'updated'}: {path.name:28} {what}")
        if not dry:
            path.write_text(text, encoding="utf-8")
    print(f"\n{len(writes)} file(s) {'would change' if dry else 'changed'}.")


if __name__ == "__main__":
    main()
