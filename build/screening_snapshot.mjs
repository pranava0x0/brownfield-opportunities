// Freeze today's screens so that later plants can be scored against them.
//
// docs/data/screening-snapshot.json is written once. The verdicts, the outcome window and
// the measure are fixed in it before any outcome is known; editing it later would undo the test.
//
//   node build/screening_snapshot.mjs            write it from docs/a (refuses when one exists)
//   node build/screening_snapshot.mjs --check    test that the stored file is whole
import crypto from "node:crypto";
import fs from "node:fs";
import zlib from "node:zlib";
import {isMain, read} from "./corpus.mjs";
import {AUDITS, LIST_MI, NEAR_MI} from "./outcome_audit.mjs";

const FILE = new URL("../docs/data/screening-snapshot.json", import.meta.url);
const ATLAS = new URL("../docs/a/", import.meta.url);
export const digest = body => crypto.createHash("sha256").update(JSON.stringify([body.uses, body.window, body.measure, body.sites, body.planned_plant_ids, body.verdicts])).digest("hex");

/** ids[i] has verdict bytes[use][i] (0 not asked, 1 fits, 2 needs evidence, 3 ruled out). Sites ruled out of every use are only counted. */
export function snapshot(ids, bytes, rest) {
  const verdicts = {};
  ids.forEach((id, i) => {
    const code = rest.uses.map(u => bytes[u][i] & 3).join("");
    if (/[12]/.test(code)) (verdicts[code] = verdicts[code] || []).push(id);
  });
  for (const list of Object.values(verdicts)) list.sort();
  const body = {...rest, sites: ids.length, verdicts};
  return {...body, sha256: digest(body)};
}

if (isMain(import.meta.url)) {
  if (process.argv.includes("--check")) {
    const body = JSON.parse(fs.readFileSync(FILE, "utf8"));
    const ok = digest(body) === body.sha256;
    console.log(ok ? `the snapshot of ${body.frozen_at} is whole` : "the snapshot has been changed since it was written");
    process.exit(ok ? 0 : 1);
  }
  if (fs.existsSync(FILE)) { console.error("a snapshot exists. Score it or delete it by hand; it is never overwritten."); process.exit(1); }
  const get = f => fs.readFileSync(new URL(f, ATLAS)), manifest = JSON.parse(get("manifest.json"));
  const plants = read("new-generators.json"), uses = AUDITS.map(a => a.use);
  const body = snapshot(JSON.parse(get("index.json")).id, Object.fromEntries(uses.map(u => [u, zlib.gunzipSync(get(`rank/${u}.bin`))])), {
    generated_at: new Date().toISOString(), frozen_at: new Date().toISOString().slice(0, 10), engine: manifest.version,
    source: "Atlas screens for the audited uses, frozen before the outcome window opens", source_url: "https://github.com/pranava0x0/brownfield-opportunities",
    window: {from: "2027-01", through: "2029-12"},
    measure: {outcome: "a plant of the kind and size listed for the use enters service in the window, by EIA-860M", plants: AUDITS,
      near_mi: NEAR_MI, main_mi: LIST_MI, compare: "share of sites with such a plant nearby: fits against ruled out, with the number of different plants behind each share",
      unit: "neighboring sites share plants, so any range or test of difference resamples whole counties, never single sites",
      apart: "plants in planned_plant_ids were known when the screens were frozen and are scored separately"},
    codes: "one digit per use in the order of `uses`: 0 not asked, 1 fits, 2 needs evidence, 3 ruled out. A site in no list was ruled out of all of them.",
    uses, planned_plant_ids: plants.planned_plant_ids});
  fs.writeFileSync(FILE, JSON.stringify(body) + "\n");
  console.log(`froze ${body.sites} sites, ${Object.values(body.verdicts).flat().length} of them open to at least one use`);
}
