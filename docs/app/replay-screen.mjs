import {detail, index, verdicts} from "./data.mjs";
import {h} from "./ui.mjs";
import {solarScreen} from "../engine/replay-screen.mjs";

const VERDICT_TEXT = {out: "Outside the screen", open: "Needs more evidence", fit: "Passes the screen", "not in scope": "Outside scope"};

function reasonFor(gate) {
  if (!gate) return null;
  if (gate.id === "road_mi") {
    if (gate.outsideSearchRange) return `${gate.label}. No primary road was found in the atlas search range around the coal host.`;
    if (gate.value !== null) return `${gate.label}. The atlas measured ${gate.value.toLocaleString("en-US")} mi from the coal host to a primary road. The solar parcel may have different access.`;
  }
  if (gate.id === "land") {
    if (gate.value === null) return `${gate.label}. The atlas has no usable acreage on record for the coal host.`;
    return `${gate.label}. The atlas records ${gate.value.toLocaleString("en-US")} acres for the coal host.`;
  }
  return gate.status === "unknown" ? `${gate.label}. The atlas needs evidence for this check.` : gate.label + ".";
}

export async function currentScreen(id) {
  let verdict, gate;
  try {
    const [places, bytes, site] = await Promise.all([index(), verdicts("solar"), detail(id)]);
    if (places.id.length !== bytes.length) throw new Error("Atlas solar verdicts and index are out of sync");
    ({verdict, gate} = solarScreen(bytes[places.id.indexOf(id)], site));
  } catch (error) {
    console.error(error);
    return h("p", "Current utility solar screen unavailable.");
  }
  return h("section.replay-current-screen",
    h("h3", "Current utility solar screen"),
    h("p", h("strong", VERDICT_TEXT[verdict] ?? "No host verdict"), ". Separate from the historical forecast."),
    gate && h("p", reasonFor(gate)));
}
