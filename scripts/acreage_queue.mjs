// Build the atlas, then run node scripts/acreage_queue.mjs --state VA --limit 20.
// Counts cover the whole selection. The limit only caps the site rows.
import {readFileSync} from "node:fs";
import {parseArgs} from "node:util";
import {gunzipSync} from "node:zlib";
import {isMain} from "../build/corpus.mjs";
import {decode, toSites} from "../docs/engine/columns.mjs";
import {VERSION} from "../docs/engine/engine.mjs";
import {activeUses} from "../docs/engine/uses.mjs";

export function acreageQueue(sites, uses, readVerdicts, {state, limit}) {
  const pool = state ? sites.filter(site => site.state === state) : sites;
  const rows = new Map();
  const byUse = [];
  let screens = 0;

  for (const use of uses) {
    const areaGate = use.gates.find(gate => gate.id === "land");
    if (!areaGate) continue;
    const verdicts = readVerdicts(use.key);
    if (verdicts.length !== sites.length) throw new Error(`Site and verdict counts differ for ${use.key}. Rebuild the atlas.`);
    let fit = 0, needsEvidence = 0, onlyAcreage = 0;
    for (const site of pool) {
      // The low two bits hold the verdict. Higher bits describe the deciding gate and rank.
      const verdict = verdicts[site.i] & 3;
      if (verdict === 1) fit++;
      if (verdict !== 2) continue;
      needsEvidence++;
      if (areaGate.test(site) != null || !use.gates.every(gate => gate === areaGate || gate.test(site) === true)) continue;
      if (!rows.has(site.id)) {
        const {id, name, city, state, program, approx} = site;
        rows.set(id, {id, name, city: city || null, state, program, approximateLocation: approx, screens: 0, requirements: []});
      }
      const row = rows.get(site.id);
      row.requirements.push({use: use.key, minimum: areaGate.label});
      row.screens++;
      onlyAcreage++;
    }
    byUse.push({use: use.key, label: use.label, fit, needsEvidence, onlyAcreage});
    screens += onlyAcreage;
  }

  const queue = [...rows.values()].sort((a, b) => b.screens - a.screens || a.id.localeCompare(b.id, "en"));
  return {state: state ?? null, sitesChecked: pool.length, candidateSites: queue.length, screens, byUse, queue: queue.slice(0, limit)};
}

const atlasFile = name => new URL(`../docs/a/${name}`, import.meta.url);
const json = name => JSON.parse(readFileSync(atlasFile(name), "utf8"));
// The column decoder takes a Uint8Array whose slices own their backing buffers.
const bytes = name => Uint8Array.from(gunzipSync(readFileSync(atlasFile(name))));

function run() {
  const {values} = parseArgs({options: {state: {type: "string"}, limit: {type: "string", default: "100"}, help: {type: "boolean"}}});
  if (values.help) {
    process.stdout.write("Run node build/atlas.mjs first.\nUsage: node scripts/acreage_queue.mjs [--state VA] [--limit 100]\n");
    return;
  }
  const limit = Number(values.limit);
  if (!/^\d+$/.test(values.limit) || !Number.isSafeInteger(limit)) throw new Error("--limit must be a nonnegative integer.");
  const state = values.state?.toUpperCase();
  const manifest = json("manifest.json");
  if (state !== undefined && !manifest.states.includes(state)) throw new Error(`Unknown atlas state ${state}.`);
  const index = json("index.json");
  const n = manifest.sites;
  if (manifest.version !== VERSION || [index.id, index.n, index.c].some(column => column.length !== n) || new Set(index.id).size !== n) {
    throw new Error("Atlas files are out of sync. Rebuild the atlas.");
  }
  const uses = activeUses(name => manifest.coverage[name] > 0 || manifest.geo.columns.some(column => column.name === name));
  const published = new Map(manifest.uses.map(use => [use.key, use]));
  if (published.size !== uses.length || uses.some(use => {
    const gates = published.get(use.key)?.gates;
    return gates?.length !== use.gates.length || use.gates.some((gate, i) => gate.id !== gates[i].id || gate.label !== gates[i].label);
  })) throw new Error("Atlas screening rules are out of sync. Rebuild the atlas.");

  const sites = toSites({
    ...decode(bytes("geo.bin"), manifest.geo.columns, n),
    ...decode(bytes("facts.bin"), manifest.facts.columns, n),
  }, n, {id: index.id, name: index.n, city: index.c});
  const report = acreageQueue(sites, uses, key => bytes(`rank/${key}.bin`), {state, limit});
  process.stdout.write(`${JSON.stringify({atlasDate: manifest.generated_at, ...report}, null, 2)}\n`);
}

if (isMain(import.meta.url)) {
  try {
    run();
  } catch (error) {
    process.stderr.write(`Acreage queue failed. ${error.code === "ENOENT" ? "Run node build/atlas.mjs first." : error.message}\n`);
    process.exitCode = 1;
  }
}
