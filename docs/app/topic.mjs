// The reference page of a use group, or one that serves several groups (manifest.pages): tables built by build/topics.mjs.
import * as data from "./data.mjs";
import {h, mount, isWebUrl, num} from "./ui.mjs";
import {findHash, siteHash} from "./main.mjs";
import {tableMap} from "./usmap.mjs";

const ext = l => isWebUrl(l.u) ? h("a", {href: l.u, target: "_blank", rel: "noopener"}, l.t) : null;
function cell(c, first) {
  const v = typeof c === "string" ? {t: c} : c;
  return h("td", v.site ? h("a", {href: siteHash(v.site)}, h("b", v.t)) : first ? h("b", v.t) : v.t,
    v.sub ? h("div.small.muted", v.sub) : null,
    v.links?.length ? h("div.small.srcs", v.links.map(ext)) : null);
}

export async function render(root, route, ctx) {
  const m = ctx.manifest;
  const page = (m.pages || []).find(p => p.key === route.topic);
  const group = page || m.groups.find(g => g.key === route.topic && g.topic);
  if (!group) { mount(root, h("h1", "No page with that name"), h("a.more", {href: "#/"}, "Back to the list")); return; }
  mount(root, h("h1", group.label), h(".skel"), h(".skel"));
  let t;
  try { t = await data.topic(group.key); }
  catch (err) { console.error(err); if (ctx.stale()) return; mount(root, h("h1", "This page did not load"), h("p.lede", "Check the connection and try again."), h("a.more", {href: "#/"}, "Back to the list")); return; }
  if (ctx.stale()) return;
  const back = page ? m.groups.find(g => page.groups.includes(g.key)) : group;
  const first = m.uses.find(u => u.group === back.key);
  mount(root, h("article.topic",
    h("a.back", {href: findHash({use: first.key})}, `Ranked sites: ${back.label}`),
    h("h1", t.title), h("p.lede", t.lede),
    t.sections.map((s, k) => h("details.use", {open: k === 0, id: `t-${s.id}`},
      h("summary", h("b", s.title), h("span.num", num(s.rows.length))),
      h("div", h("p", s.intro), h(".mapslot", {"data-section": s.id}),
        s.rows.length ? h(".tablewrap", {tabindex: "0", role: "region", "aria-label": s.title}, h("table",
          h("thead", h("tr", s.head.map(x => h("th", {scope: "col"}, x)))),
          h("tbody", s.rows.map(r => h("tr", r.map((c, i) => cell(c, i === 0))))))) : h("p.empty", "Nothing on record."))))));
  // Maps come after the tables, and a page without them still reads whole.
  for (const s of t.sections) tableMap(group.key, s.id, s.title, s.rows.length).then(map => { if (map && !ctx.stale()) root.querySelector(`[data-section="${s.id}"]`)?.replaceWith(map); }).catch(console.error);
}
