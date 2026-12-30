// Run from the checkout with node scripts/replay.mjs.
import {readFileSync} from "node:fs";
import {evaluate} from "../docs/engine/replay.mjs";

function readManifest(name) {
  const path = new URL(`../docs/data/reuse-${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(path, "utf8"));
}

try {
  const result = evaluate(readManifest("awards"), readManifest("outcomes"));
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`Reuse replay failed: ${error.message}\n`);
  process.exitCode = 1;
}
