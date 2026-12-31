// The outcome audit: today's screens beside the solar and battery plants that opened since 2022.
import {json} from "./data.mjs";
import {findHash, siteHash} from "./main.mjs";
import {h, isWebUrl, mount, num} from "./ui.mjs";

const NAME = {fit: "Fits", open: "Needs evidence", out: "Ruled out"};
const share = v => `${(v * 100).toFixed(2)}%`;
const month = m => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-US", {year: "numeric", month: "long", timeZone: "UTC"});
const miles = mi => `${mi} mile${mi === 1 ? "" : "s"}`;

function chart(audit, k) {
  const rate = g => g.sites ? g.near[k] / g.sites : 0, top = Math.max(...audit.groups.map(rate)) || 1;
  return h("table.audit-chart", h("caption", `Share of sites with a new plant within ${miles(audit.miles[k])}`),
    h("thead", h("tr", h("th", "Today's screen"), h("th", "Share"), h("th.num", "Sites near one"), h("th.num", "Different plants"))),
    h("tbody", audit.groups.map(g => h("tr", h("th", {scope: "row"}, NAME[g.verdict]),
      h("td", g.sites ? [h("span.audit-track", {"aria-hidden": "true"}, h("span.audit-range", {class: g.verdict, style: {width: `${rate(g) / top * 100}%`}})),
        h("span.num", share(rate(g)))] : "No sites"),
      h("td.num", `${num(g.near[k])} of `, h("b", num(g.sites))), h("td.num", num(g.plants[k]))))));
}

const SHOWN = 12;
function rows(audit, verdict) {
  const all = audit.rows.filter(r => r.v === verdict);
  if (!all.length) return null;
  const draw = r => h("tr", h("td", h("a", {href: siteHash(r.id, audit.use)}, r.n), h("small", r.st)),
    h("td", r.p, h("small", `${r.mw} MW, ${r.y}`)), h("td.num", `${r.mi} mi`), h("td", (r.x || r.q || []).join("; ") || "Passes every requirement"));
  const body = h("tbody", all.slice(0, SHOWN).map(draw));
  const more = all.length > SHOWN ? h("button.more", {type: "button", onclick: () => { all.slice(SHOWN).forEach(r => body.append(draw(r))); more.remove(); }}, `Show all ${num(all.length)}`) : null;
  return h("details", {open: verdict !== "out"}, h("summary", `${NAME[verdict]}: ${num(all.length)} site${all.length === 1 ? "" : "s"}`),
    h(".tablewrap", h("table", h("thead", h("tr", h("th", "Site"), h("th", "New plant"), h("th.num", "Distance"), h("th", verdict === "open" ? "Missing" : verdict === "out" ? "Ruled out for" : "Screen"))), body)), more);
}

function section(audit, d) {
  const box = h("div"), start = d.miles.indexOf(d.list_mi), full = {...audit, miles: d.miles};
  const buttons = d.miles.map((mi, k) => h("button", {type: "button", onclick: () => draw(k)}, `${mi} mi`));
  const draw = k => { mount(box, chart(full, k)); buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === k))); };
  draw(start);
  return h("section", {id: audit.use}, h("h2", audit.label),
    h("p", `${num(audit.plant_count)} ${audit.plants} entered service. `, h("a", {href: findHash({use: audit.use})}, "See the current screen")),
    h(".audit-miles", {role: "group", "aria-label": `Distance for ${audit.label}`}, buttons), box,
    audit.rules.length ? [h("h3", `Rules that excluded a site within ${miles(d.list_mi)} of a new plant`),
      h("table", h("thead", h("tr", h("th", "Requirement"), h("th.num", "Sites excluded"), h("th.num", "By this rule alone"))),
        h("tbody", audit.rules.map(r => h("tr", h("td", r.label), h("td.num", num(r.failed)), h("td.num", num(r.alone))))))] : null,
    h("h3", `Sites within ${miles(d.list_mi)}`), ["fit", "open", "out"].map(v => rows(audit, v)));
}

export async function render(root, route, ctx) {
  const title = () => h("h1", "Where new solar and batteries went");
  mount(root, title(), h("p", {role: "status"}, "Loading the audit…"));
  let d, frozen = null;
  try {
    d = await json("audit.json");
  } catch (error) {
    if (ctx.stale()) return;
    console.error(error);
    mount(root, title(), h("p.lede", "The audit could not load."), h("button.more", {type: "button", onclick: () => render(root, route, ctx)}, "Try again"));
    return;
  }
  if (ctx.stale()) return;
  frozen = d.frozen;
  mount(root, h("article.method.audit", title(),
    h("p.lede", `Solar and battery plants that opened from ${d.first_year} through ${month(d.through)}, set beside what the atlas says today about ${num(d.sites)} sites.`),
    h("p", "This is a look back using present-day facts. It cannot show that the screens predict anything. Four limits matter:"),
    h("ul",
      h("li", "A plant nearby is often on other land. A close match is a reason to look, and the site page may show who built it."),
      h("li", "Sites cluster, and several can sit beside one plant. The shares below describe the records. They do not show that one group differs from another."),
      h("li", "A new plant can bring its own substation or line, which then helps the site beside it pass today's screen."),
      h("li", `Plants follow open land and state programs, which also differ between the groups. Another ${num(d.rough_points)} sites are left out because their mapped point is rough.`)),
    d.audits.length ? d.audits.map(a => section(a, d)) : h("p", "No use has an audit in this build."),
    frozen ? [h("h2", "The forward test"),
      h("p", `The screens for these three uses were frozen on ${frozen.at}, before the outcomes. Plants that open from ${month(frozen.window.from)} through ${month(frozen.window.through)} will be scored against that copy. `,
        `EIA already listed ${num(frozen.planned)} plants as planned on that date; those are scored apart. `, h("a", {href: "data/screening-snapshot.json"}, "Frozen screens"))] : null,
    h("p.small", "Source: ", isWebUrl(d.source_url) ? h("a", {href: d.source_url}, d.source) : d.source, ". See also the ", h("a", {href: "#/replay"}, "Illinois coal-to-solar awards"), ".")));
}
