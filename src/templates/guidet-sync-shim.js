/* Guidet læring (built in the data project) does not load the site's bundle: this gives sync.js and syncui.js what they
   need from it. render.py joins this file, the popup's rules from common.css, sync.js and syncui.js into assets/guidet-sync.js.
   The page already has I18N, t() and the light/dark button. */
(() => {
  "use strict";
  const PD3 = (window.PD3 = window.PD3 || {});
  PD3.el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") n.className = v; else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return n;
  };
  const style = document.createElement("style");
  style.textContent = {{CSS}};
  document.head.append(style);
})();
