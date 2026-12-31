// #/years: sites with a run of dated pictures from above, the longest records first, states taking turns.
import {json} from "./data.mjs";
import {STATES} from "./find.mjs";
import {siteHash} from "./main.mjs";
import {h, mount, num} from "./ui.mjs";
import {timeline} from "./timeline.mjs";
import {pick, yearsHash} from "./years-pick.mjs";

const PAGE = 18;
const ERAS = [["", "Any year"], ["1945", "Before 1945"], ["1970", "Before 1970"], ["1990", "Before 1990"]];

function select(label, name, options, want) {
  return h("label", label, h("select", {onchange: e => { location.hash = yearsHash({...want, [name]: e.target.value}); }},
    options.map(([v, text]) => h("option", {value: v, selected: (want[name] || "") === v}, text))));
}

export async function render(root, route, ctx) {
  mount(root, h("h1", "Sites through the years"), h(".skel", {style: {height: "280px"}}));
  let file;
  try { file = await json("years.json"); }
  catch (err) { console.error(err); if (ctx.stale()) return; mount(root, h("h1", "The pictures did not load"), h("p.lede", "Check the connection and try again."), h("a.more", {href: "#/"}, "Back to the list")); return; }
  if (ctx.stale()) return;

  const want = {state: route.state, kind: route.kind, era: route.era}, rows = pick(file.sites, want);
  const programs = Object.fromEntries(ctx.manifest.programs.map(p => [p.key, p.label]));
  const here = k => [...new Set(file.sites.map(r => r[k]))].filter(Boolean);
  const grid = h(".tl-grid"), more = h("button.more", {type: "button", onclick: () => add()});
  let shown = 0;
  function add() {
    const next = rows.slice(shown, shown + PAGE);
    grid.append(...next.map(r => h("article.tl-card", timeline(r, file.sources, r.n, {lazy: true}),
      h("h2", h("a", {href: siteHash(r.i)}, r.n)), h("p.small.muted", [r.p, programs[r.g]].filter(Boolean).join(" · ")))));
    shown += next.length;
    more.hidden = shown >= rows.length;
    more.textContent = `Show ${num(Math.min(PAGE, rows.length - shown))} more of ${num(rows.length - shown)}`;
  }
  add();
  mount(root, h("h1", "Sites through the years"),
    h("p.lede", `${num(file.sites.length)} sites with dated pictures from above. State archives go back to the 1930s in some states. Satellite pictures start in 1984 and cover a wider area. Drag a slider or press Play.`),
    h(".tl-filters", select("State", "state", [["", "All states"], ...here("st").sort().map(s => [s, STATES[s] || s])], want),
      select("Kind of site", "kind", [["", "All kinds"], ...here("g").map(g => [g, programs[g] || g])], want),
      select("Oldest picture", "era", ERAS, want)),
    h("p.small.muted", {role: "status"}, `${num(rows.length)} site${rows.length === 1 ? "" : "s"}`),
    rows.length ? grid : h("p.empty", "No site matches. ", h("a", {href: "#/years"}, "Show all")), more);
}
