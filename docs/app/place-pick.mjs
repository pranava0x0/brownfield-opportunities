// Order and filters of the Best reuse list, free of the page so they can be tested in node.
export const SORTS = {first: ["High in both views first", s => s.o], land: ["Best for the land first", s => s.s?.rk], community: ["Best for the community first", s => s.m?.rk], name: ["By name", null]};

/** The rows a view shows, in order. A row with no rank for the chosen order goes last. */
export function choose(sites, v) {
  const rank = (SORTS[v.sort] || SORTS.first)[1];
  const list = sites.filter(s => s.k === v.tab && (!v.kind || s.g === v.kind) && (!v.county || s.y === v.county) && (!v.idle || !s.x.includes("in use"))
    && (!v.use || s.s?.u === v.use || s.m?.u === v.use || s.q?.[1].includes(v.use)));
  return rank ? list.sort((a, b) => (rank(a) ?? 1e9) - (rank(b) ?? 1e9)) : list.sort((a, b) => a.n.localeCompare(b.n));
}
