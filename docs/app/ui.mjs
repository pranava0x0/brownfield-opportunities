// Small DOM helpers. Text always goes in as text, never as markup.
export function h(tag, attrs, ...kids) {
  const [name, ...classes] = tag.split(".");
  const el = document.createElementNS(SVG.has(name) ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml", name || "div");
  if (classes.length) el.setAttribute("class", classes.join(" "));
  if (attrs && (typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.setAttribute("class", [el.getAttribute("class"), v].filter(Boolean).join(" "));
    else if (k === "style" && typeof v === "object") { for (const [p, x] of Object.entries(v)) p.startsWith("--") ? el.style.setProperty(p, x) : (el.style[p] = x); }
    else if (k === "hidden" || k === "disabled" || k === "selected" || k === "checked" || k === "open") { if (v) el.setAttribute(k, ""); }
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  add(el, kids);
  return el;
}
const SVG = new Set(["svg", "path", "circle", "rect", "line", "g", "polyline"]);
function add(el, kids) {
  for (const kid of kids) {
    if (kid === null || kid === undefined || kid === false) continue;
    if (Array.isArray(kid)) add(el, kid);
    else el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
}
export const clear = el => { while (el.firstChild) el.firstChild.remove(); return el; };
export const mount = (el, ...kids) => { clear(el); add(el, kids); return el; };

// Addresses that come from data are linked only when they are web addresses.
export const isWebUrl = url => typeof url === "string" && /^https?:\/\//i.test(url);

export const num = v => Math.round(v).toLocaleString("en-US");
export const pct = v => `${Math.round(v * 100)}%`;
export const ordinal = n => { const t = n % 100, u = n % 10; return n + (t >= 11 && t <= 13 ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th"); };
// An acronym keeps its capitals: "NRC licensing", not "nRC licensing".
export const lower = s => s && /^[A-Z][^A-Z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;

// Line icons, 16 px, drawn with the text colour.
const PATHS = {
  search: "M7 12.5a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11Zm4-1.5 3.5 3.5",
  check: "M3 8.5 6.5 12 13 4.5",
  x: "M4 4l8 8M12 4l-8 8",
  dot: "M8 5.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z",
  question: "M6 6.2a2 2 0 1 1 3 1.7c-.6.4-1 .8-1 1.6M8 12v.3",
  arrow: "M3 8h10M9 4l4 4-4 4",
  back: "M13 8H3M7 4 3 8l4 4",
  map: "M1.5 4 6 2l4 2 4.5-2v10L10 14l-4-2-4.5 2V4ZM6 2v10M10 4v10",
  list: "M5 4h9M5 8h9M5 12h9M2 4h.5M2 8h.5M2 12h.5",
  sun: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1M12 12l1 1M3 13l1-1M12 4l1-1",
  moon: "M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5Z",
  link: "M6.5 9.5 9.5 6.5M7 4.5l1-1a2.8 2.8 0 0 1 4 4l-1 1M9 11.5l-1 1a2.8 2.8 0 0 1-4-4l1-1",
  out: "M6 3H3v10h10v-3M9 3h4v4M13 3 7.5 8.5",
};
export function icon(name, size = 16) {
  return h("svg.icon", {viewBox: "0 0 16 16", width: size, height: size, fill: "none", stroke: "currentColor",
    "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true"}, h("path", {d: PATHS[name] || PATHS.dot}));
}

// "Top 50 under 94% of weightings", with the range when a fact is missing.
export function shareText(lo, hi, n) {
  const a = Math.round(lo * 100), b = Math.round(hi * 100);
  if (a === 100 && b === 100) return `Top ${n} however the factors are weighed`;
  if (b === 0) return `Outside the top ${n} however the factors are weighed`;
  return a === b ? `Top ${n} under ${a}% of weightings` : `Top ${n} under ${a}% to ${b}% of weightings`;
}
export function rankText(rank, tied) {
  return tied > 1 ? `Joint ${ordinal(rank)} of ${num(tied)}` : ordinal(rank);
}
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
