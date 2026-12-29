// Ways to narrow the finder's list, kept apart from the engine so the first page load does not fetch it.
// Each keeps a site only on a record that says so. A site with no report or no acreage is left out:
// "nobody has said" is not "available", and an unknown size is not a large one.
export const SUBSETS = {
  ready: {label: "Reported ready for reuse", scope: "Sites reported ready for reuse", keep: s => s.band >= 4},
  open: {label: "Reported not in reuse and non-federal", scope: "Sites reported not in reuse and non-federal",
    keep: s => s.in_reuse === false && s.fed === false},
};
export const MIN_ACRES = [5, 20, 50, 100, 500, 1000];

/** One test for the chosen state, report, size and site type, or null when nothing is chosen. */
export function narrow({state, only, acres, kind} = {}) {
  const tests = [state && (s => s.state === state), Object.hasOwn(SUBSETS, only || "") && SUBSETS[only].keep,
    acres && (s => typeof s.land === "number" && s.land >= acres), kind && (s => s.program === kind)].filter(Boolean);
  return tests.length ? s => tests.every(t => t(s)) : null;
}
