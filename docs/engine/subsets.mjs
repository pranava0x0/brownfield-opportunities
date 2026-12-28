// The finder's two subsets, kept apart from the engine so the first page load does not fetch it.
// Each keeps a site only on a report that says so. A site with no report is left out:
// "nobody has said" is not "available".
export const SUBSETS = {
  ready: {label: "Reported ready for reuse", scope: "Sites reported ready for reuse", keep: s => s.band >= 4},
  open: {label: "Reported not in use, not a federal facility", scope: "Sites reported not in use and not federal",
    keep: s => s.in_reuse === false && s.fed === false},
};
