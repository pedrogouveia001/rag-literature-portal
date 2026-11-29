// Pulls RAG literature from OpenAlex into data/*.json.
// Corpus-wide numbers come from group_by aggregations (cheap, exact);
// the detailed views use the TOP_N most cited works.
import fs from "node:fs";
import path from "node:path";
import { toRecord, dedupe, toGroups } from "./lib.mjs";

const QUERY = process.env.QUERY || '"retrieval-augmented generation"';
const FROM = process.env.FROM || "2020-01-01";
const rawTopN = process.env.TOP_N ?? "1000";
const TOP_N = Number(rawTopN);
if (!Number.isInteger(TOP_N) || TOP_N < 1 || TOP_N > 10000) {
  throw new Error(`Invalid TOP_N "${rawTopN}": must be an integer between 1 and 10000`);
}
const API_KEY = process.env.OPENALEX_API_KEY?.trim() || null;
const OUT = path.join(import.meta.dirname, "..", "data");
const BASE = "https://api.openalex.org/works";
const FILTER = `title_and_abstract.search:${QUERY},from_publication_date:${FROM}`;
const SELECT = "id,doi,title,display_name,publication_year,type,cited_by_count,primary_location,open_access,primary_topic,authorships";

async function get(params, attempt = 1) {
  const qs = new URLSearchParams(params);
  if (API_KEY) qs.set("api_key", API_KEY);
  const url = `${BASE}?${qs}`;
  let res;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": "rag-literature-portal (github.com)" },
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    if (attempt > 5) throw err;
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    return get(params, attempt + 1);
  }
  if (res.status === 429 || res.status >= 500) {
    if (attempt > 5) throw new Error(`OpenAlex ${res.status} after retries`);
    const retryAfter = Number(res.headers.get("retry-after"));
    const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
      ? retryAfter * 1000
      : 1000 * 2 ** attempt;
    await new Promise((r) => setTimeout(r, waitMs));
    return get(params, attempt + 1);
  }
  if (!res.ok) throw new Error(`OpenAlex ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

const group = async (by) => toGroups(await get({ filter: FILTER, group_by: by }));

async function topWorks() {
  // Basic paging (no API key needed; cursor paging requires one). Fine for a few thousand records.
  const out = [];
  for (let page = 1; out.length < TOP_N; page++) {
    const res = await get({ filter: FILTER, sort: "cited_by_count:desc", "per-page": "200", page: String(page), select: SELECT });
    out.push(...res.results);
    if (res.results.length < 200) break;
  }
  return out.slice(0, TOP_N);
}

const [count, byYear, byField, byCountry, byType, raw] = await Promise.all([
  get({ filter: FILTER, "per-page": "1", select: "id" }).then((j) => j.meta.count),
  group("publication_year"),
  group("primary_topic.field.id"),
  group("authorships.countries"),
  group("type"),
  topWorks(),
]);

const { records, duplicatesRemoved, untitledDropped } = dedupe(raw.map(toRecord));
const stats = {
  query: QUERY,
  from: FROM,
  fetchedAt: new Date().toISOString(),
  corpusCount: count,
  topN: TOP_N,
  analyzed: records.length,
  duplicatesRemoved,
  untitledDropped,
  byYear: byYear.sort((a, b) => Number(a.key) - Number(b.key)),
  byField,
  byCountry: byCountry.slice(0, 20),
  byType,
};

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "stats.json"), JSON.stringify(stats, null, 1));
fs.writeFileSync(path.join(OUT, "works.json"), JSON.stringify(records));
console.log(`corpus=${count} analyzed=${records.length} duplicates=${duplicatesRemoved} untitled=${untitledDropped}`);
