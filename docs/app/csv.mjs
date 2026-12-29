// The list on screen as a CSV file, every row of it. Loaded when the button is pressed.
export const quote = v => {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  // A spreadsheet runs a cell that starts with one of these as a formula. Names come from outside.
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** rows: worker rows with id, name and town added. Shares are 0 to 1. A missing value is an empty cell. */
export function toCsv(rows, {use, topN, programs, bands, open, siteUrl}) {
  const factors = use.factors.flatMap((f, k) => [[`${f.label}: low (0 to 1)`, r => r.f[k][0]], [`${f.label}: high (0 to 1)`, r => r.f[k][1]], [`${f.label}: measured`, r => r.f[k][2]]]);
  const cols = [...(open ? [["Missing evidence", r => r.q]] : [["Rank", r => r.r], ["Sites sharing the rank", r => r.t], [`Share of weightings in the top ${topN}: low`, r => r.w[0]]]),
    [`Share of weightings in the top ${topN}: high`, r => r.h[0]],
    ["Site id", r => r.id], ["Name", r => r.n], ["Town", r => r.town], ["State", r => r.st], ["Site type", r => programs[r.g]], ["Acres used", r => r.a], ["Latitude", r => r.c[0]], ["Longitude", r => r.c[1]],
    ["Cleanup status", r => bands[r.b]], ["Notes", r => r.x.join("; ")], ...factors, ["Page", r => siteUrl(r.id)]];
  return [cols.map(c => quote(c[0])), ...rows.map(r => cols.map(c => quote(c[1](r))))].map(line => line.join(",")).join("\r\n") + "\r\n";
}

export function download(name, text) {
  const url = URL.createObjectURL(new Blob(["\ufeff", text], {type: "text/csv;charset=utf-8"}));     // the mark tells Excel it is UTF-8
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
