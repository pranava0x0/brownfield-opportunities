// Finder: pick a use, see how the inventory narrows, read the ranked sites.
import * as data from "./data.mjs";
import {h, mount, clear, icon, num, lower, shareText, ordinal} from "./ui.mjs";
import {findHash, siteHash} from "./main.mjs";
import {SUBSETS, MIN_ACRES} from "../engine/subsets.mjs";

const PAGE = 20;
export const STATES = {AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
  KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi",
  MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia",
  WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico", VI: "U.S. Virgin Islands", GU: "Guam", AS: "American Samoa", MP: "Northern Mariana Islands"};

// ---- ranking in a worker, for a state or a changed weighting ----------------------------
let worker = null, jobs = 0;
const waiting = new Map();
function compute(args) {
  if (!worker) {
    worker = new Worker(new URL("./worker.mjs", import.meta.url), {type: "module"});
    worker.onmessage = e => { const w = waiting.get(e.data.job); waiting.delete(e.data.job); if (w) e.data.error ? w.reject(new Error(e.data.error)) : w.resolve(e.data.result); };
    worker.onerror = e => {                                // drop the broken worker; the next job makes a new one
      worker.terminate(); worker = null;
      for (const w of waiting.values()) w.reject(new Error(e.message || "The ranking could not run"));
      waiting.clear();
    };
  }
  const job = ++jobs;
  return new Promise((resolve, reject) => { waiting.set(job, {resolve, reject}); worker.postMessage({job, ...args}); });
}

// ---- pieces ----------------------------------------------------------------------------------
export const factorBar = (label, lo, hi, text) => h(".bar", meter(lo, hi), h("span", h("span.lab", label), text ? h("span.txt", ` · ${text}`) : null));
export function meter(lo, hi) {
  return h(".meter", {role: "img", "aria-label": hi > lo ? `between ${Math.round(lo * 100)} and ${Math.round(hi * 100)} of 100` : `${Math.round(lo * 100)} of 100`},
    hi > lo ? h("i.maybe", {style: {width: `${hi * 100}%`}}) : null, h("i", {style: {width: `${lo * 100}%`}}));
}

function photo(row, chips) {
  const chip = chips.sites?.[row.id];
  const img = h("img", {alt: "", loading: "lazy", decoding: "async", width: 280, height: 175});
  img.addEventListener("load", () => img.classList.add("ready"));
  img.addEventListener("error", () => img.remove());
  if (chip && !chip.none) img.src = `${data.chipPath(row.id)}.avif`;
  else if (row.c && data.aerialSource(row.st)) img.src = data.aerialUrl({lat: row.c[0], lon: row.c[1], state: row.st, acres: row.a}, {w: 280, h: 175});
  else return null;
  return img;
}

export function siteCard(row, {use, factors, programs, bands, n, chips, open}) {
  const share = open
    ? h("p.share", h("b", `Needs ${row.q}`), row.h[0] > 0 ? h("span.muted", `could reach the top ${n} under up to ${Math.round(row.h[0] * 100)}% of weightings`) : null)
    : h("p.share", h("b", shareText(row.w[0], row.h[0], n)), row.t > 1 ? h("span.muted", `joint ${ordinal(row.r)} of ${num(row.t)}`) : null);
  return h("a.cardrow", {href: siteHash(row.id, use), "data-i": row.i},
    h(".shot", photo(row, chips), open ? null : h("span.rank", row.t > 1 ? `=${row.r}` : row.r)),
    h("div",
      h("h3", row.n),
      h("p.where", [row.p, programs[row.g]].filter(Boolean).join(" · ")),
      share,
      h(".bars", factors.map((f, k) => factorBar(f.label, row.f[k][0], row.f[k][1], row.f[k][2]))),
      (row.b > 0 || row.x.length) ? h(".chips",
        row.b > 0 ? h("span.chip", {class: row.b >= 4 ? "ready" : null}, bands[row.b]) : null,
        row.x.map(x => h("span.chip", {class: x === "in use" || x === "location approximate" ? "warn" : null}, x))) : null));
}

function funnel(r, useMeta, scope) {
  const total = r.funnel[0].left;
  const w = v => total ? `${Math.max(0.5, v / total * 100)}%` : "0%";
  const steps = [h(".step", {style: {"--w": "100%"}}, h("span.what", scope || r.funnel[0].label), h("span.left.num", num(total)))];
  r.funnel.slice(1).forEach((g, k) => {
    const parts = [g.failed ? `${num(g.failed)} ruled out` : null, g.unknown ? `${num(g.unknown)} not on record` : null].filter(Boolean).join(" · ");
    const meta = useMeta.gates[k];
    steps.push(h(".step", {style: {"--w": w(g.left)}},
      h("span.what", g.label, meta?.kind === "ours" ? " " : null, meta?.kind === "ours" ? h("span.tag", {title: "See Method for the source and how the atlas applies it."}, "atlas threshold") : null, parts ? h("small", parts) : null),
      h("span.left.num", num(g.left))));
  });
  steps.push(h(".step.final", {style: {"--w": w(r.counts.fit)}}, h("span.what", h("b", "Meets every screening requirement")), h("span.left.num", h("b", num(r.counts.fit)))));
  return h(".funnel", {role: "list", "aria-label": "How the inventory narrows"}, steps);
}

const gw = mw => mw >= 10000 ? num(mw / 1000) : (mw / 1000).toFixed(1);

// ---- the view ----------------------------------------------------------------------------------
export async function render(root, route, ctx) {
  const m = ctx.manifest;
  const use = m.uses.find(u => u.key === route.use);
  const group = m.groups.find(g => g.key === use.group);
  const programs = Object.fromEntries(m.programs.map(p => [p.key, p.label]));
  const view = {only: route.only, acres: route.acres, kind: Object.hasOwn(programs, route.kind || "") ? route.kind : null, state: route.state && Object.hasOwn(STATES, route.state) ? route.state : null, first: use.factors.some(f => f.id === route.first) ? route.first : null, tab: route.tab, shown: PAGE};
  const results = h("div", {"aria-live": "polite"});

  const groupBtn = g => h("button", {type: "button", "aria-pressed": String(g.key === use.group), onclick: () => {
    const firstUse = m.uses.find(u => u.group === g.key);
    location.hash = findHash({use: firstUse.key});
  }}, g.label);
  const useBtn = u => h("button", {type: "button", "aria-pressed": String(u.key === use.key), onclick: () => { location.hash = findHash({use: u.key}); }},
    h("span", u.label), h("span.count.num", `${num(u.counts.fit)} fit${u.mw ? ` · about ${gw(u.mw)} GW` : ""}`));

  mount(root,
    h("h1", "What could this land become?"),
    h("p.lede", `${num(m.sites)} cleanup sites, closed plants and retiring coal plants in the United States, checked against what ${m.uses.length} kinds of project need.`),
    (m.places || []).map(st => h("p.small.topiclink", h("a", {href: `#/place/${st}`}, `Best reuse for every ${STATES[st]} site`))),
    h(".groups", {role: "group", "aria-label": "Kind of project"}, m.groups.map(groupBtn)),
    h(".uses", {role: "group", "aria-label": "Project"}, m.uses.filter(u => u.group === use.group).map(useBtn)),
    [group.topic && [group.key, group.topic], ...(m.pages || []).filter(p => p.groups.includes(group.key)).map(p => [p.key, p.link])].filter(Boolean)
      .map(([key, text]) => h("p.small.topiclink", h("a", {href: `#/topic/${key}`}, text))),
    h(".usehead", h("h2", use.label), h("p", use.blurb),
      h("p.small", h("a", {href: `#/compare/${encodeURIComponent(use.key)}`}, "Compare national top four"))),
    results);

  const paint = async () => {
    const turn = paint.turn = (paint.turn || 0) + 1;
    const narrowed = view.state || view.only || view.acres || view.kind, custom = narrowed || view.first;
    const ask = {use: use.key, state: view.state, first: view.first, only: view.only, acres: view.acres, kind: view.kind};
    if (custom) mount(results, h(".skel"), h("p.small.muted", {style: {marginTop: "10px"}}, "Ranking in your browser")); else if (!results.firstChild) mount(results, h(".skel"), h(".skel"));
    let r, chips, names = null;
    try {
      [r, chips] = await Promise.all([custom ? compute(ask) : data.rank(use.key), data.imagery()]);
      if (custom) names = await data.index();
    } catch (err) {
      console.error(err);
      if (turn === paint.turn) mount(results, h("p.empty", "The ranking did not load. "), h("button.more", {type: "button", onclick: paint}, "Try again"));
      return;
    }
    if (turn !== paint.turn || ctx.stale()) return;
    const n = custom ? r.n : r.mainN, mi = custom ? 0 : r.topN.indexOf(r.mainN);
    const norm = (row, open) => custom
      ? {...row, id: names.id[row.i], n: names.n[row.i], p: [names.c[row.i], row.st].filter(Boolean).join(", ")}
      : {...row, st: row.p.split(", ").pop(), h: [row.h[mi]], w: open ? null : [row.w[mi]]};
    const fit = r.fit.map(x => norm(x, false)), open = r.open.map(x => norm(x, true));
    const rows = view.tab === "open" ? open : fit;
    const total = view.tab === "open" ? r.counts.open : r.counts.fit;
    const national = custom ? null : r;
    const {by_state: byState, by_program: byProgram} = national || await data.rank(use.key);
    if (turn !== paint.turn || ctx.stale()) return;
    const setView = patch => { Object.assign(view, patch, patch.shown ? {} : {shown: PAGE}); history.replaceState(null, "", findHash({use: use.key, ...view})); paint(); };

    const stateSel = h("select", {"aria-label": "State", onchange: e => setView({state: e.target.value || null})},
      h("option", {value: ""}, "All states"),
      // The chosen state stays in the list when it has no sites, so the control shows what the page shows.
      [...new Set([...Object.keys(byState), ...(view.state ? [view.state] : [])])]
        .filter(s => STATES[s] && (s === view.state || (byState[s]?.[0] || 0) + (byState[s]?.[1] || 0) > 0)).sort((a, b) => STATES[a].localeCompare(STATES[b]))
        .map(s => h("option", {value: s, selected: s === view.state}, `${STATES[s]} (${num(byState[s]?.[0] || 0)})`)));
    const firstSel = use.factors.length > 1 ? h("select", {"aria-label": "Which factor counts most", onchange: e => setView({first: e.target.value || null})},
      h("option", {value: ""}, "No factor favored"),
      use.factors.map(f => h("option", {value: f.id, selected: f.id === view.first}, `${f.label} counts most`))) : null;
    const readySel = h("select", {"aria-label": "Which sites", onchange: e => setView({only: e.target.value || null})},
      h("option", {value: ""}, "All sites"),
      Object.entries(SUBSETS).map(([key, s]) => h("option", {value: key, selected: view.only === key}, s.label)));
    const acresSel = h("select", {"aria-label": "Smallest size", onchange: e => setView({acres: Number(e.target.value) || null})},
      h("option", {value: ""}, "Any size"),
      MIN_ACRES.map(a => h("option", {value: a, selected: a === view.acres}, `${num(a)} acres or more`)));
    const kinds = m.programs.filter(p => byProgram[p.key] && byProgram[p.key][0] + byProgram[p.key][1] > 0);
    const kindSel = kinds.length > 1 || view.kind ? h("select", {"aria-label": "Site type", onchange: e => setView({kind: e.target.value || null})},
      h("option", {value: ""}, "All site types"),
      m.programs.filter(p => kinds.includes(p) || p.key === view.kind).map(p => h("option", {value: p.key, selected: p.key === view.kind}, `${p.label} (${num(byProgram[p.key]?.[0] || 0)})`))) : null;
    const isOpen = view.tab === "open";
    const save = total ? h("button.more.csv", {type: "button", onclick: async e => {
      const b = e.currentTarget, text = b.textContent;
      b.disabled = true; b.textContent = "Preparing the file";
      try {
        const [all, idx, csv] = await Promise.all([compute({...ask, rows: 1e9}), data.index(), import("./csv.mjs")]);
        const list = (isOpen ? all.open : all.fit).map(x => ({...x, id: idx.id[x.i], n: idx.n[x.i], town: idx.c[x.i]}));
        csv.download(["brownfields", use.key, isOpen ? "needs-evidence" : "ranked", view.state, view.kind, view.acres && `${view.acres}-acres`, view.only].filter(Boolean).join("-") + ".csv",
          csv.toCsv(list, {use, topN: all.n, programs, bands: m.bands, open: isOpen, siteUrl: id => new URL(siteHash(id, use.key), location.href).href}));
        b.textContent = text;
      } catch (err) { console.error(err); b.textContent = "The file did not download. Try again"; }
      b.disabled = false;
    }}, `Download all ${num(total)} as CSV`) : null;
    const tab = (key, label, count) => h("button", {type: "button", role: "tab", "aria-selected": String(view.tab === key), onclick: () => setView({tab: key})}, label, " ", h("span.num", num(count)));

    const cardCtx = {use: use.key, factors: use.factors, programs, bands: m.bands, n, chips, open: view.tab === "open"};
    const list = h(".cards", rows.slice(0, view.shown).map(row => siteCard(row, cardCtx)));
    const more = view.shown < rows.length
      ? h("button.more", {type: "button", onclick: () => { view.shown += PAGE; paint(); }}, `Show ${Math.min(PAGE, rows.length - view.shown)} more`)
      : rows.length < total ? h("p.small.muted", {style: {marginTop: "14px"}}, `Showing the first ${num(rows.length)} of ${num(total)}. Pick a state, or download the whole list.`) : null;
    const where = view.state ? ` in ${STATES[view.state]}` : "";
    const type = view.kind ? programs[view.kind] : null;
    const scope = [view.only ? SUBSETS[view.only].scope : narrowed ? "Sites" : null, type ? `listed as ${lower(type)}` : null,
      view.acres ? `of ${num(view.acres)} acres or more` : null, view.state ? `in ${STATES[view.state]}` : null].filter(Boolean).join(" ") || null;
    const emptyText = view.tab === "open"
      ? `No site${where} is waiting on required evidence.`
      : `No site${where} meets every screening requirement for this use${r.counts.open ? `. ${num(r.counts.open)} need more evidence.` : "."}`;

    mount(results,
      funnel(r, use, scope),
      h("p.split",
        h("span", h("i.key.fit"), `${num(r.counts.fit)} fit`),
        h("span", h("i.key.open"), `${num(r.counts.open)} need evidence`),
        h("span", h("i.key.out"), `${num(r.counts.out)} ruled out`)),
      h(".controls",
        h(".tabs", {role: "tablist"}, tab("fit", "Ranked", r.counts.fit), tab("open", "Needs evidence", r.counts.open)),
        stateSel, kindSel, acresSel, readySel, firstSel),
      view.acres ? h("p.small.muted", {style: {marginTop: "10px"}}, "Sites with no usable acreage on record are left out.") : null,
      view.tab === "fit" && rows.length ? h("p.note",
        `Each site is ranked under ${num(m.engine.weightings)} different weightings of the ${use.factors.length === 1 ? "factor" : `${use.factors.length} factors`} below. The percentage is how often it lands in the top ${n}${narrowed ? ` of the ${num(r.counts.fit)} shown` : ""}. `,
        h("a", {href: "#/method"}, "How this works")) : null,
      save ? h("div", save) : null,
      rows.length ? list : h("p.empty", emptyText),
      more,
      use.unassessed.length ? h("p.small.muted", {style: {marginTop: "22px"}}, `Not checked for this use: ${use.unassessed.map(lower).join("; ").replace(/\.;/g, ";")}`) : null);

    list.addEventListener("pointerover", e => { const a = e.target.closest("a.cardrow"); if (a) ctx.map.hover?.(Number(a.dataset.i)); });
    ctx.map.show({kind: "use", use: use.key, label: use.label, counts: r.counts, state: view.state, verdict: custom ? r.verdict : null, gates: use.gates.map(g => g.fail)});
  };
  await paint();
}
