# PromptForge

Generate the natural-language prompts people type into ChatGPT, Perplexity, Gemini and Google AI Mode — from **any page on your website**: blog posts, products, collections/categories, service pages, pricing, local/location pages, case studies, docs, home/landing pages.

It does not track AI visibility. It produces a clean prompt list (CSV/XLSX) to import into an AI-visibility tracker.

**Browser-only, zero build step, zero dependencies.** Your API keys go directly from your browser to the provider you choose.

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

Browsers cannot fetch arbitrary sites or SerpAPI. Deploy `proxy/worker.js` on Cloudflare Workers (free), restrict `ALLOWED_ORIGIN`, and paste its URL in *Settings → CORS proxy*. The Screaming Frog, CSV-text, paste and file routes need no proxy.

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
