// Pure helpers shared by the fetcher and the tests. No inference: every field comes
// straight from OpenAlex; anything missing stays null and is shown as missing.

export const normTitle = (t) =>
  String(t || "")
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export const normDoi = (d) =>
  d ? String(d).toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "").trim() || null : null;

const shortId = (u) => (u ? String(u).split("/").pop() : null);

/** OpenAlex work -> compact record used by the front-end. */
export function toRecord(w) {
  const src = w.primary_location?.source;
  const authorsById = new Map();
  for (const a of w.authorships || []) {
    if (!a.author?.id) continue;
    const id = shortId(a.author.id);
    const entry = {
      id,
      name: a.author.display_name,
      orcid: a.author.orcid ? shortId(a.author.orcid) : null,
      inst: a.institutions?.[0]?.display_name ?? null,
      country: a.countries?.[0] ?? null,
    };
    const prev = authorsById.get(id);
    if (!prev) {
      authorsById.set(id, entry);
    } else {
      if (!prev.orcid && entry.orcid) prev.orcid = entry.orcid;
      if (!prev.inst && entry.inst) prev.inst = entry.inst;
      if (!prev.country && entry.country) prev.country = entry.country;
    }
  }
  return {
    id: shortId(w.id),
    doi: normDoi(w.doi),
    title: w.title || w.display_name || null,
    year: w.publication_year ?? null,
    type: w.type ?? null,
    cited: w.cited_by_count ?? 0,
    venue: src?.display_name ?? null,
    venueType: src?.type ?? null,
    oa: w.open_access?.is_oa ?? null,
    field: w.primary_topic?.field?.display_name ?? null,
    subfield: w.primary_topic?.subfield?.display_name ?? null,
    topic: w.primary_topic?.display_name ?? null,
    authors: [...authorsById.values()],
  };
}

/**
 * Deduplicate by DOI and by normalized title + year (preprint vs. published
 * copies, including preprints with their own DOI). The copy with more citations
 * wins; its DOI is kept when it has one.
 */
export function dedupe(records) {
  const out = [];
  const byDoi = new Map();
  const byTitle = new Map();
  let duplicatesRemoved = 0;
  let untitledDropped = 0;

  for (const r of records) {
    const nt = normTitle(r.title);
    if (!r.title || !nt) {
      untitledDropped++;
      continue;
    }
    const tk = `${nt}|${r.year}`;
    let idx = r.doi ? byDoi.get(r.doi) : undefined;
    if (idx === undefined) idx = byTitle.get(tk);

    if (idx !== undefined) {
      const cur = out[idx];
      const keep = r.cited > cur.cited
        ? { ...r, doi: r.doi ?? cur.doi }
        : { ...cur, doi: cur.doi ?? r.doi };
      out[idx] = keep;
      if (r.doi) byDoi.set(r.doi, idx);
      if (keep.doi) byDoi.set(keep.doi, idx);
      byTitle.set(tk, idx);
      const curNt = normTitle(cur.title);
      if (curNt) byTitle.set(`${curNt}|${cur.year}`, idx);
      duplicatesRemoved++;
      continue;
    }

    const newIdx = out.length;
    out.push(r);
    if (r.doi) byDoi.set(r.doi, newIdx);
    byTitle.set(tk, newIdx);
  }
  return { records: out, duplicatesRemoved, untitledDropped };
}

/** Group-by response -> [{key, label, count}] sorted by count desc. */
export const toGroups = (json) =>
  (json?.group_by || [])
    .map((g) => ({ key: shortId(g.key) ?? g.key, label: g.key_display_name, count: g.count }))
    .sort((a, b) => b.count - a.count);
