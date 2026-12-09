/* The reader's trail: when a reader clicks a link in a page's text, the page they land on opens with
 * the sentence they clicked from (written into each page by build_map.py, one passage per incoming link).
 * Nothing leaves the browser: the click is remembered in sessionStorage for the next page only.
 * Without a remembered click (a direct visit, or a click on the map) the page keeps its default passage.
 */
(function () {
  "use strict";
  var KEY = "hypertext-trail";
  var nav = document.querySelector(".lw-nav");
  var here = nav ? nav.getAttribute("data-current") : null;
  var file = function (href) {
    var path = new URL(href, location.href).pathname;
    var name = path.slice(path.lastIndexOf("/") + 1);
    return name || "index.html";
  };

  // landing: show the passage for the link that was clicked, if it was a link to this page
  var trail = null;
  try { trail = JSON.parse(sessionStorage.getItem(KEY) || "null"); sessionStorage.removeItem(KEY); } catch (e) {}
  if (trail && trail.to === file(location.href)) {
    var passages = document.querySelectorAll(".trail-from");
    var match = null;
    passages.forEach(function (q) {
      if (!match && q.getAttribute("data-from") === trail.from && q.getAttribute("data-text") === trail.text) match = q;
    });
    if (match) passages.forEach(function (q) { q.hidden = q !== match; });
  }

  // leaving: remember a click on a link in the page's text (not the branch line, the trail, or the map)
  document.addEventListener("click", function (evt) {
    var a = evt.target.closest && evt.target.closest(".node > p:not(.branch) a");
    if (!a || !here || new URL(a.href, location.href).origin !== location.origin) return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ from: here, text: a.textContent.trim(), to: file(a.href) }));
    } catch (e) {}
  });
})();
