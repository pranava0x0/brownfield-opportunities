// Run with node scripts/reuse_coverage.mjs after building docs/a.
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {gunzipSync} from "node:zlib";
import {shardOf} from "../docs/engine/columns.mjs";
import {solarScreen} from "../docs/engine/replay-screen.mjs";

function idsFor(rows) {
  const ids = new Set(rows.map(row => row.id));
  if (ids.size !== rows.length || ids.has(undefined)) throw new Error("Missing or duplicate site ID");
  return ids;
}

function sourceCoverage(source, atlas, infra) {
  const ids = idsFor(source.sites);
  const inAtlas = [...ids].filter(id => atlas.has(id));
  return {
    generatedAt: source.generated_at,
    rows: ids.size,
    atlas: inAtlas.length,
    atlasAndInfrastructure: inAtlas.filter(id => infra.has(id)).length,
  };
}

function reuseCrossTab(rows) {
  const counts = new Map();
  let missing = 0;
  for (const {rau_status: cleanup, in_reuse: reuse} of rows) {
    if (typeof cleanup !== "string" || !cleanup.trim() || typeof reuse !== "string" || !reuse.trim()) {
      missing++;
      continue;
    }
    const key = JSON.stringify([cleanup, reuse]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return {
    known: rows.length - missing,
    missing,
    byStatus: [...counts.entries()].map(([key, count]) => {
      const [rau_status, in_reuse] = JSON.parse(key);
      return {rau_status, in_reuse, count};
    }).sort((a, b) => a.rau_status.localeCompare(b.rau_status, "en") || a.in_reuse.localeCompare(b.in_reuse, "en")),
  };
}

export function audit({index, infra, acres, cleanup, redev, awards, solarBytes, readSite}) {
  const indexById = new Map(index.id.map((id, position) => [id, position]));
  if (indexById.size !== index.id.length || index.id.length !== solarBytes.length) {
    throw new Error("Atlas IDs and solar verdict bytes are out of sync");
  }
  const infraIds = idsFor(infra.sites);
  const acresIds = idsFor(acres.sites);
  return {
    scope: "Current atlas coverage. Cleanup and reuse fields are snapshots.",
    atlasRows: indexById.size,
    infrastructure: sourceCoverage(infra, indexById, infraIds),
    acres: sourceCoverage(acres, indexById, infraIds),
    acresCleanup: {
      ...sourceCoverage(cleanup, indexById, infraIds),
      matchingAcres: cleanup.sites.filter(({id}) => acresIds.has(id)).length,
      datedCompletion: cleanup.sites.filter(({cleanup_complete_date}) => Boolean(cleanup_complete_date)).length,
    },
    epaRedevelopment: {
      ...sourceCoverage(redev, indexById, infraIds),
      allRows: reuseCrossTab(redev.sites),
      atlasRows: reuseCrossTab(redev.sites.filter(({id}) => indexById.has(id))),
    },
    currentSolarScreen: {
      scope: "Current solar suitability for the award host IDs. Separate from the historical replay.",
      rows: awards.rows.map(({id}) => {
        const position = indexById.get(id);
        return {id, ...solarScreen(solarBytes[position], position === undefined ? null : readSite(id))};
      }),
    },
  };
}

function loadJson(path) {
  return JSON.parse(readFileSync(new URL(`../docs/${path}.json`, import.meta.url), "utf8"));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const path = new URL("../docs/a/rank/solar.bin", import.meta.url);
    const result = audit({
      index: loadJson("a/index"),
      infra: loadJson("data/infra-proximity"),
      acres: loadJson("data/epa-acres"),
      cleanup: loadJson("data/acres-cleanup"),
      redev: loadJson("data/epa-redev"),
      awards: loadJson("data/reuse-awards"),
      solarBytes: gunzipSync(readFileSync(path)),
      readSite: id => loadJson(`a/detail/${shardOf(id)}`)[id],
    });
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`Reuse coverage failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
