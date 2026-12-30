// Replays the six awards in the April 2022 Illinois procurement. Ranking reads
// only the frozen award manifest. EIA host IDs and county FIPS are join keys.
export const CUTOFF = "2022-12-31";
export const HORIZON = "2025-12-31";
export const EVIDENCE_THROUGH = "2026-12-30";
export const TOP_K = 3;

const isText = value => typeof value === "string" && value.trim().length > 0;
const isPositive = value => Number.isFinite(value) && value > 0;
const byId = (a, b) => Number(a.id > b.id) - Number(a.id < b.id);

function requireFact(valid, message) {
  if (!valid) throw new Error(message);
}

// Preserve the reported precision. For example, "2026-03" spans a month.
function dateRange(value) {
  if (typeof value !== "string" || !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value)) return null;
  const [year, month = "01", day = "01"] = value.split("-");
  const first = `${year}-${month}-${day}`;
  const date = new Date(first);
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== first) return null;
  if (value.length === 10) return [first, first];
  if (value.length === 4) return [first, `${year}-12-31`];
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return [first, date.toISOString().slice(0, 10)];
}

function checkManifest(manifest, name) {
  requireFact(Array.isArray(manifest?.rows) && manifest.sources && typeof manifest.sources === "object",
    `Invalid ${name} manifest`);
  const ids = new Set();
  for (const row of manifest.rows) {
    const id = row?.id;
    requireFact(typeof id === "string" && /^EIA-\d+$/.test(id) && !ids.has(id),
      `Invalid or duplicate ${name} ID: ${id}`);
    ids.add(id);
  }
}

function isHttpsUrl(value) {
  if (typeof value !== "string" || !/^https:\/\/[^/]/i.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function checkSource(manifest, key, windowStart, windowEnd) {
  requireFact(Object.hasOwn(manifest.sources, key), `Missing source: ${key}`);
  const source = manifest.sources[key];
  const published = dateRange(source?.published);
  const verified = dateRange(source?.verified_at);
  requireFact(isText(source?.title) && isHttpsUrl(source?.source_url)
    && published && verified && source.verified_at.length === 10
    && published[0] >= windowStart && published[1] <= windowEnd
    && verified[0] >= published[1] && verified[1] <= EVIDENCE_THROUGH,
  `Invalid source or publication window: ${key}`);
  return published;
}

export function rank(awards) {
  checkManifest(awards, "award");
  for (const row of awards.rows) {
    const announced = dateRange(row.announced);
    const published = checkSource(awards, row.source, "0001-01-01", CUTOFF);
    requireFact(isText(row.name) && isText(row.county) && typeof row.fips === "string"
      && /^\d{5}$/.test(row.fips) && isPositive(row.coalMW) && isPositive(row.solarMW)
      && typeof row.active === "boolean" && (row.acres === null || isPositive(row.acres))
      && announced && announced[1] <= published[1], `Invalid award facts: ${row.id}`);
  }
  return [...awards.rows].sort((a, b) => b.coalMW - a.coalMW || byId(a, b));
}

function checkOutcomes(outcomes, ranked) {
  checkManifest(outcomes, "outcome");
  const awardsById = new Map(ranked.map(row => [row.id, row]));
  const solarIds = new Set();
  const publishedAfter = "2023-01-01";
  for (const row of outcomes.rows) {
    const award = awardsById.get(row.id);
    requireFact(award, `Outcome outside award cohort: ${row.id}`);
    requireFact(row.event === "solar", `Invalid outcome event: ${row.id}`);
    if (row.eiaSolarId != null) {
      requireFact(row.status === "operating" && Number.isSafeInteger(row.eiaSolarId) && row.eiaSolarId > 0
        && !solarIds.has(row.eiaSolarId), `Invalid or duplicate solar plant ID: ${row.id}`);
      solarIds.add(row.eiaSolarId);
    }
    const published = checkSource(outcomes, row.source, publishedAfter, EVIDENCE_THROUGH);
    if (row.secondary_source != null) {
      checkSource(outcomes, row.secondary_source, publishedAfter, EVIDENCE_THROUGH);
    }
    const start = dateRange(row.start);
    const operating = dateRange(row.operating);
    const startPublished = row.start_source != null
      ? checkSource(outcomes, row.start_source, publishedAfter, EVIDENCE_THROUGH) : published;
    requireFact(["operating", "terminated", "stalled", "unknown"].includes(row.status)
      && (row.status === "unknown" ? row.grade === "U" : ["A", "B"].includes(row.grade))
      && isText(row.note) && isText(row.next)
      && (row.start === null || (start && start[1] >= dateRange(award.announced)[0] && start[0] <= startPublished[1]))
      && (row.status === "operating"
        ? operating && operating[0] > CUTOFF && operating[1] <= published[1] && (!start || start[0] <= operating[1])
        : row.operating === null)
      && (row.status !== "terminated" || published[1] <= HORIZON)
      && (row.mw === null || (row.status === "operating" && isPositive(row.mw))),
    `Invalid outcome facts: ${row.id}`);
  }
}

// Dates after the horizon can establish a known miss. A stalled project, an
// unknown or a missing row stays open. A termination refers to the award.
export function outcomeLabel(outcome) {
  if (outcome?.status === "terminated") return false;
  if (outcome?.status !== "operating") return null;
  const dates = dateRange(outcome.operating);
  if (!dates) return null;
  if (dates[1] <= HORIZON) return true;
  if (dates[0] > HORIZON) return false;
  return null;
}

function score(ids, k, labeled, hits, total, positives) {
  return {
    ids, k, labeled, hits,
    precision: k && labeled === k ? hits / k : null,
    recall: total.labeled === total.count && positives ? hits / positives : null,
    precisionBounds: k ? [hits / k, (hits + (k - labeled)) / k] : null,
  };
}

export function evaluate(awards, outcomes) {
  const ranked = rank(awards);
  checkOutcomes(outcomes, ranked);
  const outcomeById = new Map(outcomes.rows.map(row => [row.id, row]));
  const labels = new Map(ranked.map(({id}) => [id, outcomeLabel(outcomeById.get(id))]));
  const total = ranked.length;
  const labeled = [...labels.values()].filter(label => label !== null).length;
  const positives = [...labels.values()].filter(label => label === true).length;
  const k = Math.min(TOP_K, total);
  const scoreRank = shortlist => {
    const ids = shortlist.slice(0, k).map(row => row.id);
    return score(ids, k, ids.filter(id => labels.get(id) !== null).length,
      ids.filter(id => labels.get(id) === true).length, {count: total, labeled}, positives);
  };
  const activeRank = [...ranked].sort((a, b) => Number(b.active) - Number(a.active) || byId(a, b));
  // Procurement eligibility puts every project at or next to a coal host.
  // A uniform draw breaks the tie without selecting a seed-dependent list.
  const rate = total ? k / total : 0;
  const expectedLabeled = labeled === total ? k : labeled * rate;
  return {
    cutoff: CUTOFF, horizon: HORIZON, evidenceThrough: EVIDENCE_THROUGH,
    total, labeled, positives,
    coalMW: scoreRank(ranked),
    activeHost: scoreRank(activeRank),
    proximity: score([], k, expectedLabeled, positives * rate, {count: total, labeled}, positives),
  };
}
