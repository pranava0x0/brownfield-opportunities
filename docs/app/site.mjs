// One site: the aerial, where cleanup stands, what could be built here and why,
// then every fact with its source.
import * as data from "./data.mjs";
import {h, mount, icon, num, shareText, ordinal, lower, isWebUrl} from "./ui.mjs";
import {findHash, siteHash} from "./main.mjs";
import {factorBar, STATES} from "./find.mjs";
import {locator} from "./usmap.mjs";
import {timeline, describe, SETS} from "./timeline.mjs";
import {usesForSite} from "../engine/engine.mjs";
import {activeUses} from "../engine/uses.mjs";
import {FACT_GROUPS, MONEY} from "../engine/facts.mjs";

const TODAY = new Date().toISOString().slice(0, 10);
const year = d => (d || "").slice(0, 4);
const src = s => !s || !s.url ? null : !isWebUrl(s.url) ? h("span.small.muted", ` Source: ${s.title}`)
  : h("a.src", {href: s.url, target: "_blank", rel: "noopener", title: `Source: ${s.title}`, "aria-label": `Source: ${s.title}`}, icon("link", 13));
const ext = (url, text) => isWebUrl(url) ? h("a", {href: url, target: "_blank", rel: "noopener"}, text) : h("span", text);
const VERDICT = {fit: ["check", "fit", "Fits"], open: ["question", "open", "Needs evidence"], out: ["x", "out", "Ruled out"]};
const mark = v => h("span.v", {class: VERDICT[v][1], title: VERDICT[v][2]}, icon(VERDICT[v][0], 14));

const WIDER = 4;
const across = metres => { const mi = metres / 1609.34; return `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi across`; };
/** The pictures a site page can show, closest first: {key, button, caption, src}. One marked `over` has the
 * same frame as the close photograph and is laid over it under a slider. A site with a run of aerials sets its
 * oldest one against the close photograph. */
export function frames(s, chip, sources = {}) {
  const place = {lat: s.lat, lon: s.lon, state: s.state, acres: s.land ?? s.acres}, from = data.aerialSource(s.state), out = [];
  const stored = chip && !chip.none, metres = stored ? chip.m : data.frameMetres(place.acres);
  const live = {naip: "USDA aerial, most recent", usgs: "USGS imagery, date varies"}[from];
  if (stored) {
    const file = data.chipPath(s.id);
    const old = s.years?.near?.[0] || s.older;
    if (old && String(old.y) !== year(chip.d)) out.push({key: "early", over: true, button: "Compare", caption: [describe(old, sources[old.s], metres), sources[old.s]?.credit].filter(Boolean).join(", "), src: old.f});
    else if (chip.d0 && year(chip.d0) !== year(chip.d)) out.push({key: "early", over: true, button: year(chip.d0), caption: `USDA aerial, ${year(chip.d0)}, ${across(metres)}`, src: `${file}.0.avif`});
    out.push({key: "close", button: out.length ? year(chip.d) : "Close", caption: `USDA aerial, ${year(chip.d)}, ${across(metres)}`, src: `${file}.avif`});
  } else if (from) out.push({key: "close", button: "Close", caption: `${live}, ${across(metres)}`, src: data.aerialUrl(place)});
  if (from) out.push({key: "ground", over: true, button: "Ground", caption: "bare ground without trees or buildings (USGS)", src: data.reliefUrl(place, metres)});
  if (from) out.push({key: "wide", button: "Wide", caption: `${live}, ${across(metres * WIDER)}`, src: data.aerialUrl(place, {wider: WIDER, metres})});
  return out;
}
/** One picture at a time: {fig, show, buttons}. The caller places the buttons. */
function hero(s, chip, all) {
  const fig = h("figure.hero"), cap = h("figcaption");
  if (!all.length) { fig.classList.add("empty"); fig.append(h("p.nophoto", "No public aerial survey covers this location.")); return {fig, buttons: []}; }
  const img = h("img.base", {alt: `Aerial photograph of ${s.name}`, width: 560, height: 350, decoding: "async"});
  const none = h("p.nophoto", {hidden: true}, "This picture could not be loaded.");
  const close = all.find(f => f.key === "close");
  const top = h("img.over", {alt: "", hidden: true, width: 560, height: 350, decoding: "async"});
  const wipe = h("input.wipe", {type: "range", min: 0, max: 100, value: 50, hidden: true, oninput: () => setWipe()});
  const setWipe = () => fig.style.setProperty("--wipe", `${wipe.value}%`);
  const buttons = all.map(f => h("button", {type: "button", "data-frame": f.key, onclick: () => show(f)}, f.button));
  const show = f => {
    none.hidden = true; img.hidden = false;
    const under = f.over ? close : f;
    if (img.getAttribute("src") !== under.src) img.src = under.src;
    top.hidden = wipe.hidden = !f.over;
    if (f.over) {
      if (top.getAttribute("src") !== f.src) top.removeAttribute("src");      // or the last picture stays under this caption until the new one loads
      top.src = f.src; top.dataset.kind = f.key; top.alt = `${f.caption}, at ${s.name}`;
      wipe.value = 50; setWipe();
      wipe.setAttribute("aria-label", `Slide between ${f.caption} and ${close.caption}`);
    }
    cap.textContent = f.over ? `Left: ${f.caption}. Right: ${close.key === "close" && year(chip?.d) ? year(chip.d) : "photograph"}` : f.caption;
    buttons.forEach((b, k) => b.setAttribute("aria-pressed", String(all[k] === f)));
  };
  img.addEventListener("error", () => { img.hidden = true; none.hidden = false; });
  top.addEventListener("error", () => { if (top.hidden) return; top.hidden = wipe.hidden = true; cap.textContent = "This picture could not be loaded. The photograph is below."; });
  fig.append(img, none, top, wipe, cap);
  return {fig, show: key => show(all.find(f => f.key === key)), buttons};
}

const choices = (cls, buttons) => h(cls, {role: "group", "aria-label": "Choose a photograph"}, buttons);
/** The pictures at the top of a site page. A site with dated runs opens on its newest picture with the years
 * under it, and its other views are tabs beside them. */
function pictures(s, chip, sources) {
  const all = frames(s, chip, sources), still = hero(s, chip, all);
  if (!s.years) {
    if (all.length) { still.show("close"); still.fig.append(choices(".years", still.buttons)); }
    return still.fig;
  }
  const runs = SETS.filter(([key]) => s.years[key]).map(([key, label, size]) => ({key, label, size}));
  const views = [...runs, ...all.filter(f => f.key !== "close" || !s.years.near).map(f => ({key: f.key, label: f.button}))];
  const made = {}, stage = h(".stage");
  const open = v => {
    if (v.size) made[v.key] ||= timeline({[v.key]: s.years[v.key], [v.size]: s.years[v.size]}, sources, s.name, {newest: true});
    else still.show(v.key);
    stage.replaceChildren(made[v.key] || still.fig);
    tabs.forEach((b, k) => b.setAttribute("aria-pressed", String(views[k] === v)));
  };
  const tabs = views.map(v => h("button", {type: "button", "data-frame": v.key, onclick: () => open(v)}, v.label));
  open(views.find(v => v.key === "near" || v.key === "close") || views[0]);
  return h(".pictures", choices(".tabs", tabs), stage);
}

function flags(s) {
  return [
    s.in_reuse && ["In use today", "EPA reports the site is already in reuse. A new project would share or replace what is there."],
    s.fed && ["Federal facility", "Owned or run by a federal agency. Reuse goes through that agency."],
    s.program === "fuds" && ["Former military land", "The Army Corps lists it for possible munitions or other military hazards. Check the Corps project record before any ground work."],
    s.landfill && ["Landfill", "A cap limits foundations and digging. Solar and storage on ballasted mounts are the usual reuse."],
    s.mine_land && ["Mining or mineral processing site", "On EPA's abandoned mine lands list, which includes smelters and mills."],
    s.tribal && ["Tribal land or statistical area", "Consultation with the tribe applies."],
    s.protected === true && ["Conservation land", s.protected_name || null],
    s.approx && ["Location approximate", "Distances on this page are measured from a point that may be off by a mile or more."],
    s.acres_homes && ["Recorded boundary is a neighborhood", `The agency's boundary covers ${num(s.acres_doubt)} acres and takes in about ${num(s.acres_homes)} homes. It marks where contamination was found, so its area is not used as a property size.`],
    s.acres_doubt && !s.acres_homes && ["Recorded size is not used", `EPA's record gives ${num(s.acres_doubt)} acres. Grantees type these figures in and some are wrong by a factor of thousands, so a brownfield over one square mile counts only when a county parcel agrees.`],
    s.acres_flag && ["Recorded boundary is not a parcel", `The source boundary covers ${s.acres_reported ? num(s.acres_reported) + " acres" : "a wide area"}, such as a river or a county, so it is not used as the site's area.`],
  ].filter(Boolean);
}

function useRow(e, meta, s, route, n) {
  const st = e.standing;
  let why, stand = null;
  if (e.verdict === "fit") {
    why = e.weakest ? `Weakest point: ${lower(e.weakest.label)}${e.weakest.limiting?.text ? ` (${e.weakest.limiting.text})` : ""}` : "";
    stand = st ? h("span.stand", h("b", `${st[1] > 1 ? "Joint " : ""}${ordinal(st[0])} of ${num(meta.counts.fit)}`), st[3] > 0 ? [h("br"), shareText(st[2], st[3], n)] : null) : null;
  } else if (e.verdict === "open") {
    why = `Needs ${e.gates.filter(g => g.status === "unknown").map(g => g.missing).join(" and ")}`;
    stand = st && st[3] > 0 ? h("span.stand", `could rank in the top ${n}`) : null;
  } else why = e.gates.filter(g => g.status === "fail").map(g => g.fail).join("; ").replace(/^./, c => c.toUpperCase());
  const gates = h("ul.gates", e.gates.map((g, k) => h("li",
    h("span.v", {class: g.status === "pass" ? "fit" : g.status === "fail" ? "out" : "open"}, icon(g.status === "pass" ? "check" : g.status === "fail" ? "x" : "question", 13)),
    h("span", g.label, " ", h("span.t", g.text || (g.status === "unknown" ? "not on record" : "")), src(meta.gates[k]?.source)))));
  const bars = e.verdict === "out" ? null : h(".bars", e.factors.map(f => factorBar(f.label, f.lo, f.hi,
    f.parts.map(p => `${f.parts.length > 1 ? lower(p.label) + " " : ""}${p.text || "not on record"}`).join("; "))));
  return h("details", {open: route.use === e.use},
    h("summary", mark(e.verdict), h("span", h("b", e.label), h("br"), h("span.why", why)), stand),
    h(".inner", gates, bars,
      h("a.small", {href: findHash({use: e.use, state: s.state})}, `Compare with other ${STATES[s.state] || ""} sites for this use`)));
}

const RECORD_KIND = {tax_delinquency: "Tax delinquency", code_enforcement: "Code enforcement", brownfield_grant: "Brownfield grant", redevelopment_plan: "Redevelopment plan",
  development_project: "Project", community_benefit: "Community benefit", other: "Record"};
const kindText = k => RECORD_KIND[k] || String(k || "record").replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
function localRecords(s) {
  const facts = [...(s.records?.facts || []), ...(s.news?.facts || [])].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  if (!facts.length) return null;
  const at = [s.records?.at, s.news?.at].filter(Boolean).sort().pop();
  return h("section", h("h2", "County, city and state records"),
    h(".doclist", facts.map(f => h("div", f.summary, h("small", [kindText(f.kind), f.date, f.authority].filter(Boolean).join(" · "), " · ", ext(f.source_url, "Source"))))),
    at ? h("p.small.muted", `Researched ${at}. A record that is missing here was not found on the open web, and it may still exist at the county.`) : null);
}

const near = s => (s.near || []).map(([id, name, d]) => h("a", {href: siteHash(id)},
  h("span", name), h("span.num", d < 0.1 ? "next door" : `${d.toFixed(1)} mi`)));

export async function render(root, route, ctx) {
  const m = ctx.manifest;
  mount(root, h(".skel", {style: {height: "30px", width: "60%", marginTop: 0}}), h(".skel", {style: {height: "280px"}}), h(".skel"));
  let s, chips;
  try { [s, chips] = await Promise.all([data.detail(route.id), data.imagery()]); }
  catch (err) { console.error(err); if (ctx.stale()) return; mount(root, h("h1", "This site did not load"), h("p.lede", "Check the connection and try again."), h("a.more", {href: "#/"}, "Back to the list")); return; }
  if (ctx.stale()) return;
  if (!s) { mount(root, h("h1", "No site with that id"), h("p.lede", `Nothing in the atlas is filed under “${route.id}”. Search by name or town above.`), h("a.more", {href: "#/"}, "Back to the list")); return; }

  const program = m.programs.find(p => p.key === s.program);
  const has = name => (m.coverage[name] || 0) > 0 || m.geo.columns.some(c => c.name === name);
  const uses = activeUses(has);
  const all = usesForSite(s, uses, s.st || {});
  // Fits lead with the use you came from, then by how strong the site's standing is for each use.
  const share = e => e.standing ? e.standing[2] : 0;
  const place = e => e.standing && e.standing[0] ? e.standing[0] / Math.max(1, metaCount[e.use]) : 1;
  const metaCount = Object.fromEntries(m.uses.map(u => [u.key, u.counts.fit]));
  const tier = e => e.verdict === "fit" ? 0 : e.verdict === "open" ? 1 : 2;
  all.sort((a, b) => tier(a) - tier(b) || (b.use === route.use) - (a.use === route.use) || share(b) - share(a) || place(a) - place(b));
  const metaOf = Object.fromEntries(m.uses.map(u => [u.key, u]));
  const n = m.engine.main_n;
  const by = v => all.filter(e => e.verdict === v);
  const fit = by("fit"), open = by("open"), out = by("out");
  const backUse = route.use && Object.hasOwn(metaOf, route.use) ? route.use : null;
  const row = e => useRow(e, metaOf[e.use], s, route, n);
  const fl = flags(s);
  const money = MONEY.filter(r => r.test(s) && (!r.until || r.until >= TODAY));

  const factSections = FACT_GROUPS.map(g => {
    const rows = g.rows.map(r => { const v = r.value(s); return v == null ? null : [r, v]; }).filter(Boolean);
    return rows.length ? h("section", h("h2", g.label), h("dl.facts", rows.map(([r, v]) => [h("dt", r.label), h("dd", v, src(typeof r.source === "function" ? r.source(s) : r.source))]))) : null;
  });

  const e = s.echo, rs = s.research;
  const records = [
    s.url ? h("div", ext(s.url, `${program?.agency || "Agency"} page for this site`)) : null,
    ...(s.docs || []).slice(0, 8).map(d => h("div", ext(d.u, d.t), h("small", [d.d, d.p ? `${d.p} pages` : null].filter(Boolean).join(" · ")))),
    e ? h("div", ext(e.dfr_url, "EPA enforcement and compliance record"), h("small",
      [e.current_compliance, e.inspections_5yr != null ? `${e.inspections_5yr} inspections in five years` : null,
        e.formal_actions_5yr ? `${e.formal_actions_5yr} formal actions` : null, e.penalties_5yr_usd ? `$${num(e.penalties_5yr_usd)} in penalties` : null].filter(Boolean).join(" · "))) : null,
  ].filter(Boolean);

  const spot = h("span.locator");                         // holds the place until the outline arrives

  mount(root,
    h("a.back", {href: backUse ? findHash({use: backUse}) : "#/"}, icon("back"), backUse ? metaOf[backUse].label : "All sites"),
    h("header.sitetop", h("div", h("h1", s.name),
    h("p.where", [[s.city, s.county && s.county !== s.city ? `${s.county} County` : null, STATES[s.state] || s.state].filter(Boolean).join(", "), program?.label].filter(Boolean).join(" · "))), spot),
    pictures(s, chips.sites?.[s.id], m.photo_sources || {}),
    h(".status",
      // Band 0 is "not reported"; where the record still says something, that leads.
      s.band === 0 && s.band_label ? h("div", h("strong", s.band_label))
        : h("div", h("strong", m.bands[s.band]), s.band_label && s.band_label !== m.bands[s.band] ? h("span.muted", ` · ${s.band_label}`) : null),
      s.control_types ? h("div.small", `Use controls on record: ${[].concat(s.control_types).join(", ").toLowerCase()}`) : null,
      s.sf_engineering_controls === "Y" ? h("div.small", "EPA reports engineering controls.") : null,
      s.cleanup_complete_date ? h("div.small", `EPA ACRES cleanup completion date: ${s.cleanup_complete_date}`) : null,
      s.acres_grant_status ? h("div.small", `EPA ACRES cooperative agreement status: ${s.acres_grant_status}`) : null,
      fl.map(([label, note]) => h("div.small", h("b", label), note ? `. ${note}` : null))),

    h("section", h("h2", "What could go here"),
      h("p.small.muted", `${fit.length} of ${all.length} uses pass the screen${open.length ? `, and ${open.length} need more evidence` : ""}.`),
      fit.length || open.length ? h(".fits", fit.map(row), open.map(row)) : h("p.empty", "No use fits on the facts on record. The reasons are below."),
      out.length ? h("details.ruled", h("summary", `${out.length} uses ruled out, and why`), h(".fits", out.map(row))) : null),

    money.length ? h("section", h("h2", "Incentives tied to this location"),
      h("dl.facts", money.map(r => [h("dt", r.label(s)), h("dd", r.note, src(r.source))])),
      h("p.small.muted", "Location is only one test. Each program has its own rules on who can claim it and for what.")) : null,

    (s.notes || []).length ? h("section", h("h2", "What is known about this site"),
      h(".notes", s.notes.map(n => h("div", h("h3", n.label), h("p", n.text, n.url ? [" ", ext(n.url, "Source")] : null))))) : null,

    factSections,

    rs ? h("section", h("h2", "Recent findings"),
      h("p", rs.summary),
      (rs.items || []).length ? h(".doclist", rs.items.slice(0, 6).map(it => h("div", it.url ? ext(it.url, it.title || it.headline || it.kind) : (it.title || it.kind), h("small", [it.date, it.kind, it.publisher].filter(Boolean).join(" · "))))) : null,
      h("p.small.muted", `Researched ${rs.researched_at}. `, (rs.summary_sources || []).slice(0, 3).map((x, k) => [k ? ", " : "Sources: ", ext(x.url, x.publisher || x.title)]))) : null,

    localRecords(s),

    records.length ? h("section", h("h2", "Records"), h(".doclist", records)) : null,

    h("section", h("h2", "Before you rely on this"),
      h("p.small", "This is a first screen from public records. It does not show who is liable for contamination, what a buyer would owe, or whether the land is for sale. A buyer keeps federal liability protection only by completing an all appropriate inquiries assessment before taking title. ",
        ext("https://www.epa.gov/brownfields/brownfields-all-appropriate-inquiries", "EPA on all appropriate inquiries"))),

    h("section", h("h2", "Nearby sites"), h(".near", near(s).length ? near(s) : h("p.small.muted", "No other site within 30 miles."))));

  // The state map comes after the page, which reads whole without it.
  locator(STATES[s.state], s.lon, s.lat).then(map => { if (!ctx.stale()) map ? spot.replaceWith(map) : spot.remove(); }, err => { console.error(err); spot.remove(); });
  ctx.map.show({kind: "site", id: s.id, lat: s.lat, lon: s.lon, acres: s.land ?? s.acres, state: s.state, program: s.program, use: backUse});
}
