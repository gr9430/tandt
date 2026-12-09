#!/usr/bin/env python3
"""Put a linewalk figure (the reader's prompt, input and drawing) on every page of the hypertext site.

Pages come from nav.json (retired pages are left alone). For each page:
  - a page without a linewalk figure gets one at the end of its text;
  - every linewalk figure has the heading "Take a line for a walk" just above it;
  - every linewalk figure draws its passage from all of the page's paragraphs (.node > p, not the branch
    line, the trail or the map);
  - linewalk.css is linked after hypertext.css and the module script added before </body>, if missing;
  - linewalk-config/<page>.json and linewalk-config/submissions/<page>.json are created if missing.
    A new page config has no prompts yet (the figure then asks "Write a response to this passage.") and
    the never-depicted list used across the site: wampum, bead(s), node(s).
Existing configs and figures stay where they are. A page whose text can't be found stops the run.

    python3 -I place_linewalk.py --dry-run          # report what would change, write nothing
    python3 -I place_linewalk.py                    # write
    python3 -I place_linewalk.py genealogy          # only some pages
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CONFIG = HERE / "linewalk-config"
PASSAGE = ".node > p:not(.branch)"
FIGURE = ('<figure class="linewalk" data-page="{page}" data-config="linewalk-config" '
          f'data-data="linewalk/data" data-passage="{PASSAGE}"></figure>\n')
CSS_AFTER = '<link rel="stylesheet" href="hypertext.css">'
CSS = '\n  <link rel="stylesheet" href="linewalk/src/linewalk.css">'
SCRIPT = ('<script type="module">import { mount } from "./linewalk/src/linewalk.js"; '
          'document.querySelectorAll("figure.linewalk").forEach(mount);</script>\n')
HEADING = '<h3 class="lw-heading" id="take-a-line">Take a line for a walk</h3>\n'
END_OF_TEXT = "</div>\n</main>"
NEW_CONFIG = {"_draft": True, "prompts": [], "passageAssoc": {}, "undepicted": ["wampum", "bead", "beads", "node", "nodes"]}


def convert(html, page):
    notes = []
    if 'class="linewalk"' not in html:
        if END_OF_TEXT not in html:
            sys.exit(f"{page}: end of the page text not found; nothing written")
        html = html.replace(END_OF_TEXT, FIGURE.format(page=page) + END_OF_TEXT, 1)
        notes.append("+ linewalk figure at end of text")
    if HEADING not in html:
        html = re.sub(r'(<figure class="linewalk")', lambda m: HEADING + m.group(1), html, count=1)
        notes.append("+ heading")
    new = re.sub(r'(<figure class="linewalk"[^>]*data-passage=")[^"]*(")', r"\g<1>" + PASSAGE + r"\2", html)
    if new != html and not notes:
        notes.append("passage = all paragraphs")
    html = new
    if CSS.strip() not in html:
        if CSS_AFTER not in html:
            sys.exit(f"{page}: hypertext.css link not found; nothing written")
        html = html.replace(CSS_AFTER, CSS_AFTER + CSS, 1)
        notes.append("+ css")
    if SCRIPT not in html:
        html = html.replace("</body>", SCRIPT + "</body>", 1)
        notes.append("+ script")
    return html, notes


def main(argv):
    dry = "--dry-run" in argv
    nav = json.loads((HERE / "nav.json").read_text(encoding="utf-8"))
    ids = [p["id"] for p in nav["pages"]]
    pages = [a for a in argv if not a.startswith("--")] or ids
    writes = []
    for page in pages:                               # check every page before writing any
        if page not in ids:
            sys.exit(f"{page}: not in nav.json; nothing written")
        path = HERE / f"{page}.html"
        old = path.read_text(encoding="utf-8")
        new, notes = convert(old, page)
        if new != old:
            writes.append((path, new, "; ".join(notes)))
        conf, subs = CONFIG / f"{page}.json", CONFIG / "submissions" / f"{page}.json"
        if not conf.exists():
            writes.append((conf, json.dumps(NEW_CONFIG, ensure_ascii=False, indent=2) + "\n", "new config (no prompts yet)"))
        if not subs.exists():
            writes.append((subs, "[]\n", "new submissions list"))
    for path, text, what in writes:
        print(f"{'would write' if dry else 'wrote'}  {str(path.relative_to(HERE)):42} {what}")
        if not dry:
            path.write_text(text, encoding="utf-8")
    print(f"\n{len(writes)} file(s) {'would change' if dry else 'changed'}.")


if __name__ == "__main__":
    main(sys.argv[1:])
