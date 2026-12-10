# PromptForge

[![CI](https://github.com/shubham-chinchalkar/promptforge/actions/workflows/ci.yml/badge.svg)](https://github.com/shubham-chinchalkar/promptforge/actions/workflows/ci.yml) [![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE) [![Latest release](https://img.shields.io/github/v/release/shubham-chinchalkar/promptforge?display_name=tag)](https://github.com/shubham-chinchalkar/promptforge/releases)

**Live demo: https://shubham-chinchalkar.github.io/promptforge/** · [Source](https://github.com/shubham-chinchalkar/promptforge)

Generate the natural-language prompts people type into ChatGPT, Perplexity, Gemini and Google AI Mode — from **any page on your website**: blog posts, products, collections/categories, service pages, pricing, local/location pages, case studies, docs, home/landing pages.

It does not track AI visibility. It produces a clean prompt list (CSV/XLSX) to import into an AI-visibility tracker.

**Browser-only, zero build step, zero dependencies.** Your API keys go directly from your browser to the provider you choose.

## Screenshots

Taken from the running app using the bundled `examples/` data and the offline Demo provider (so prompt wording is templated; a real LLM gives much richer prompts).

| Home | Pages auto-classified | Generated prompts |
|---|---|---|
| ![Home](docs/01-home.png) | ![Pages](docs/02-pages-classified.png) | ![Prompts](docs/03-generated-prompts.png) |

## Try it in 60 seconds (no API key)

1. `python3 -m http.server 8080` and open http://localhost:8080
2. Click **Load demo pages** (or upload `examples/screaming-frog-all-page-text/` in the Screaming Frog tab).
3. Keep provider **Demo (offline)** and press **Generate prompts**.
4. Filter by page type, export CSV/XLSX.

## Things to check

- [ ] `npm test` passes (15 tests, Node 22, no installs)
- [ ] Screaming Frog folder import detects: product, collection-category, service, pricing, local-location, blog-article (the `examples/` folder)
- [ ] `examples/internal_all.csv` imports through the **Crawler CSV** tab (URL/title/H1 auto-mapped)
- [ ] Changing a page's type in the table changes the prompt mix on the next run
- [ ] Unticking a prompt type (e.g. `local-intent`) removes it from results
- [ ] With a real key (OpenAI / Anthropic / Gemini / Ollama): prompts are topic-specific and tagged `Content`
- [ ] With Search Console connected: prompts are tagged `GSC` and show the keyword
- [ ] URL fetch / crawl work once a CORS proxy is set (see below)
- [ ] Reload the page: your pages and prompts are restored (IndexedDB)

Not yet verified against live services (only stubbed in tests): the LLM providers, Search Console, DataForSEO, SerpAPI.

## Ways to bring in content

| Input | How |
|---|---|
| Screaming Frog | Bulk Export → Web → **All Page Text** folder (+ optional standard export CSV for title/H1/meta) |
| Crawler CSV | Screaming Frog, Sitebulb, Ahrefs, Semrush or any CSV with a URL column (columns auto-mapped; non-200 / non-indexable dropped) |
| Paste URLs | Fetched and text-extracted (needs CORS proxy) |
| Crawl a site | Sitemap first (`robots.txt` + index sitemaps), falls back to link-following |
| Text / HTML / Markdown | Upload files or paste content |

## Page-type aware

Each page is classified (URL, title/H1, content signals and `schema.org` JSON-LD) into one of:
`blog-article`, `faq-glossary`, `how-to-guide`, `comparison-review`, `product`, `collection-category`, `service`, `pricing`, `local-location`, `case-study`, `docs-support`, `landing-home`, `about-company`, `other`.

The type controls the **mix of prompt types** (question, comparison, recommendation, use-case, problem-solution, audience, pricing-cost, alternatives, local-intent, how-to) and the **guidance sent to the LLM** — e.g. product pages get buying-intent prompts without the brand name, service pages get "how do I choose a provider / what does it cost", local pages get "near me" prompts. You can override any page's type in the UI.

## Enrichment (all optional)

- **Google Search Console** – real queries per URL (OAuth token flow; bring your own client ID, read-only scope).
- **DataForSEO / SerpAPI** – People Also Ask and AI Overview text for each page's top query.
- **Seed keywords/questions** – matched to the most relevant page.

Every prompt is tagged with its source (Content, GSC, AI Overview, PAA, Keyword).

## LLM providers

OpenAI, Anthropic, Google Gemini, and local Ollama (`OLLAMA_ORIGINS=*`).

**No key or signup?** Two options:
- **Free – no signup (Pollinations):** anonymous public endpoint, no account needed. It is rate limited (roughly one request per 15 s for anonymous use), so the app runs one page at a time and backs off. Community-run, so uptime and quality vary; treat it as a way to try the tool, not for big crawls. Prompts you send go to a third party.
- **Demo (offline):** templated prompts, no network, only for trying the UI.

## Engineering notes

- Concurrency-limited queue with exponential backoff (429/5xx retried, 4xx fail fast).
- 3-pass dedupe: exact, fuzzy token overlap > 80 %, near-match to page title > 85 %.
- IndexedDB session restore for big crawls. API key held in `sessionStorage` only.
- Prompt count per page scales with content depth, capped by the slider (3–30).

## Run it

```bash
python3 -m http.server 8080   # or any static server; ES modules need http://, not file://
npm test                      # Node 20+, built-in test runner, no installs
```

Deploy: push to GitHub and enable **Pages → GitHub Actions** (workflow included).

### CORS proxy

Browsers cannot fetch arbitrary sites or SerpAPI. By default the app uses the free public allorigins.win proxy (tick box in *Enrichment → CORS proxy*; page URLs pass through that third party, so public pages only, and it can be slow or rate limited). For reliable use, deploy your own below. Deploy `proxy/worker.js` on Cloudflare Workers (free), restrict `ALLOWED_ORIGIN`, and paste its URL in *Settings → CORS proxy*. The Screaming Frog, CSV-text, paste and file routes need no proxy.

## Layout

```
index.html  styles.css
src/classify.js     page types, mixes, guidance
src/generate.js     prompt builder, parser, orchestrator
src/ingest/         screamingfrog, crawler, extract
src/enrich/         gsc, dataforseo, serpapi, seeds
src/llm/providers.js
src/{queue,dedupe,export,storage,util}.js
proxy/worker.js     optional CORS proxy
tests/              node --test
```

MIT licensed.
