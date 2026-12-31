// Filters and addresses of #/years, free of the page so they can be tested alone.
/** Rows that match the state, the kind of site and the age of the oldest picture. */
export const pick = (rows, {state, kind, era}) => rows.filter(r => (!state || r.st === state) && (!kind || r.g === kind) && (!era || r.a < Number(era)));

export const yearsHash = want => {
  const q = new URLSearchParams(Object.entries(want).filter(([, v]) => v)).toString();
  return `#/years${q ? `?${q}` : ""}`;
};
