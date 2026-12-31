// Routing, the top bar, search, theme, and the hand-off between list and map.
import * as data from "./data.mjs";
import {h, mount, icon, debounce} from "./ui.mjs";
import {SUBSETS, MIN_ACRES} from "../engine/subsets.mjs";

const main = document.getElementById("main");
const shell = document.getElementById("shell");
const DEFAULT_USE = "dc";

// ---- routes -----------------------------------------------------------------------
//   #/                      finder, last use chosen
//   #/find/<use>?state=OH&first=land&only=ready&acres=100&kind=superfund&tab=open
//   #/site/<id>?for=<use>
//   #/topic/<group>          reference tables of a use group
//   #/place/<state>?sort=community&county=Pulaski   best reuse of every site in a state
//   #/replay                Illinois coal-to-solar evidence
//   #/audit                 where new solar and battery plants went
//   #/compare/<use>         compare national screening results
//   #/method
const decode = part => { try { return decodeURIComponent(part); } catch { return part; } };   // a stray % stays as typed
export function parseRoute(hash = location.hash) {
  const [path, query = ""] = hash.replace(/^#\/?/, "").split("?");
  const parts = path.split("/").filter(Boolean).map(decode);
  const q = new URLSearchParams(query);
  if (parts[0] === "site" && parts[1]) return {view: "site", id: parts.slice(1).join("/"), use: q.get("for")};
  if (parts[0] === "compare") return {view: "compare", use: parts[1] || null};
  if (parts[0] === "replay") return {view: "replay"};
  if (parts[0] === "audit") return {view: "audit"};
  if (parts[0] === "years") return {view: "years", ...Object.fromEntries(["state", "kind", "era"].map(k => [k, q.get(k)]))};
  if (parts[0] === "method") return {view: "method"};
  if (parts[0] === "place") return {view: "place", state: (parts[1] || "").toUpperCase(), ...Object.fromEntries(["sort", "kind", "use", "county", "idle", "tab"].map(k => [k, q.get(k)]))};
  if (parts[0] === "topic") return {view: "topic", topic: parts[1] || null};
  return {view: "find", use: parts[0] === "find" ? parts[1] || null : null, state: q.get("state"), first: q.get("first"), only: Object.hasOwn(SUBSETS, q.get("only") || "") ? q.get("only") : null,
    acres: MIN_ACRES.includes(Number(q.get("acres"))) ? Number(q.get("acres")) : null, kind: q.get("kind"), tab: q.get("tab") === "open" ? "open" : "fit"};
}
export function findHash({use, state, first, tab, only, acres, kind}) {
  const q = new URLSearchParams();
  if (only) q.set("only", only);
  if (state) q.set("state", state);
  if (acres) q.set("acres", acres);
  if (kind) q.set("kind", kind);
  if (first) q.set("first", first);
  if (tab === "open") q.set("tab", "open");
  const s = q.toString();
  return `#/find/${encodeURIComponent(use)}${s ? "?" + s : ""}`;
}
export const siteHash = (id, use) => `#/site/${encodeURIComponent(id)}${use ? `?for=${encodeURIComponent(use)}` : ""}`;

const remember = {
  get use() { try { return localStorage.getItem("use"); } catch { return null; } },
  set use(v) { try { localStorage.setItem("use", v); } catch { /* private mode */ } },
};

// ---- map: loaded when it will be seen ------------------------------------------------
let mapModule = null;
let mapTries = 0;
const wide = () => matchMedia("(min-width: 1001px)").matches;
export const map = {
  wanted: null,                                          // last thing the views asked the map to show
  shown: null,                                           // the last request the map actually drew
  async ready() {
    // Some browsers remember a failed module by its address, so a retry asks under a new one.
    mapModule = mapModule || import(mapTries ? `./map.mjs?try=${mapTries}` : "./map.mjs").catch(err => { mapModule = null; mapTries++; throw err; });
    return (await mapModule).api;
  },
  async show(want) {
    this.wanted = want;
    if (!wide() && document.body.dataset.show !== "map") return;       // not visible: remember and stop
    try { await (await this.ready()).show(want); this.shown = want; } catch (err) { console.error(err); document.getElementById("maphint").textContent = "The map could not load."; }
  },
};
// A window that widens brings the map into view, so draw what it missed.
matchMedia("(min-width: 1001px)").addEventListener("change", e => { if (e.matches && map.wanted && map.wanted !== map.shown) map.show(map.wanted); });

// ---- views ---------------------------------------------------------------------------
const views = {find: () => import("./find.mjs"), site: () => import("./site.mjs"), method: () => import("./method.mjs"), topic: () => import("./topic.mjs"), place: () => import("./place.mjs"), replay: () => import("./replay.mjs"), compare: () => import("./compare.mjs"), audit: () => import("./audit.mjs"), years: () => import("./years.mjs")};
let current = 0, moved = false, scrollMemo = new Map();

async function route() {
  const r = parseRoute();
  const turn = ++current;
  const manifest = await data.manifest();
  if (r.view === "find") {
    const known = manifest.uses.some(u => u.key === r.use);
    if (!known) r.use = manifest.uses.some(u => u.key === remember.use) ? remember.use : DEFAULT_USE;
    remember.use = r.use;
  } else if (r.view === "compare" && !manifest.uses.some(u => u.key === r.use)) {
    r.use = DEFAULT_USE;
  }
  document.querySelectorAll("[data-nav]").forEach(a => {
    if (a.dataset.nav === (r.view === "audit" ? "replay" : ["method", "replay", "years"].includes(r.view) ? r.view : "find")) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  shell.toggleAttribute("data-wide", ["method", "topic", "replay", "compare", "audit", "years"].includes(r.view));
  if (r.view !== "find") setShow("list");
  const mod = await views[r.view]();
  if (turn !== current) return;
  const key = location.hash;
  await mod.render(main, r, {manifest, map, stale: () => turn !== current});
  if (turn !== current) return;
  const y = scrollMemo.get(key);
  (wide() ? main : document.scrollingElement).scrollTop = y || 0;
  // A link that opened this view is gone with the old one. Keyboard focus would restart at the top of the page.
  if (document.activeElement === document.body && moved) main.focus({preventScroll: true});
  moved = true;
  document.title = (main.querySelector("h1")?.textContent || "Brownfield Opportunities") + (r.view === "find" ? "" : " · Brownfield Opportunities");
}
function saveScroll() { scrollMemo.set(location.hash, (wide() ? main : document.scrollingElement).scrollTop); }
main.addEventListener("click", e => { if (e.target.closest("a[href^='#/']")) saveScroll(); }, true);
addEventListener("hashchange", go);

// Old links used ?site=<id>.
const legacy = new URLSearchParams(location.search).get("site") || new URLSearchParams(location.search).get("epa_id");
if (legacy) history.replaceState(null, "", `${location.pathname}${siteHash(legacy)}`);

// ---- list or map on small screens ------------------------------------------------------
function setShow(what) {
  document.body.dataset.show = what;
  document.querySelectorAll(".viewswitch button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.show === what)));
  if (what === "map" && map.wanted) map.show(map.wanted);
}
document.querySelector(".viewswitch").addEventListener("click", e => {
  const b = e.target.closest("button[data-show]");
  if (b) setShow(b.dataset.show);
});
document.querySelector(".viewswitch [data-show=list]").prepend(icon("list"));
document.querySelector(".viewswitch [data-show=map]").prepend(icon("map"));

// ---- theme --------------------------------------------------------------------------------
const themeBtn = document.getElementById("theme");
function paintTheme() {
  const dark = document.documentElement.dataset.theme === "dark";
  mount(themeBtn, icon(dark ? "sun" : "moon", 18));
  document.querySelector("meta[name=theme-color]").content = dark ? "#0f1113" : "#f3f1ea";
}
themeBtn.addEventListener("click", async () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("theme", next); } catch { /* private mode */ }
  paintTheme();
  if (mapModule) (await map.ready()).retheme();
});
paintTheme();

// ---- search ---------------------------------------------------------------------------------
const q = document.getElementById("q"), list = document.getElementById("q-list");
document.getElementById("search").prepend(icon("search"));
let idx = null, keys = null, picked = -1, results = [];
async function loadIndex() {
  if (idx) return;
  const [i, g] = await Promise.all([data.index(), data.geo()]);
  keys = i.n.map((n, k) => `${n} ${i.c[k]} ${g.state[k] || ""}`.toLowerCase());
  idx = {...i, state: g.state};
}
function find(text) {
  const t = text.trim().toLowerCase();
  if (t.length < 2) return [];
  const starts = [], word = [], has = [];
  for (let k = 0; k < keys.length && starts.length < 8; k++) {
    const p = keys[k].indexOf(t);
    if (p < 0) continue;
    if (p === 0) starts.push(k); else if (keys[k][p - 1] === " ") { if (word.length < 8) word.push(k); } else if (has.length < 8) has.push(k);
  }
  const byId = idx.id.findIndex(id => id.toLowerCase() === t);
  return [...(byId >= 0 ? [byId] : []), ...starts, ...word, ...has].slice(0, 8);
}
function paintResults() {
  list.hidden = false; q.setAttribute("aria-expanded", "true");
  mount(list, results.length
    ? results.map((k, n) => h("li", {role: "option", id: `q-${n}`, "aria-selected": String(n === picked), "data-k": k},
        h("span", idx.n[k]), h("span", [idx.c[k], idx.state[k]].filter(Boolean).join(", "))))
    : h("li.none", "No site matches. Try a town or part of a name."));
  if (picked >= 0) q.setAttribute("aria-activedescendant", `q-${picked}`); else q.removeAttribute("aria-activedescendant");
}
function closeResults() { list.hidden = true; q.setAttribute("aria-expanded", "false"); picked = -1; }
function choose(k) { closeResults(); q.value = ""; q.blur(); location.hash = siteHash(idx.id[k]); }
q.addEventListener("focus", () => loadIndex().catch(console.error), {once: true});
q.addEventListener("input", debounce(async () => {
  await loadIndex();
  if (q.value.trim().length < 2) return closeResults();
  results = find(q.value); picked = results.length ? 0 : -1; paintResults();
}, 120));
q.addEventListener("keydown", e => {
  if (list.hidden) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); picked = (picked + (e.key === "ArrowDown" ? 1 : -1) + results.length) % Math.max(1, results.length); paintResults(); }
  else if (e.key === "Enter" && results[picked] !== undefined) { e.preventDefault(); choose(results[picked]); }
  else if (e.key === "Escape") closeResults();
});
list.addEventListener("mousedown", e => { const li = e.target.closest("li[data-k]"); if (li) { e.preventDefault(); choose(Number(li.dataset.k)); } });
q.addEventListener("blur", () => setTimeout(closeResults, 120));
addEventListener("keydown", e => { if (e.key === "/" && !/input|select|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); } });

function go() {
  const done = route(), turn = current;
  done.catch(err => {
    console.error(err);
    if (turn !== current) return;                        // a newer view is already on its way
    mount(main, h("h1", "The site data did not load"), h("p.lede", "Check the connection and reload the page."),
      h("button.more", {type: "button", onclick: () => location.reload()}, "Reload"));
  });
}
// "#main" is not a route, so the skip link moves focus and leaves the address alone.
document.querySelector("a.skip").addEventListener("click", e => { e.preventDefault(); main.focus(); });
go();
window.__atlas = {data, map, parseRoute};          // a handle for browser tests
