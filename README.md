

https://github.com/user-attachments/assets/60c27e35-95f4-4907-bb13-e5e0d12cf4d1

# Multi-Document Intelligence Workbench

Upload several documents, give an analysis instruction, and get structured findings. Every finding points back to the document, page and quote it came from. Results can be copied as Markdown or JSON.

Example instruction: *"Identify inconsistencies between the application form and supporting documents."*

## Demo

[▶ Watch the demo (MP4, about 72 s, narrated)](demo/boit-demo.mp4). It uploads the synthetic samples, runs the analysis and walks through each tab.

## Build progress

How the app was built, the prompts used and what was verified: [docs/SESSION_LOG.md](docs/SESSION_LOG.md).

<!-- progress:start -->

### Build timeline

```mermaid
timeline
    title Build timeline on main - local time
    12.27 : Initial commit
    12.32 : P1 - Scaffold workspace, shared schemas, DB
    12.35 : P2 - Upload API, validation, extractors, chunking
    12.39 : P3 - Two-stage analysis, mock + real providers
    12.41 : P4 - React UI with provenance and copy
    12.43 : P5 - Tests, samples, README
    12.57 : Demo - Narrated demo video extra
    13.01 : docs demo video, build timeline and phase progress generated from git
```

### Phase progress (monitored session)

Session start is taken as the `Initial commit` at 12:27. The brief allotted 60 minutes in total. Planned minutes come from the brief. Elapsed minutes are measured from the session start to each phase's commit. Last commit: `b7e58a1` at 13:01.

| Phase | Scope | Planned (min) | Commit | Elapsed (min) | Took (min) |
| --- | --- | --- | --- | --- | --- |
| P1 | Scaffold workspace, shared schemas, DB | 10 | f3cf58d 12:32 | 6 | 6 |
| P2 | Upload API, validation, extractors, chunking | 15 | 0db7786 12:35 | 8 | 2 |
| P3 | Two-stage analysis, mock + real providers | 15 | afed23b 12:39 | 12 | 4 |
| P4 | React UI with provenance and copy | 12 | 74a6322 12:41 | 15 | 3 |
| P5 | Tests, samples, README | 8 | ded5263 12:43 | 17 | 2 |
| Demo | Narrated demo video (extra) | — | 3399c89 12:57 | 30 | 13 |

Planned total for P1–P5: 60 min.

Regenerate with `pnpm timeline` after each commit.

<!-- progress:end -->

## Setup

Requirements: Node 20+ and pnpm 9 (`corepack enable` or `npm i -g pnpm@9`).

```bash
pnpm i
cp .env.example .env     # optional: works without any keys (mock provider)
pnpm dev                 # API on http://localhost:4000, web on http://localhost:5173
```

Other root scripts:

| Script | What it does |
| --- | --- |
| `pnpm dev` | Builds `@boit/shared`, then runs API and web concurrently |
| `pnpm build` | Builds shared, API (`tsc`) and web (`vite build`) |
| `pnpm test` | Vitest suites in `apps/api` (pipeline + API) |
| `pnpm typecheck` | Strict TypeScript check across all packages |
| `pnpm lint` | Currently an alias of `typecheck` (no ESLint config yet) |
| `pnpm timeline` | Regenerates the build timeline and phase table from git history (in the README) |

Regenerate the synthetic sample documents with `node scripts/generate-samples.mjs`.

The SQLite database is created automatically at `data/boit.db` on first start (schema in `apps/api/src/db/schema.sql`, applied idempotently on every start).

## Architecture

```
 Browser (React + Vite)                         packages/shared (zod)
 ┌──────────────────────────┐                  ┌──────────────────────────────┐
 │ Dropzone / instruction   │   multipart      │ AnalysisResultSchema         │
 │ Results tabs + copy      │ ───────────────► │ ExtractedFactSchema          │
 └──────────────────────────┘  POST /api/...   │ AnalysisResponseSchema       │
              ▲                                └──────────────┬───────────────┘
              │ JSON (validated)                              │ imported by both
              │                                               ▼
 ┌────────────┴─────────────────────────────────────────────────────────────────┐
 │ apps/api (Express 5)                                                         │
 │  helmet · CORS(web origin) · size limits · { error:{code,message} } envelope │
 │                                                                              │
 │  routes/analyses.ts ── multer (memory, max files/size)                       │
 │        │                                                                     │
 │        ▼ pipeline/ingest.ts  (per file, independent)                         │
 │   validate.ts ── magic bytes (file-type) + extension allow-list + UTF-8      │
 │        │                                                                     │
 │   extract/ ── pdf.ts (pdfjs, per page) · text.ts · csv.ts (rows → lines)     │
 │        │                                                                     │
 │   chunk.ts ── per page, ~3000 chars, overlap, per-doc cap (truncation noted) │
 │        │                                                                     │
 │        ▼ pipeline/analyse.ts                                                 │
 │   Stage A (per document, sees ONLY its own chunks)                           │
 │     chunk ─► LlmProvider.complete(STAGE_A, chunk, DocumentFactsSchema)       │
 │     → merge facts per doc; drop facts whose quote is not verbatim            │
 │   Stage B (collective, sees ONLY fact lists labelled docId + fileName)       │
 │     facts + instruction ─► LlmProvider.complete(STAGE_B, …, AnalysisResult)  │
 │     → validate with zod; retry once with the error; enforce docIds           │
 │        │                                                                     │
 │        ▼                                                                     │
 │   SQLite (better-sqlite3): analyses · documents · chunks · findings          │
 │                                                                              │
 │  llm/: MockProvider (default, offline) · AnthropicProvider · OpenAIProvider  │
 └──────────────────────────────────────────────────────────────────────────────┘
```

Monorepo layout:

```
apps/api        Express + TypeScript API, pipeline, SQLite, tests (Vitest + supertest)
apps/web        React + Vite single-page UI
packages/shared zod schemas and inferred types (the AI output contract)
samples/        synthetic loan-application documents (no real data)
scripts/        generate-samples.mjs (pdfkit)
```

### Output contract

`AnalysisResult` (in `packages/shared/src/analysis.ts`):

- `summary`
- `comparisonTable`: `{ columns, rows: { field, values: { docId, value | null }[] }[] }`
- `discrepancies`: `{ field, description, severity: low|medium|high, sources }[]`
- `missingInformation`: `{ item, expectedIn, sources }[]`
- `keyValues`: `{ key, value, sources }[]`
- `Source` = `{ docId, fileName, page?, quote?, basis: "extracted_fact" | "ai_interpretation" }`

The API validates every LLM response against this schema. The web UI shows an **Extracted fact** or **AI interpretation** badge on every finding, derived from the basis of its sources.

### Endpoints

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/api/analyses` | multipart `files[]` + `instruction`. Synchronous. Returns the full analysis (`analysisId`, `status`, `documents`, `result?`, `error?`). |
| `GET` | `/api/analyses/:id` | Same shape, for later retrieval. |
| `GET` | `/api/health` | `{ status: "ok", db: "ok" }` |

## Assumptions

- Documents are small business and identity documents of a few pages. Stage A makes one LLM call per chunk, so cost grows with chunk count (capped by `MAX_CHUNKS_PER_DOCUMENT`).
- Mock provider output is intentionally simple. It finds five fields (applicant name, address, licence number, licence expiry, annual revenue) with regex and compares them. It is for offline demos and tests, not for real documents.
- Processing is synchronous. The POST waits until the analysis finishes.
- Field-level comparison is done on normalised values (case, punctuation, separators, digits). "Anita R. Menon" vs "Anita Menon" is flagged as a low-severity name discrepancy.
- Text files are treated as UTF-8. PDFs must have a text layer; scanned PDFs are rejected with a clear reason.

## Completed functionality

- Multi-file drag-and-drop upload (max 10 files, 10 MB each) with a per-file accepted/rejected status and reason.
- Validation by magic bytes (PDF detected by content) plus an extension allow-list (PDF, TXT, MD, CSV) and UTF-8 check.
- Extractors: PDF (per page), plain text / Markdown, CSV (converted to readable row lines).
- Chunking by page with overlap, per-document chunk cap, and truncation reported in the result and the UI.
- Two-stage analysis: per-document facts (Stage A), then cross-document synthesis from fact lists only (Stage B).
- Provenance: every finding lists its sources (file name, page, verbatim quote). Stage A drops any fact whose quote does not appear verbatim in its source chunk.
- Structured output validated with zod. One retry with the validation error, then a clear failure message.
- Providers: `MockProvider` (default), `AnthropicProvider` (forced tool use for structured output), `OpenAIProvider` (JSON mode). Temperature 0 for both real providers.
- UI: five tabs (Summary, Comparison table, Discrepancies, Missing info, Key values), severity and basis badges, source chips, Copy as Markdown, Copy JSON.
- Tests: pipeline test (samples → four discrepancies with correct docIds) and API tests (invalid, oversized, unsupported, empty and over-count uploads; error envelope without stack traces).

## Known limitations

- **Real LLM providers are not exercised by the test suite.** They are implemented against the Anthropic Messages and OpenAI Chat Completions APIs, but they were not run against live keys during development. The mock path is the verified path.
- Oversized files cause the whole upload request to fail with HTTP 413 rather than being rejected per file. Multer does not stream past the size limit, so the per-file rejection path only applies to files within the limit.
- No OCR. Scanned or image-only PDFs are rejected.
- Synchronous processing: a large upload blocks its request until the analysis completes. There is no progress streaming.
- No persistence of uploaded file bytes (by design); the database keeps metadata, extracted chunks and findings. Re-running an analysis needs new uploads.
- Only English-language prompts are tested. The mock provider only recognises the patterns in `apps/api/src/llm/mock.ts`.
- The lint script is a typecheck. ESLint was not configured within the time box.

## Security considerations

- Files are kept in memory during the request only (multer `memoryStorage`), are never written to disk, and are never served back or executed.
- Type checking uses file content (magic bytes via `file-type`), so a renamed executable is rejected even when the extension looks valid.
- Filenames are sanitised (base name only, control characters and separators removed, length capped). The client-supplied path is never used.
- Document text is treated as untrusted data: it sits inside delimited blocks (`<document_chunk>`, `<document_facts>`), and both system prompts tell the model to ignore instructions inside documents. Sources are validated server-side, so a model cannot cite a document that was not uploaded.
- `helmet` headers, CORS restricted to `WEB_ORIGIN`, JSON body limit (100 KB), total multipart size cap, field size cap.
- Error responses are `{ error: { code, message } }`. Stack traces are logged server-side only.
- API keys are read from the environment and are never logged or sent to the client.

Note: prompt-injection defences reduce risk but do not eliminate it. Treat LLM output as a draft that a person reviews, and keep the citations so reviewers can check each claim.

## Productionising

- **Queue and workers:** move the analysis into a job queue (e.g. BullMQ, SQS) with worker processes. Return `202` with `analysisId` and poll or push updates. Add per-stage retries and dead-letter handling.
- **Database:** replace SQLite with Postgres. Keep the repository layer as the boundary. Add migrations (e.g. Drizzle or Flyway) in place of the startup schema apply.
- **Object storage:** write uploads to S3 or equivalent, encrypted at rest, with lifecycle rules. Run a malware scan (e.g. ClamAV or a managed scanner) before extraction. Keep the file content out of the database.
- **Auth and tenancy:** authenticate users (OIDC), scope analyses to a tenant, and enforce that on every query.
- **Rate limits and quotas:** per-user request and LLM token budgets, plus concurrency caps per tenant.
- **Observability:** structured logs with analysis and document ids, OpenTelemetry traces across extract/Stage A/Stage B, metrics for LLM latency, token use, validation retries and rejection reasons.
- **Evaluation:** build an eval set of labelled document groups with expected discrepancies and sources. Run it on every prompt or model change, and track precision and recall on discrepancies and citation accuracy.
- **Security hardening:** content-security policy on the web app, dependency audits in CI, secrets from a secret manager, and a review of PDF parsing (sandboxed worker or a managed parser) since it is the riskiest input.
- **Provider resilience:** timeouts and circuit breakers per provider, fallback provider, and cost controls.

## AI tools used

- **Claude Code** (Claude Haiku 5.5) for scaffolding the workspace, writing the pipeline, UI and tests, and running the verification commands.
- **Runtime AI:** the Anthropic and OpenAI providers are optional runtime integrations. The default is the deterministic `MockProvider`, so the app works offline.

## Synthetic sample data

`samples/` holds a fictional loan application. Names, addresses, licence numbers and amounts are invented.

| File | Purpose |
| --- | --- |
| `application_form.txt` | Applicant's form: name, address, licence number, declared revenue ₹48,00,000 |
| `trade_licence.pdf` | Licence: name "Anita Menon", a different address, a licence number with two digits swapped, expiry date |
| `financials.csv` | Financials: annual revenue 4150000, which disagrees with the form |
| `notes.exe` | Executable header with a document name. Rejected by content check |
