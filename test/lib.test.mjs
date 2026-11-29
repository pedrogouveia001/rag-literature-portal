import test from "node:test";
import assert from "node:assert/strict";
import { normTitle, normDoi, toRecord, dedupe, toGroups } from "../scripts/lib.mjs";

const rec = (o) => ({ id: "W1", doi: null, title: "A", year: 2024, cited: 0, authors: [], ...o });

test("normTitle folds case, accents, markup and punctuation", () => {
  assert.equal(normTitle("<i>Retrieval</i>-Augmented  Génération!"), "retrieval augmented generation");
});

test("normDoi strips resolver prefixes", () => {
  assert.equal(normDoi("https://doi.org/10.1/ABC"), "10.1/abc");
  assert.equal(normDoi("http://dx.doi.org/10.1/x"), "10.1/x");
  assert.equal(normDoi(null), null);
});

test("dedupe by DOI keeps the most cited copy", () => {
  const { records, duplicatesRemoved, untitledDropped } = dedupe([
    rec({ id: "a", doi: "10.1/x", cited: 3 }),
    rec({ id: "b", doi: "10.1/x", cited: 9 }),
  ]);
  assert.equal(records.length, 1);
  assert.equal(records[0].id, "b");
  assert.equal(duplicatesRemoved, 1);
  assert.equal(untitledDropped, 0);
});

test("preprint without DOI merges with published copy by title+year and keeps the DOI", () => {
  const { records } = dedupe([
    rec({ id: "pub", doi: "10.1/y", title: "RAG for X", cited: 5 }),
    rec({ id: "arxiv", doi: null, title: "RAG for X.", cited: 50 }),
  ]);
  assert.equal(records.length, 1);
  assert.equal(records[0].id, "arxiv");
  assert.equal(records[0].doi, "10.1/y");
});

test("3-way merge propagates newly acquired DOI so a 3rd record with same DOI and varied title is merged", () => {
  const { records, duplicatesRemoved } = dedupe([
    rec({ id: "w1", doi: null, title: "RAG for Medicine", cited: 10 }),
    rec({ id: "w2", doi: "10.1/med", title: "RAG for Medicine!", cited: 4 }),
    rec({ id: "w3", doi: "10.1/med", title: "Retrieval Augmented Generation for Medicine", cited: 2 }),
  ]);
  assert.equal(records.length, 1);
  assert.equal(records[0].id, "w1");
  assert.equal(records[0].doi, "10.1/med");
  assert.equal(duplicatesRemoved, 2);
});

test("same title in different years is not merged", () => {
  assert.equal(dedupe([rec({ year: 2023 }), rec({ year: 2024 })]).records.length, 2);
});

test("records without a title increment untitledDropped, not duplicatesRemoved", () => {
  const { records, duplicatesRemoved, untitledDropped } = dedupe([
    rec({ title: null }),
    rec({ title: "  " }),
  ]);
  assert.equal(records.length, 0);
  assert.equal(duplicatesRemoved, 0);
  assert.equal(untitledDropped, 2);
});

test("toRecord keeps missing fields as null and deduplicates repeated authors", () => {
  const r = toRecord({
    id: "https://openalex.org/W9",
    title: "T",
    cited_by_count: 2,
    authorships: [
      { author: { id: "https://openalex.org/A1", display_name: "X" }, institutions: [], countries: [] },
      { author: { id: "https://openalex.org/A1", display_name: "X", orcid: "https://orcid.org/0000-0001-2345-6789" }, institutions: [{ display_name: "UFPE" }], countries: ["BR"] },
    ],
  });
  assert.equal(r.id, "W9");
  assert.equal(r.venue, null);
  assert.equal(r.field, null);
  assert.equal(r.authors.length, 1);
  assert.deepEqual(r.authors[0], { id: "A1", name: "X", orcid: "0000-0001-2345-6789", inst: "UFPE", country: "BR" });
});

test("toGroups sorts by count and shortens OpenAlex ids", () => {
  const g = toGroups({ group_by: [{ key: "https://openalex.org/fields/17", key_display_name: "CS", count: 2 }, { key: "2024", key_display_name: "2024", count: 9 }] });
  assert.deepEqual(g.map((x) => x.key), ["2024", "17"]);
});
