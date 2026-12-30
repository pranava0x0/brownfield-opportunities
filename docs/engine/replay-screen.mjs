// Interpret the current atlas solar ranking byte and its matching site facts.
import {FAR, isNum} from "./engine.mjs";
import {USE_BY_KEY} from "./uses.mjs";

const VERDICTS = ["not in scope", "fit", "open", "out"];

export function solarScreen(byte, site) {
  if (byte === undefined) return {verdict: null, gate: null};
  const verdict = VERDICTS[byte & 3];
  if (verdict !== "open" && verdict !== "out") return {verdict, gate: null};

  // The builder packs the first failed or unknown gate into bits 2 to 4.
  // Its overflow value 6 cannot identify an exact gate in a longer list.
  const position = (byte >> 2) & 7;
  const rule = position < 6 ? USE_BY_KEY.solar.gates[position] : null;
  if (!rule) return {verdict, gate: null};

  const units = rule.id === "road_mi" ? "mi" : rule.id === "land" ? "acres" : null;
  const measured = units ? site?.[rule.id] : null;
  const outsideSearchRange = rule.id === "road_mi" && measured === FAR;
  return {
    verdict,
    gate: {
      id: rule.id, label: rule.label, status: verdict === "out" ? "failed" : "unknown",
      value: isNum(measured) && !outsideSearchRange ? measured : null,
      units, outsideSearchRange,
    },
  };
}
