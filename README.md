# RAG Literature Portal

**Live:** https://pedrogouveia001.github.io/rag-literature-portal/

Bibliometric portal for the **Retrieval-Augmented Generation** literature, built entirely from
open [OpenAlex](https://openalex.org) data and refreshed and deployed weekly via GitHub Actions
and GitHub Pages.

- **Corpus overview:** publications per year, application fields and author countries across the
  full corpus (every OpenAlex work since 2020 whose title or abstract matches
  `"retrieval-augmented generation"`, across all indexed work types — journal and conference papers,
  preprints, dissertations, datasets, software, etc.), computed with OpenAlex `group_by`
  aggregations instead of sampling. Records without a primary topic are omitted from the field
  breakdown.
- **Top-cited analysis:** the 1,000 most cited records feed the venue ranking, a D3
  co-authorship network (drag, zoom, hover to highlight collaborators), author profiles
  (institutions, ORCID, frequent co-authors, works) and a searchable table with CSV export.
- **No inferred metadata:** every field comes straight from OpenAlex. Missing values are shown
  as missing; records without a title are dropped and counted separately (`untitledDropped`).
- **Deduplication:** by DOI and by normalized title + year (so a preprint with or without its own
  DOI and its published version count once; the more cited copy wins and keeps a non-null DOI).

```mermaid
flowchart LR
  GA[GitHub Action<br/>weekly cron] -->|node --test| T[tests]
  GA -->|scripts/fetch.mjs| OA[(OpenAlex API)]
  OA --> D[data/stats.json<br/>data/works.json]
  D -->|commit + deploy-pages| P[GitHub Pages<br/>index.html + app.js + D3]
```

It is a rework of a portal I built for the FITradeoff multicriteria method, pointed at an AI
topic, rebuilt as a static site, and with the backend replaced by a scheduled data job.

## Run locally

```bash
npm run fetch      # Node ≥ 22, no dependencies; QUERY / FROM / TOP_N / OPENALEX_API_KEY env vars optional
npm test
npm run serve      # http://localhost:8731
```

## Limits

Exact phrase search (`"retrieval-augmented generation"`) over title and abstract misses papers
that use only the `"RAG"` acronym or describe the technique under another name; OpenAlex topic
classification is automatic and ungrouped works do not appear in the field chart; citation counts
lag behind for very recent works.

## License

MIT
