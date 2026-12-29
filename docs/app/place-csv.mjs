// The Best reuse list as a CSV file. Used by the page's download button and by build/places.mjs --csv.
import {quote} from "./csv.mjs";

export function toCsv(place, manifest, siteUrl) {
  const label = Object.fromEntries(manifest.uses.map(u => [u.key, u.label])), kind = Object.fromEntries(manifest.programs.map(p => [p.key, p.label]));
  const STATUS = {fit: "At least one use fits", open: "Needs evidence", none: "No use fits"};
  const cols = [["Order: high in both views first", s => s.o], ["Site id", s => s.id], ["Name", s => s.n], ["Town", s => s.p], ["County or city", s => s.y], ["Site type", s => kind[s.g]], ["Acres used", s => s.a],
    ["Result", s => STATUS[s.k]], ["Best use for the land", s => label[s.s?.u]], ["Land rank in the state", s => s.s?.rk], ["Share of fitting sites nationwide ranked above it", s => s.s?.pl], ["Land: weakest point", s => s.s?.wk],
    ["Best use for the community", s => label[s.m?.u]], ["Community rank in the state", s => s.m?.rk], ["Comes first in this share of weightings: low", s => s.m?.w[0]], ["Comes first in this share of weightings: high", s => s.m?.w[1]],
    ...place.factors.flatMap((f, k) => [[`${f.label}: low (0 to 1)`, s => s.m?.v[k][0]], [`${f.label}: high (0 to 1)`, s => s.m?.v[k][1]], [`${f.label}: measured`, s => s.m?.f[k]]]),
    ["Missing evidence", s => s.q?.[0]], ["Uses it would decide", s => s.q?.[1].map(u => label[u]).join("; ")], ["Why nothing fits", s => s.no?.join("; ")],
    ["State program", s => s.vp], ["Research note", s => s.re?.[0]], ["Cleanup status", s => manifest.bands[s.b]], ["Notes", s => s.x.join("; ")], ["Latitude", s => s.c[0]], ["Longitude", s => s.c[1]], ["Page", s => siteUrl(s.id)]];
  return [cols.map(c => quote(c[0])), ...place.sites.map(s => cols.map(c => quote(c[1](s))))].map(l => l.join(",")).join("\r\n") + "\r\n";
}
