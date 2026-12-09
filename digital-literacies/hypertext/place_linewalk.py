#!/usr/bin/env python3
"""Put a linewalk figure on pages of the hypertext site, in place of the placeholder figure.

For each page: replaces its one <figure class="placeholder-figure">…</figure> with a linewalk figure,
links linewalk.css after hypertext.css, and adds the module script before </body>.
A page that already has a linewalk figure is left alone ("unchanged"). A page with no placeholder,
or more than one, stops the run with an error.

    python3 -I place_linewalk.py --dry-run          # report what would change, write nothing
    python3 -I place_linewalk.py                    # write the pages
    python3 -I place_linewalk.py genealogy          # only some pages
"""
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PAGES = ["genealogy", "revolution", "literacy-myth", "two-literacies"]
PLACEHOLDER = re.compile(r'<figure class="placeholder-figure">.*?</figure>', re.S)
FIGURE = ('<figure class="linewalk" data-page="{page}" data-config="linewalk-config" '
          'data-data="linewalk/data" data-passage=".node > h2 + p"></figure>')
CSS_AFTER = '<link rel="stylesheet" href="hypertext.css">'
CSS = '\n  <link rel="stylesheet" href="linewalk/src/linewalk.css">'
SCRIPT = ('<script type="module">import { mount } from "./linewalk/src/linewalk.js"; '
          'document.querySelectorAll("figure.linewalk").forEach(mount);</script>\n')


def convert(html, page):
    if 'class="linewalk"' in html:
        return html, "unchanged"
    found = PLACEHOLDER.findall(html)
    if len(found) != 1:
        sys.exit(f"{page}: expected one placeholder figure, found {len(found)}; nothing written")
    if CSS_AFTER not in html or "</body>" not in html:
        sys.exit(f"{page}: hypertext.css link or </body> not found; nothing written")
    html = PLACEHOLDER.sub(FIGURE.format(page=page), html, count=1)
    html = html.replace(CSS_AFTER, CSS_AFTER + CSS, 1)
    html = html.replace("</body>", SCRIPT + "</body>", 1)
    return html, "would change"


def main(argv):
    dry = "--dry-run" in argv
    pages = [a for a in argv if not a.startswith("--")] or PAGES
    results = []
    for page in pages:                               # check every page before writing any
        path = HERE / f"{page}.html"
        if not path.exists():
            sys.exit(f"{page}: no such page; nothing written")
        old = path.read_text(encoding="utf-8")
        new, status = convert(old, page)
        results.append((path, old, new, status))
    for path, old, new, status in results:
        if status == "unchanged":
            print(f"unchanged     {path.name}")
        elif dry:
            print(f"would change  {path.name}  (placeholder figure -> linewalk; +css link; +module script)")
        else:
            path.write_text(new, encoding="utf-8")
            print(f"changed       {path.name}")


if __name__ == "__main__":
    main(sys.argv[1:])
