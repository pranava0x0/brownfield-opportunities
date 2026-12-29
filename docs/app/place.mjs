// Best reuse of every site in one state, from the land's side and the community's side.
// Built by build/places.mjs; the rules are in docs/engine/reuse.mjs.
import * as data from "./data.mjs";
import {h, mount, num, pct, lower, isWebUrl} from "./ui.mjs";
import {siteHash} from "./main.mjs";
import {factorBar, STATES} from "./find.mjs";
import {SORTS, choose} from "./place-pick.mjs";

const PAGE = 25;
const TABS = {fit: "Ranked", open: "Needs evidence", none: "Nothing fits", tracked: "Not in the atlas"};
const THEMES = {"data-centers": "Data centers", grid: "Power grid", zoning: "Zoning", housing: "Housing", shipbuilding: "Shipbuilding", "offshore-wind": "Offshore wind", nuclear: "Nuclear",
  coalfield: "Coalfield", manufacturing: "Manufacturing", "solar-storage": "Solar and storage", "port-logistics": "Port and freight", "flood-parks": "Flooding and parks", funding: "Public funding"};
const EFFECT = {bars: "Not allowed now", limits: "Adds a limit", supports: "Supports it", context: "Background"};

export function placeHash(state, v = {}) {
  const q = new URLSearchParams();
  for (const k of ["sort", "kind", "use", "county", "idle", "tab"]) if (v[k] && !(k === "sort" && v[k] === "first") && !(k === "tab" && v[k] === "fit")) q.set(k, v[k]);
  const s = q.toString();
  return `#/place/${encodeURIComponent(state)}${s ? "?" + s : ""}`;
}
const ahead = pl => pl <= 0.01 ? "more than 99%" : `${Math.floor((1 - pl) * 100)}%`;
const ext = (url, text) => isWebUrl(url) ? h("a", {href: url, target: "_blank", rel: "noopener"}, text) : h("span", text);
const share = ([lo, hi]) => lo === hi ? pct(lo) : `${pct(lo)} to ${pct(hi)}`;

function findingRow(f) {
  return h("div", h("b", f.title), h("div.small", f.finding), f.criterion ? h("div.small.muted", f.criterion) : null,
    h("small", [EFFECT[f.effect], f.places.map(p => p.name).join(", ") || "Whole state", f.published && `published ${f.published}`, `checked ${f.verified_at}`].filter(Boolean).join(" · "), " · ", ext(f.source_url, f.publisher)));
}

function row(s, c) {
  const label = u => c.uses[u].label, fi = (s.fi || []).map(id => c.findings[id]);
  const head = h("div", h("h3", s.n), h("p.where", [s.p, s.y && s.y !== s.p ? s.y : null, c.programs[s.g], s.a ? `${num(s.a)} acres` : null].filter(Boolean).join(" · ")));
  const open = h("a", {href: siteHash(s.id, s.s?.u)}, "Open the site page");
  const tags = s.re ? ["research note", ...s.x] : s.x;
  const chips = tags.length ? h(".chips", tags.map(x => h("span.chip", {class: x === "in use" || x === "location approximate" || x === "use controls on record" ? "warn" : null}, x))) : null;
  const known = [s.re ? h("p.small", h("b", `Researched ${s.re[1]}: `), s.re[0]) : null, s.vp ? h("p.small", h("b", "State program. "), s.vp, ".") : null];
  if (s.k === "open") return h(".placerow", head, h("p.view", `Its ${s.q[0]} would decide ${s.q[1].length} ${s.q[1].length === 1 ? "use" : "uses"}: ${s.q[1].map(u => lower(label(u))).slice(0, 4).join(", ")}${s.q[1].length > 4 ? " and others" : ""}.`), known, chips, h("p.small", open));
  if (s.k === "none") return h(".placerow", head, h("p.view", `Ruled out most often because: ${s.no.join("; ")}.`), known, chips, h("p.small", open));
  const about = u => fi.filter(f => f.places.length && f.uses.includes(u) && f.effect !== "context").map(f => h("p.small", h("b", `${EFFECT[f.effect]}: `), f.title, " (", ext(f.source_url, "source"), ")"));
  const same = s.m && s.m.u === s.s.u;
  return h("details.placerow", {"data-id": s.id},
    h("summary", head,
      h("p.view", h("span.tag", "Land"), " ", h("b", label(s.s.u)), ` ahead of ${ahead(s.s.pl)} of the sites that fit it. Rank ${s.s.rk} of ${num(c.fit)} in the state.`),
      s.m ? h("p.view", h("span.tag", "Community"), " ", h("b", label(s.m.u)), s.m.all.length === 1 ? " is the only use that fits." : ` comes first in ${share(s.m.w)} of weightings.`, ` Rank ${s.m.rk} in the state.`)
        : h("p.view", h("span.tag", "Community"), " Every use that fits is barred here now."),
      chips),
    h(".inner",
      known,
      h("p.small", `For the land, the weakest point is ${s.s.wk}.`, s.s.close.length ? ` Close behind: ${s.s.close.map(u => lower(label(u))).join(", ")}.` : ""),
      s.m ? h("div", h("p.small", `What ${lower(label(s.m.u))} would do for the place${same ? ", which is also the land's best use" : ""}`),
        h(".bars", c.factors.map((f, k) => factorBar(f.label, s.m.v[k][0], s.m.v[k][1], s.m.f[k]))),
        s.m.all.length > 1 ? h("p.small", `Next: ${s.m.all.slice(1, 4).map(([u, lo, hi]) => `${lower(label(u))} (${share([lo, hi])})`).join(", ")}.`) : null) : null,
      (s.bar || []).map(([u, id]) => h("p.small", h("b", `${label(u)} is not allowed here now. `), ext(c.findings[id].source_url, "Source"))),
      [...new Set([s.s.u, s.m?.u].filter(Boolean))].flatMap(about),
      h("p.small", open)));
}

// A site a state program or EPA lists today. Nothing is measured there, so it has no best use.
const trackedRow = s => h(".placerow", h("h3", s.n), h("p.where", [s.ad, s.p].filter(Boolean).join(", ")),
  h("p.small", [s.l === "epa" ? "EPA brownfield grant property" : "State voluntary cleanup program", s.st, s.d].filter(Boolean).join(" · "), " · ", ext(s.u, "Source")));

export async function render(root, route, ctx) {
  const m = ctx.manifest, state = route.state, name = STATES[state];
  if (!name || !(m.places || []).includes(state)) {
    mount(root, h("h1", "No page for that state yet"), h("p.lede", (m.places || []).length ? ["Best reuse is worked out for ", m.places.map(p => h("a", {href: placeHash(p)}, STATES[p])), "."] : null), h("a.more", {href: "#/"}, "Back to the list"));
    return;
  }
  mount(root, h("h1", `Best reuse in ${name}`), h(".skel"), h(".skel"), h(".skel"));
  let t;
  try { t = await data.place(state); }
  catch (err) { console.error(err); if (ctx.stale()) return; mount(root, h("h1", "This page did not load"), h("p.lede", "Check the connection and try again."), h("button.more", {type: "button", onclick: () => render(root, route, ctx)}, "Try again")); return; }
  if (ctx.stale()) return;

  const uses = Object.fromEntries(m.uses.map(u => [u.key, u])), programs = Object.fromEntries(m.programs.map(p => [p.key, p.label]));
  const counties = [...new Set(t.sites.map(s => s.y).filter(Boolean))].sort();
  const pick = (v, ok) => ok(v) ? v : null;
  const view = {sort: pick(route.sort, v => Object.hasOwn(SORTS, v || "")) || "first", tab: pick(route.tab, v => Object.hasOwn(TABS, v || "")) || "fit", kind: pick(route.kind, v => t.by_program[v]),
    use: pick(route.use, v => Object.hasOwn(uses, v || "")), county: pick(route.county, v => counties.includes(v)), idle: route.idle ? 1 : null, shown: PAGE};
  const c = {uses, programs, factors: t.factors, findings: Object.fromEntries(t.findings.map(f => [f.id, f])), fit: t.counts.fit};
  const box = h("div");
  const bestList = (title, list) => h("div", h("h3", title), h("ol.bestlist", list.slice(0, 6).map(([u, n]) => h("li", h("button", {type: "button", onclick: () => set({use: u, tab: "fit"})}, uses[u].label), h("span.num", num(n))))),
    list.length > 6 ? h("p.small.muted", `${list.slice(6).map(([u, n]) => `${lower(uses[u].label)} ${num(n)}`).join(", ")}.`) : null);
  const set = patch => { Object.assign(view, {shown: PAGE}, patch); history.replaceState(null, "", placeHash(state, view)); paint(); };
  const select = (label, key, first, options) => h("select", {"aria-label": label, onchange: e => set({[key]: e.target.value || null})},
    first ? h("option", {value: ""}, first) : null, options.map(([value, text]) => h("option", {value, selected: view[key] === value}, text)));

  let tracked = null;
  async function paint() {
    const isTracked = view.tab === "tracked", turn = paint.turn = (paint.turn || 0) + 1;
    if (isTracked && !tracked) {
      try { tracked = (await data.place(`${state}-tracked`)).sites; }
      catch (err) { console.error(err); if (turn === paint.turn) mount(box, h("p.empty", "This list did not load. "), h("button.more", {type: "button", onclick: paint}, "Try again")); return; }
      if (turn !== paint.turn || ctx.stale()) return;
    }
    const rows = isTracked ? tracked.filter(s => !view.town || s.p === view.town) : choose([...t.sites], view);
    const towns = isTracked ? [...new Set(tracked.map(s => s.p).filter(Boolean))].sort() : [];
    mount(box,
      h(".controls",
        h(".tabs.wrap", {role: "tablist"}, Object.entries(TABS).map(([k, text]) => h("button", {type: "button", role: "tab", "aria-selected": String(view.tab === k), onclick: () => set({tab: k})}, text, " ", h("span.num", num(t.counts[k]))))),
        view.tab === "fit" ? select("Order", "sort", null, Object.entries(SORTS).map(([k, [text]]) => [k, text])) : null,
        isTracked ? select("Town", "town", "Every town", towns.map(x => [x, x])) : [
        select("County or city", "county", "Every county and city", counties.map(x => [x, x])),
        select("Site type", "kind", "All site types", m.programs.filter(p => t.by_program[p.key]).map(p => [p.key, `${p.label} (${num(t.by_program[p.key])})`])),
        view.tab === "none" ? null : select("Use", "use", "Any use", m.uses.map(u => [u.key, u.label])),
        select("Current use", "idle", "In use or not", [[1, "Leave out sites EPA reports in use"]])]),
      isTracked ? h("p.note", `${name}'s own cleanup program and EPA's current brownfield list, compared with the atlas on ${t.tracked_checked}. The atlas has no distances or land facts for these sites yet, so none is ranked. Some finished cleanup years ago, and some are in full use.`) : null,
      h("p.small.muted", {role: "status", style: {marginTop: "10px"}}, `${num(rows.length)} ${rows.length === 1 ? "site" : "sites"}`),
      rows.length ? h(".placelist", rows.slice(0, view.shown).map(s => isTracked ? trackedRow(s) : row(s, c))) : h("p.empty", "No site matches these choices."),
      view.shown < rows.length ? h("button.more", {type: "button", onclick: () => { view.shown += PAGE; paint(); }}, `Show ${Math.min(PAGE, rows.length - view.shown)} more`) : null);
  }

  const save = h("button.more.csv", {type: "button", onclick: async e => {
    const b = e.currentTarget;
    try {
      const [{toCsv}, {download}] = await Promise.all([import("./place-csv.mjs"), import("./csv.mjs")]);
      download(`best-reuse-${state}.csv`, toCsv(t, m, id => new URL(siteHash(id), location.href).href));
    } catch (err) { console.error(err); b.textContent = "The file did not download. Try again"; }
  }}, `Download all ${num(t.counts.sites)} as CSV`);
  const themes = [...new Set(t.findings.map(f => f.theme))].sort((a, b) => Object.keys(THEMES).indexOf(a) - Object.keys(THEMES).indexOf(b));

  mount(root,
    h("a.back", {href: "#/"}, "Find sites by use"),
    h("h1", `Best reuse in ${name}`),
    h("p.lede", `All ${num(t.counts.sites)} ${name} sites in the atlas. ${num(t.counts.fit)} can host at least one use on the facts on record, ${num(t.counts.open)} are missing a fact, and nothing fits ${num(t.counts.none)}.`, t.counts.tracked ? ` State and EPA lists hold another ${num(t.counts.tracked)} that the atlas does not have yet.` : null),
    h("details.use", h("summary", "How the best use is chosen"), h("div",
      h("p", h("b", "Land. "), "The fitting use for which the site stands highest among all the sites in the country that fit it."),
      h("p", h("b", "Community. "), `The fitting use that does most for the place, on the five measures below. They have no fixed weights: ${num(m.engine.weightings)} weightings are tried and the use that comes first most often is named.`),
      h("p", h("b", "Order. "), `A site leads when both views rank it high: the weaker of its two ranks counts. The two views may name different uses. A site EPA reports in use goes last. The community rank is how often the site lands in the state's top ${t.topN} on the same five measures.`),
      h("ul.measures", t.factors.map(f => h("li", h("b", f.label), ` ${f.why} Counts for nothing at ${f.zero} and in full at ${f.full}. `, ext(f.source.url, f.source.title), " ", h("span.tag", "atlas threshold")))),
      h("p", "The jobs, revenue and nuisance each use brings are the atlas's own three-step estimates. Cleanup status, Opportunity Zones and energy community credits are shown and never counted. School needs, parks already nearby, local opinion and zoning maps are not on record."),
      h("p.small.muted", `The two views name the same use at ${num(t.counts.agree)} sites.`))),
    h(".bests", bestList("Best for the land", t.site_best), bestList("Best for the community", t.community_best)),
    h("div", save), box,
    h("section", h("h2", `What is shaping siting in ${name}`),
      h("p.small.muted", "News, laws and decisions read for this page. Each quote was matched to its source by code and read again by a second model. They are shown beside a site's result. Only a use that is not allowed now would be taken out."),
      themes.map(k => { const list = t.findings.filter(f => f.theme === k); return h("details.use", h("summary", THEMES[k], h("span.num", num(list.length))), h("div", h(".doclist", list.map(findingRow)))); })));
  paint();

  const verdict = new Uint8Array(m.sites);
  for (const s of t.sites) verdict[s.i] = ({fit: 1, open: 2, none: 3})[s.k] | (s.o && s.o <= t.topN ? 0x80 : 0);
  ctx.map.show({kind: "use", label: `Sites in ${name}`, counts: {fit: t.counts.fit, open: t.counts.open, out: t.counts.none}, state, verdict});
}
