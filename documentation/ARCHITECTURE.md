# Architecture overview

This document explains how the Network Connection Recommendation Platform is put together, for a developer who
is new to the project. It covers the moving parts, how data travels between them, how recommendations are
made, what is private, how the code is tested, and what is still missing.

The app helps a professional decide whom in their own LinkedIn network to contact first for a goal (a role, a
company, an industry). The user imports their own LinkedIn data export, searches it, and gets a ranked list
with a reason for every match. Live site: https://connectionrecommender.web.app

Related documents:

- [DATA_MODEL_AND_API.md](DATA_MODEL_AND_API.md): every Firestore collection, the security rules, browser
  storage keys, the AI proxy HTTP API and the environment variables.
- [RUNBOOK.md](RUNBOOK.md): setting up, running and deploying the system from scratch.
- [USER_MANUAL.md](USER_MANUAL.md): how to use the app, page by page.
- [server/README.md](../server/README.md) (Node AI proxy), [worker/README.md](../worker/README.md) (Cloudflare
  Worker AI proxy), [docker/README.md](../docker/README.md) (local containers),
  [testdata/README.md](../testdata/README.md) (synthetic test networks), [bench/README.md](../bench/README.md)
  (ranking benchmark), [functions/README.md](../functions/README.md) (an unused Cloud Functions version of the
  proxy).

## 1. System context

```mermaid
flowchart LR
  subgraph browser["User's browser"]
    app["React app<br/>screens/, components/, lib/"]
    embed["Embedding Web Worker<br/>meaning-based search, opt-in"]
  end
  hosting["Firebase Hosting<br/>serves dist/"]
  auth["Firebase Authentication<br/>email + password, Google"]
  fs["Cloud Firestore<br/>guarded by firestore.rules"]
  subgraph proxy["AI proxy, one HTTP contract"]
    worker["Cloudflare Worker, worker/<br/>used by the hosted site"]
    node["Node server, server/<br/>local development"]
  end
  gemini["Google Gemini API<br/>generateContent"]
  keys["Google public keys<br/>for Firebase ID tokens"]
  hf["Hugging Face Hub<br/>embedding model files"]
  jsd["jsDelivr CDN<br/>ONNX Runtime WebAssembly"]
  fonts["Google Fonts"]

  hosting -->|"HTML, JS, CSS"| app
  app -->|"sign-in, ID token"| auth
  app -->|"reads and writes the user's own data"| fs
  app -->|"HTTPS + Bearer ID token"| worker
  app -.->|"dev only"| node
  worker --> gemini
  node --> gemini
  worker -->|"verify token"| keys
  node -->|"verify token"| keys
  app -->|"turned on by the user"| embed
  embed -->|"first use, then browser cache"| hf
  embed -->|"first use, then browser cache"| jsd
  app --> fonts
```

| Part | Code | Runs where | What it does |
|---|---|---|---|
| Web app | `index.tsx`, `App.tsx`, `components/`, `screens/`, `lib/`, `styles/` | The user's browser, served by Firebase Hosting (`firebase.json`: serves `dist/`, rewrites every path to `/index.html`) | React 19 + TypeScript, built with Vite. Imports, ranks and shows connections. All parsing and keyword ranking happen in the browser. |
| Firebase Authentication | `firebase.ts`, `lib/AuthContext.tsx` | Google | Email + password and Google (popup) sign-in, password reset emails. |
| Cloud Firestore | `firestore.rules`, `lib/connectionsStore.ts`, `lib/telemetry.ts`, `lib/savedItems.ts`, `lib/networkGraph.ts` | Google | Stores each user's connections, profile, votes, saved searches, saved people, and the opt-in shared graph. The browser talks to it directly; the rules are the only server-side guard. |
| AI proxy (hosted) | `worker/` | Cloudflare Workers Free plan, rate-limit counters in a SQLite-backed Durable Object | Holds the Gemini API key, checks the user's Firebase ID token, applies the access switch (`AI_ACCESS`: `off`, `allowlist` or `public`) and rate limits, and calls Gemini. On 2026-12-02 the live Worker reported `access: allowlist`, so AI works only for allowlisted accounts. |
| AI proxy (local) | `server/index.js` | A developer's machine (plain Node `http`), or the `proxy` container in `compose.yaml` | Same routes and shapes as the Worker. `GEMINI_MOCK=1` gives canned replies with no Gemini call. |
| Gemini | called from `worker/src/gemini.js` and `server/index.js` | Google | Reorders search results ("Reorder with AI") and answers Assistant questions. The hosted Worker is configured with `gemini-2.5-flash` and the fallback `gemini-3.5-flash-lite` (`worker/wrangler.toml`). |
| Embedding model | `lib/semantic/` | The user's browser, in a Web Worker | `Xenova/all-MiniLM-L6-v2` (8-bit, 384 dimensions, pinned revision in `lib/semantic/model.ts`) through `@huggingface/transformers` 4.3.0. Model files come from the Hugging Face Hub and the ONNX Runtime WebAssembly from jsDelivr, both only after the user turns "Meaning-based search" on. |
| Google Fonts | `index.html` | Google | Geist and Geist Mono. |

Not used: `functions/` is an alternative Cloud Functions version of the AI proxy that is never deployed or called (see
[functions/README.md](../functions/README.md)). The project runs on free plans only (Firebase without billing,
Cloudflare Workers Free, the Gemini free tier).

## 2. Repository map

| Path | Contents |
|---|---|
| `index.html`, `index.tsx`, `App.tsx` | Page shell, React entry (StrictMode), routes. |
| `ProtectedRoute.tsx`, `PublicRoute.tsx` | Route guards. |
| `firebase.ts` | Firebase app, `auth`, `googleProvider`, `db`, the dev-only emulator mode, and `describeAuthError` (friendly sign-in error text). |
| `components/` | `AppShell` (sidebar, top strip, status line), `CommandBar`, `DetailPane`, `SemanticSearchToggle`, `SavedSearches`, `FavoritesList`, `PersonFacts`, `ImportSteps`, `Icon` (inline SVG icons). |
| `screens/` | One file per page: `LoginScreen`, `RegisterScreen`, `ResetPasswordScreen`, `DashboardScreen` (Home), `RecommenderScreen` (Search), `ConnectionsScreen`, `NetworkScreen`, `AIScreen` (Assistant), `ProfileScreen`. |
| `lib/` | Logic without UI: field names and CSV parsing (`connectionFields.ts`), the LinkedIn zip importer (`linkedinExport.ts`), Firestore storage (`connectionsStore.ts`), the ranker (`search.ts`, `searchTaxonomy.ts`), the relationship bonus (`relationship.ts`), votes (`telemetry.ts`), saved items (`savedItems.ts`), the shared graph (`networkGraph.ts`, `graphView.ts`), the AI proxy client (`proxyClient.ts`), per-visit state (`searchSession.ts`, `assistantSession.ts`), sign-out (`session.ts`), theme (`theme.ts`), person ids for links (`presentation.ts`). |
| `lib/semantic/` | Meaning-based search: model pin, Web Worker, embedding cache, fusion with the keyword ranking, and its tests. |
| `styles/` | Design tokens (`tokens.css`), base and shell styles, one stylesheet per screen. No CSS framework. |
| `experimental/sql-insights/` | The experimental Insights page (never on the hosted site; see section 10). |
| `server/`, `worker/`, `functions/` | AI proxy: Node (local), Cloudflare Worker (hosted), Cloud Functions (unused). |
| `tests/rules/` | Firestore security-rule tests (emulator). |
| `testdata/` | Synthetic LinkedIn exports, the expected import results, a graph truth set, and their tests. |
| `bench/` | Reproducible ranking benchmark (NDCG@10 on synthetic, AI-labeled networks). |
| `compose.yaml`, `docker/` | Optional containers for local development: the proxy with mock Gemini and the Auth + Firestore emulators. |
| `.github/workflows/ci.yml` | Continuous integration (no deploy steps, no secrets). |
| `reports/` | Sprint reports, plans and meeting minutes. |

## 3. Frontend shell

### Routes and sign-in

`App.tsx` wraps everything in `<AuthProvider>` (`lib/AuthContext.tsx`), the app's only `onAuthStateChanged`
subscription, and uses a `HashRouter` (URLs look like `/#/recommender`), so Hosting needs only the one rewrite
to `/index.html`.

| Path | Guard | Screen | Sidebar label |
|---|---|---|---|
| `/` | none | `RootRedirect`: to `/reset-password` when the address carries a Firebase email action (`mode` + `oobCode`), else to `/login` | |
| `/login`, `/register` | `PublicRoute` (a signed-in user goes to `/dashboard`) | `LoginScreen`, `RegisterScreen` | |
| `/reset-password` | none on purpose, so an emailed link also opens for a signed-in user | `ResetPasswordScreen` | |
| `/dashboard` | `ProtectedRoute` | `DashboardScreen` | Home |
| `/recommender` | `ProtectedRoute` | `RecommenderScreen` | Search |
| `/connections` | `ProtectedRoute` | `ConnectionsScreen` | Connections |
| `/network` | `ProtectedRoute` | `NetworkScreen` | Network |
| `/ai` | `ProtectedRoute` | `AIScreen` | Assistant |
| `/profile` | `ProtectedRoute` | `ProfileScreen` | (name in the sidebar footer) |
| `/insights` | `ProtectedRoute`, and only when built with `VITE_EXPERIMENTAL=on` | `experimental/sql-insights/InsightsScreen` | Insights |

`ProtectedRoute` shows "Verifying Session..." until Firebase reports the first auth state, sends signed-out
visitors to `/login`, and wraps every protected page in `AppShell`, keyed by the user id so that switching
accounts rebuilds the shell. `RouteTitle` in `App.tsx` sets the browser tab title per path.

Sign-in uses `firebase.ts`: email + password, Google popup, and "Forgot password?" (a reset email for the typed
address). Every sign-out goes through `signOutOfAccount()` in `lib/session.ts`, which clears both
sessionStorage keys (section 4), fires the `ncrp-sign-out` window event (other modules drop their per-visit
caches on it) and then signs out.

### App shell (`components/AppShell.tsx`)

- **Sidebar**: Home, Search, Connections, Network, Assistant (plus Insights in experimental builds); the
  connection count next to Connections (a Firestore count query); the user's saved searches (one click runs
  one); a footer with the user's name (opens Profile), a light/dark toggle and Sign out.
- **Responsive layout** (`styles/shell.css`): at 1199 px and below the sidebar becomes an icon rail; at 639 px
  and below it is replaced by a tab bar at the bottom of the screen.
- **Top strip**: the page title and the "Jump to…" button that opens the command bar.
- **Status line**: outcome messages ("Saved…", errors) appear in a live region that hides itself after 6 seconds,
  or 12 seconds when it offers Undo. The Search page has its own footer with the same messages and a keyboard
  legend (J/K move, S save, R relevant, X not relevant, / search).
- **`useShell()`**: context for the pages: the connection count, saved searches, `announce(text, undo?)`,
  `logout()` and the profile shown in the shell.

### Command bar (`components/CommandBar.tsx`)

Opened with Ctrl+K (Cmd+K on a Mac) or "Jump to…". Typing filters these groups:

- **Go to**: every page, including Profile.
- **People**: up to 6 connections whose name matches; opens the person on the Connections page. The list comes
  from the sessionStorage copy, else from Firestore (cached per user until sign-out or a dataset change).
- **Saved searches**: runs one on the Search page.
- **Actions**: Import connections, "Turn meaning-based search on/off" (only on the Search page), Theme: light /
  dark / system, Sign out.
- **Search for**: "Search for “…”" and "Ask the assistant “…”". The second one is hidden when AI is unavailable.

### Detail panes (`components/DetailPane.tsx`)

Search, Connections and Network use a list pane plus a detail pane. The selection lives in the URL (`?person=`
on Search and Connections, `?node=` on Network) through `useDetailRoute(key)`, so a selection survives a
reload and can be linked. On wide screens the pane sits beside the list; at 1023 px and below it slides over the
list and adds a browser history entry (Back closes it); at 639 px and below it fills the screen with a "Back to
list" button. Person ids for these links come from `personIds()` in `lib/presentation.ts` (the normalized
LinkedIn profile URL, else a short hash of name, title and company); they are separate from the hashed ids used
for votes and favorites.

### Per-visit state

- `lib/searchSession.ts` keeps the Search page's last query, results and selection while the user moves between
  pages. It is cleared on sign-out and whenever the dataset changes (`datasetChanged()` fires the
  `ncrp-dataset-changed` event).
- `lib/assistantSession.ts` keeps the Assistant's conversations for the visit, per user; cleared on sign-out.
- Neither is written to storage: a reload starts fresh.

### Themes and styling

`lib/theme.ts` stores the choice in `localStorage['ncrp_theme_v1']` (`light`, `dark` or `system`; `system` or
absent means "match the device") and sets `html[data-theme]` (removed for `system`). An inline script in
`index.html` applies a saved choice before the first paint, so there is no flash. Colours and spacing are CSS variables in `styles/tokens.css`; every screen imports
its own stylesheet.

## 4. Connection data flow

```mermaid
flowchart TD
  file["LinkedIn export<br/>.zip, .csv or .json"] --> parse["Parsed in the browser<br/>lib/linkedinExport.ts or parseCsvToObjects"]
  parse --> staged["Staged rows + owner context<br/>import review, nothing saved yet"]
  staged -->|"Save these N connections<br/>or Replace my N connections ..."| confirmed["Confirmed dataset<br/>Search page state"]
  confirmed --> ss["sessionStorage<br/>network_connections_compact_v1<br/>network_context_v1"]
  confirmed -->|"background save, per-user write queue"| fsconn["Firestore<br/>users/{uid}/connections<br/>users/{uid}.networkContext"]
  fsconn -.->|"only if the user shares"| shared["Firestore graph_people<br/>hashed keys + user ids"]
  fsconn -->|"Search page load, Use in Search"| confirmed
  fsconn --> home["Home"]
  fsconn --> conns["Connections"]
  fsconn --> net["Network"]
  ss --> assistant["Assistant"]
  fsconn -.->|"when sessionStorage is empty"| assistant
  ss --> cmd["Command bar: People"]
```

### 4.1 Import (Search page)

The import panel ("Choose export file", or drag and drop) accepts three formats (`accept=".zip,.csv,.json"`):

- **`.zip`**, LinkedIn's "Get a copy of your data" archive, read by `parseLinkedInExportZip()` in
  `lib/linkedinExport.ts` (using `fflate`). Only 14 files are ever decompressed, matched by file name at any
  folder depth: `Connections.csv` (required), `messages.csv`, `Invitations.csv`, `Notes.csv`,
  `Endorsement_Received_Info.csv`, `Recommendations_Received.csv`, and the owner files `Profile.csv`,
  `Positions.csv`, `Education.csv`, `Skills.csv`, `Company Follows.csv`, `Job Applications.csv`,
  `Saved Jobs.csv`, `Job Seeker Preferences.csv`. Everything else is only listed as skipped. The importer keeps
  derived facts only: per connection, the number of messages exchanged (plus how many were sent and received in
  one-to-one threads), first and last message dates, invitation direction and date, the user's own note (whitespace
  collapsed, at most 500 characters), the number of accepted endorsements and whether they recommended the user.
  Message text, subjects, invitation messages and recommendation text are never kept. Group threads with more
  than 5 other people are ignored. The owner files become the **network context** (`NetworkContext` in
  `lib/connectionFields.ts`): name, headline, industry, positions, schools, skills, followed companies, applied
  and saved-job companies and titles, dream companies and desired titles, each list capped.
- **`.csv`**, LinkedIn's `Connections.csv` (or any CSV with similar headers), parsed by `parseCsvToObjects()`
  (an RFC 4180 parser that skips LinkedIn's "Notes:" preamble). No network context.
- **`.json`**, a top-level array of objects. No network context.

Every column is read by header name through the synonym lists in `lib/connectionFields.ts` (for example a
title may be `Position`, `title` or `role`), so the importer, ranker, Firestore mapping and AI candidates
always agree on what a field means.

The rows stay staged while a review panel shows the files used, match coverage and what will change. Nothing is
saved until the user confirms.

### 4.2 Confirm

The confirm button reads "Save these N connections", or "Replace my N connections with these M" when the
account already has some. `confirmConnections()` in `screens/RecommenderScreen.tsx` then:

1. Makes the rows the Search page's confirmed dataset, so search works at once.
2. Writes a compact copy of the rows to `sessionStorage['network_connections_compact_v1']` and the context to
   `sessionStorage['network_context_v1']` (the text `null` when there is none). The Assistant and the command bar
   read these.
3. In the background, without blocking search, calls `saveConnections(uid, rows)` and
   `saveNetworkContext(uid, context)` from `lib/connectionsStore.ts`:
   - `saveConnections` **replaces** the collection `users/{uid}/connections`: it deletes every existing document,
     then writes one document per row, in batches of 400.
   - `saveNetworkContext` replaces the `networkContext` field of `users/{uid}` (written even when null, so a CSV
     import clears an older zip's context instead of mixing with it) and leaves the profile fields alone.
   - All writes for one user go through one queue per browser tab, and the loaders wait for it, so a page never
     reads a half-replaced collection. Two tabs or devices saving at the same time are not coordinated.
   - After a successful save, if the user shares their connections (section 8), the shared graph is re-synced
     on its own queue; a failure there is only logged.

### 4.3 Reading the data back

| Reader | Source |
|---|---|
| Search page | On arrival (unless a session snapshot or an import is in progress), and after "Use in Search" on Connections: `loadConnections` + `loadNetworkContext`, which also refill both sessionStorage keys. |
| Home (`DashboardScreen`) | Firestore: totals, top 10 companies, recently connected, "Worth a catch-up" (last message more than 180 days ago). |
| Connections | Firestore, plus the shared-graph status for the "In common" column. A paged, sortable table (Default order, Warmest first, Most in common, Name A–Z, Last contact, Most messages). |
| Network | Firestore connections plus the shared graph. |
| Assistant | sessionStorage first; whatever is missing is loaded from Firestore and written back to sessionStorage. A stored `null` context means "this account has none". |
| Command bar, People | sessionStorage first, else Firestore. |

`docToRow()` turns each loaded document back into a row with LinkedIn's own header names, so a row loaded from
Firestore ranks exactly like a freshly imported one.

### 4.4 Clearing

"Clear loaded data" on the Search page, every sign-out, and a password reset of the signed-in account remove both
sessionStorage keys, so one user's network never leaks into the next session in the same tab. Any new place that
clears one key must clear both.

## 5. Recommendation pipeline

```mermaid
sequenceDiagram
  actor U as User
  participant S as Search page
  participant R as rankConnections, lib/search.ts
  participant W as Embedding worker, lib/semantic
  participant F as Firestore
  participant P as AI proxy
  participant G as Gemini
  U->>S: types a query and presses Search
  S->>R: rows, query, Title matches only, owner context
  R-->>S: ranked rows: tier first, then relevance + relationship bonus
  opt Meaning-based search is on
    S->>W: embed title-at-company texts and the query
    W-->>S: vectors, cached in memory
    Note over S: fuse() reorders inside each tier and adds up to 10 rows close in meaning
  end
  S->>F: read this user's votes for this query
  F-->>S: votes
  Note over S: pool = top 50. Relevant first, then unvoted, top 10 shown. Marked irrelevant listed below.
  U->>S: Reorder with AI
  S->>R: same keyword ranking, never the meaning-based one
  S->>P: POST /gemini/rerank with the top 50 as candidates c0 to c49
  P->>G: prompt with id, name, title, company, relationship summary
  G-->>P: JSON with picks and reasons
  P-->>S: up to 10 recommendations with reasons
  Note over S: unknown ids dropped, AI reason added, votes still override
```

### 5.1 Keyword and intent ranker (`lib/search.ts`)

`rankConnections(rows, criteria, strictTitleOnly, ctx)` returns `{ expanded, roleQuery, ranked }`. It is pure
and synchronous (no network), and both Search and "Reorder with AI" call it, so they always start from the same
order.

- **Reading the query**: the first 32 words are parsed into facets using the taxonomy in
  `lib/searchTaxonomy.ts`: job functions and roles (with abbreviations and word families), a seniority band, a
  company ("at Stripe", or a word naming a company in the data), industries, hiring intent ("hire engineers"
  finds recruiters and engineering managers), and leftover words matched literally. A typo is repaired only for
  a word found nowhere in the network or the lexicon.
- **Reading each row**: every title is mapped onto the same taxonomy (its head noun decides the function: a
  "Physician Recruiter" is a recruiter), and every company onto industries.
- **Scoring**: function match dominates, then the company, then seniority; typed words found verbatim in the
  title add a small bonus. Rows with no match are not returned. Each result carries plain-language `reasons`
  (for example "Company match (alias): …" or "Fuzzy match: …").
- **Order**: relevance is bucketed into tiers of 10 points (`terms`). `compareRanked` sorts by tier, then by
  `score` = relevance + relationship bonus, so the relationship bonus only reorders people who are comparably
  relevant.
- **Title matches only**: on a role query, drops rows with no title-level evidence.
- **Speed**: per-row parsing is cached per rows array (a `WeakMap`), and rows sharing a title and company are
  scored once per query. Measured on 2026-11-30 in Chrome with 30,000 synthetic connections: 19.5 ms median per
  search once warm (p95 36.6 ms), 639 ms median for the first search.
- **Quality**: measured with the benchmark in `bench/` (NDCG@10 on synthetic networks with AI-made labels). Read
  [bench/README.md](../bench/README.md) before quoting a number: the dev set is the tuning set, and the blind
  networks score lower.

### 5.2 Relationship bonus (`lib/relationship.ts`)

`relationshipSignals(row, ctx, now)` adds a bonus of at most 15 points (`MAX_RELATIONSHIP_BONUS`):

| Signal | Points |
|---|---|
| Last message within 90 days / within 365 days / older | +6 / +4 / +2 |
| Message volume | + min(5, floor(log2(1 + message count))) |
| Two-way (one-to-one messages both sent and received) | +2 |
| Works at a company in the user's positions (current: chip "Also at X"; past: "Former colleague") | +4 |
| Company on the user's target list (dream companies, applied or saved jobs) | +3 |
| A company the user follows | +1 |
| Endorsed the user | +2 |
| Recommended the user | +3 |
| Invited the user (incoming invitation) | +1 |

It also returns display chips (for example `12 msgs · Aug 2026`, `Has note`), one "Relationship: …" reason line,
and `aiSummary` (see section 9). Company comparison uses `companiesMatch()`, which ignores case, punctuation, a
leading "the" and legal suffixes such as Inc or LLC, and never matches generic employers such as
"Self-employed". Without an export zip (CSV or JSON import) the bonus is 0.

### 5.3 Meaning-based search (`lib/semantic/`)

An opt-in switch on the Search page, "Meaning-based search" (`components/SemanticSearchToggle.tsx`, its own lazily
loaded chunk). It is off by default; the choice is remembered per browser in
`localStorage['ncrp_meaning_search_v1']`.

- Turning it on loads `lib/semantic/workerEmbedder.ts`, which starts `embed.worker.ts`. The worker downloads the
  model once (about 23 MB from the Hugging Face Hub) and the ONNX Runtime WebAssembly (about 6 MB from jsDelivr);
  the browser caches both. The page explains this under "What is this?".
- `semanticRank()` runs the keyword ranker unchanged, embeds each row's "title at company" text and the query
  (at most 300 characters), and combines them with `fuse()` (`lib/semantic/fusion.ts`) in `tier` mode: keyword
  tiers stay, inside a tier rows are sorted by score + 10 x cosine similarity, and up to 10 rows the keyword
  ranker dropped are added when their similarity is at least 0.6 (never with "Title matches only"). Rows at 0.6
  or above get a "Semantic match" chip.
- Vectors are cached in memory only (`EmbeddingStore`, keyed by the embedded text), never stored.
- Failures never break Search: a stalled download (60 s without progress) or a slow batch (30 s) fails the pass,
  the status shows the error, and the keyword ranking is returned. The next Search tries one fresh worker.
- Measured on 2026-10-27 with 1,450 connections: 17.5 s for the first search (model download plus embedding),
  60-110 ms per search afterwards.

### 5.4 Votes on results

Every result has "Relevant" and "Not relevant" buttons. The search pool is the top 50 of the ranking; votes for
this query (section 6) move "Relevant" people to the top, keep unvoted people in order, show the top 10, and put
"Not relevant" people in a collapsed "Marked irrelevant (N)" list where the vote can be switched.

### 5.5 Reorder with AI

`aiRerank()` in `screens/RecommenderScreen.tsx`:

1. Runs `rankConnections` again (the keyword ranking, also when meaning-based search is on) and takes the top 50.
2. Sends `POST /gemini/rerank` through `proxyFetch()` with `criteria` = the `expanded` query (the raw query plus
   a short note on how it was read, under 300 characters), the 50 candidates with ids `c0` to `c49`, and the
   owner `context` (section 9).
3. Keeps only ids it sent, in the AI's order (at most 10), and appends `AI: <reason>` to each result's reasons.
   The score badge, chips and matched words still come from the local ranking. People the user voted
   "Relevant" but the AI skipped are added back.

The AI can therefore only reorder and pick from the local top 50; it can never surface someone the local ranker
placed lower.

### 5.6 Assistant (`screens/AIScreen.tsx`)

The Assistant answers free-text questions. It uses its own simpler scorer, not `lib/search.ts`: for each query
word (punctuation and common words removed), +4 if it is in the title, else +2 in the company, else +1 in the
name, plus 2 for each query word in the user's own note. It sends the top 50 (ties broken by the relationship
bonus; the first 50 connections if nothing matches) to `POST /gemini/chat` with the last 8 earlier messages and
the new question. Only when the chat reply could not be parsed (`debug` present) or has an empty answer does it
retry with `POST /gemini/rerank`. Conversations are kept for the visit only.

### 5.7 When AI is available (`lib/proxyClient.ts`)

`useAiAvailability()` decides whether AI buttons are enabled:

- A build made with `VITE_AI_PROXY_URL=off` never calls a proxy and shows "AI features (Reorder with AI and the AI
  assistant) aren't available on the hosted version of this app." CI builds this way.
- Otherwise it reads the proxy's public `GET /health`. With no `access` field (the Node proxy) AI is on. With
  `access` `allowlist` or `public` (the Worker) it also calls `GET /access` with the user's token and disables AI
  with the Worker's reason when the account is not allowed. `off` or an unreachable proxy disables AI with a
  message.
- While AI is enabled through the Worker, the free-tier notice (`AI_FREE_TIER_NOTICE`) is shown next to the AI
  features.

Every AI request goes through `proxyFetch()`, which adds `Authorization: Bearer <Firebase ID token>`.

## 6. Ranking feedback

`lib/telemetry.ts` writes one Firestore batch per "Relevant" / "Not relevant" click:

- `users/{uid}/rankingFeedback/{queryKey}_{candidateId}`: the user's latest vote for this person on this query.
  The Search page reads these back (one small query per search) to reorder results.
- `ranking_telemetry/{autoId}`: an append-only log (user id, candidate id, query text up to 500 characters, vote,
  time) that clients can write but never read.

`queryKey` is a SHA-256 hash of the query (trimmed, lower case, spaces collapsed), so a vote applies to the same
search only. `candidateId` is a SHA-256 hash of the normalized LinkedIn profile URL (else of name + company), so
votes survive re-imports, which give connection documents new ids. An older id scheme is still read
(`legacyCandidateIdFor`) so earlier votes keep working. A vote cannot be deleted; switching it is the undo.
Double clicks and races between Search and "Reorder with AI" are guarded in the page (a newer search or dataset
discards an older result).

## 7. Saved searches and saved people

`lib/savedItems.ts`, shown on the Search page under the "Saved searches" and "Saved people" tabs and in the
sidebar:

- **Saved searches** (`users/{uid}/savedSearches`): a title (1-80 characters), the criteria (1-500) and the
  "Title matches only" setting. At most 50 per user (checked in the client). Running one fills the search box
  and searches.
- **Saved people** (`users/{uid}/favorites/{candidateId}`), the star "Save" button on a result or a connection:
  name, title, company and profile URL, keyed by the same `candidateId` as votes.

Both can be created and deleted but never edited (the rules have no update). Saving a person who is already
saved counts as success.

## 8. Opt-in shared connection graph

The Network page lets users who opt in see which other opted-in members know the same people, so they can ask
for an introduction. Code: `lib/networkGraph.ts` (Firestore), `lib/graphView.ts` (pure view model and layout),
`screens/NetworkScreen.tsx` (page).

- **Joining**: "Share my connections" writes `graph_members/{uid}` (display name from the profile, else the
  sign-in name, else "A member"; never the email) and then syncs. The existence of that document is the
  opt-in.
- **Syncing**: each connection with a valid `linkedin.com/in/` URL becomes a person key = SHA-256 of
  `url:` + the normalized URL. Rows without such a URL are skipped. The user's uid is added to
  `graph_people/{personKey}.members` for every key they have and removed from keys they no longer have
  (only changes cost writes). At most 5,000 keys per user. "Re-sync now" runs it by hand; saving new
  connections runs it automatically.
- **Reading**: one query for nodes that contain the user's uid gives, per person, the other members who also have
  them; the members' display names come from `graph_members`. Names of people always come from the viewer's own
  connections: a shared key the viewer cannot name is counted, never named.
- **Page**: a sharing card (what is shared and what is never shared, the known limitation, last sync numbers), a
  Graph tab that draws at most 28 shared people (`GRAPH_PEOPLE_MAX`) around "You" and the members, a List tab with
  everyone, a side panel per member or person, and "What the database stores", which shows real stored documents
  next to the locally known name.
- **Leaving**: "Stop sharing…" removes the uid from every node, then deletes the member document. Emptied nodes
  stay but nobody can read them.
- **Connections page**: shows the sharing status, the "In common" column and the "Most in common" sort (enabled
  only when sharing).

## 9. Privacy invariants

These rules hold across the code. Keep them when changing anything.

**Never stored anywhere**: message text, message subjects, invitation messages, recommendation text, and every
file in the export except the 14 listed in section 4.1 (those are never even decompressed).

**Stored in the user's own Firestore documents (owner-only)**: the connection rows (including email addresses
from the export and the user's own notes), message counts and dates, and the network context (including the
user's name, schools and job applications).

**Sent to the AI proxy by the browser**, only on a click of "Reorder with AI" or an Assistant question, only for
the top 50 candidates of that request:

- per candidate: an id (`c0`…), name, title, company, email address, profile URL, the raw "Connected On" text,
  and `relationship` = `aiSummary`, a fixed-template summary of at most 200 characters built only from derived
  facts (message count bucket `1-2` / `3-9` / `10+`, last contact month, two-way, "also at X" / "former
  colleague at X", "at a company on the user's target list", endorsed / recommended / invited the user);
- per request: the query (Assistant: the question plus fixed instructions and the last 8 earlier messages), and
  `context` = `buildAiContext()`, at most 600 characters: headline, industry, current title and company, desired
  titles, dream companies and the top 10 skills.

**Put into the Gemini prompt by both proxies**: only the candidate's id, name, title, company and
`relationship` (first 120 candidates), the query or criteria, the chat history and `context` (as "About the
user: …"). The email, profile URL and "Connected On" fields are accepted and ignored. Both proxies collapse
whitespace, replace `|` with `/` and cap `relationship` at 200 and `context` at 600 characters.

**Never sent to the AI**: notes (they only affect local scoring; the visible reason says "Note match" with the
query words only), message data beyond the summary above, the user's own name, schools, followed companies, and
the names of applied or saved-job companies and titles (only the yes/no "target list" fact).

**Shared graph**: `graph_people` documents hold only a hash key, member uids and an update time;
`graph_members` holds only a display name and an update time. No names, titles, companies, emails, notes or
messages of anyone's connections, and never a member's email.

**Ranking telemetry**: `ranking_telemetry` stores the raw query text (at most 500 characters) with the user id,
a hashed candidate id and the vote; clients cannot read it.

**Meaning-based search**: only "title at company" texts are embedded, on the device; vectors stay in memory.

**Keys**: the Gemini API key exists only in the proxy (a Worker secret, or the local `.env.local` or shell for
`server/`). `vite.config.ts` loads only `VITE_` variables and defines nothing else into the bundle.

The import screen tells the user "Message text is never stored; only counts and dates." and "AI requests include
relationship facts (message counts, last contact month, shared employers) but never your notes or job
applications."

## 10. Experimental features and the `VITE_EXPERIMENTAL` flag

Experimental features are pushed to GitHub but never shipped on the hosted site.

- `VITE_EXPERIMENTAL=on` adds the Insights route (`/insights`) and its sidebar item. The screen is loaded through a
  dynamic import that exists only when the flag is on, so a normal build contains none of its code.
- **Insights** (`experimental/sql-insights/`): SQLite compiled to WebAssembly (`sql.js`) runs in a Web Worker over
  the user's own saved connections. It shows 7 ready-made cards (Top companies, Connections added per year,
  Message activity, Most-messaged companies, Titles by function, People at your target companies, Recently
  connected) and a SQL editor that runs one statement starting with `SELECT` or `WITH` at a time (writes are
  refused, also through SQLite's `query_only` setting) and stops a query after 5 seconds by rebuilding the worker.
  It reads Firestore through the store and writes nothing anywhere.
- **Guards** so it never ships: `vite.config.ts` refuses a production build when `VITE_EXPERIMENTAL=on` comes from
  an env file (typed in the shell it is allowed, for a local measurement build that is never deployed); the CI
  build job fails if `dist/` contains an experimental marker (`data-experimental`, `sql-wasm`, `ins-page`) or any
  `.wasm` file.
- Related dev-only switch: `VITE_FIREBASE_EMULATOR=on` points Auth and Firestore at local emulators (see
  `firebase.ts`); a production build refuses it.
- Not part of the app, also on `main`: `bench/rerank/` measures whether "Reorder with AI" beats the local ranker
  on the benchmark (its real run has not been done: it spends the free Gemini quota), and
  `experimental/linkedin-signals/` is a separate Chrome extension (phase 1, never published). Status of every
  experimental feature: [`experimental/README.md`](../experimental/README.md).

## 11. Testing and continuous integration

`.github/workflows/ci.yml` runs on every push and pull request, on Node 24, with no secrets and no deploy step.
It has four jobs: **build**, **unit**, **rules** and **proxy**.

| Suite | Location | What it covers | Run it | In CI | Tests |
|---|---|---|---|---|---|
| Type check and AI-off build | `ci.yml` job `build` | `npx tsc --noEmit`; `VITE_AI_PROXY_URL=off npm run build`; no experimental code or `.wasm` in `dist/` | same commands | yes | - |
| Test data and importer | `testdata/tests/` | Every synthetic export zip and CSV through the real importer against the expected answers; checksums; the "who knows whom" graph rebuilt independently and compared with the graph truth | `node --test testdata/tests/*.test.ts` | yes (`unit`) | 286 |
| Graph view | `lib/graphView.test.ts` | The Network page's view model and layout: names only from the viewer's own connections, the 150-person cap, a deterministic layout | `node --test lib/graphView.test.ts` | yes (`unit`) | 9 |
| Account details | `lib/accountInfo.test.ts` | The Profile page's Account panel helpers: sign-in method labels, password-provider detection, "Member since" and "Last sign-in" dates (missing or invalid -> "—") | `node --test lib/accountInfo.test.ts` | yes (`unit`) | 20 |
| Missing job titles | `lib/incompleteRows.test.ts` | Which rows count as having no job title (blank, spaces, `-`, `--`, placeholders), excluding rows already shown or marked irrelevant on Search, the counts and the name order | `node --test lib/incompleteRows.test.ts` | yes (`unit`) | 19 |
| Meaning-based search | `lib/semantic/*.test.ts` | Fusion with fake embeddings; the worker bookkeeping (dead worker, stalled load, slow batch must fail, never hang); the embedding cache. No model download, no network | `node --test lib/semantic/*.test.ts` | yes (`unit`) | 19 |
| SQL Insights (experimental) | `experimental/sql-insights/*.test.ts` | The database built from test networks, every card's SQL, the read-only guard, result limits, and the worker client (queue, timeout, rebuild, a real worker thread) | `node --test experimental/sql-insights/*.test.ts` | yes (`unit`) | 62 |
| Firestore security rules | `tests/rules/` | `firestore.rules` on the Firestore emulator: owner-only access, field and size checks, telemetry write-only, the graph rules (add or remove only your own uid, no deletes) | `cd tests/rules && npm ci && npm test` (needs Java 21+) | yes (`rules`) | 62 |
| Shared graph integration | `tests/graph/` | The app's own `lib/connectionsStore.ts` and `lib/networkGraph.ts` on the Auth + Firestore emulators (project `demo-ncrp-graph`): "in common" counts per pair against an independent count from the `testdata/` files, leave and rejoin, re-sync, a privacy scan of the stored graph documents, the graph rules | `cd tests/graph && npm test` (needs the root `npm ci`, Java 21+ and Firebase CLI 15.9.1; see [tests/graph/README.md](../tests/graph/README.md)) | yes (`rules`) | 5 |
| Node AI proxy | `server/test/` | Real `node index.js` processes with mock Gemini and a throwaway signing key: `/health`, 401s, CORS, 413, 400, both rate limits, the rerank and chat shapes | `cd server && npm ci && npm test` | yes (`proxy`) | 24 |
| Cloudflare Worker AI proxy | `worker/test/` | Local `wrangler dev` with mock Gemini: `/health`, `/access`, tokens, CORS, body cap, every access mode, the region check, every limit and the demo reserve, counters surviving a restart | `cd worker && npm test` (signs in to a shared Firebase test account: `NCRP_TEST_EMAIL`, `NCRP_TEST_PASSWORD`) | no | 24 |
| Ranking benchmark | `bench/` | NDCG@10 and related metrics of `rankConnections`, and of the fused meaning-based ranker | `node bench/eval.ts --set dev` (more in [bench/README.md](../bench/README.md)) | no | - |

Test counts: the first three suites were run for this document on 2026-12-02 (286, 19 and 62 passing, Node
24.13.1); the rules, proxy and Worker counts are from the 2026-12-02 runs recorded by the team (CI run
46876033306 for the rules); the graph view (9), shared graph (5), account details (20) and missing job title (19) counts are from runs on
2026-12-02. The test-data, semantic and Insights tests import TypeScript directly, which needs
Node 24's built-in type stripping; that is why modules under `lib/` use explicit `.ts` import extensions and
avoid TypeScript-only runtime syntax.

`compose.yaml` can run the proxy (always mock Gemini) and the Auth + Firestore emulators in Docker, and the rules
tests against them (`docker compose --profile test run --rm --build rules-tests`); see
[docker/README.md](../docker/README.md).

Not in the repository: an automated end-to-end browser test, and unit tests for `lib/search.ts` and
`lib/relationship.ts`. The team used such tests and a scripted browser run during development outside the
repository. The browser flows stay local on purpose: they sign in to a shared test account, which CI must not
use.

## 12. Known limitations and future work

**Recommendations and AI**

- "Reorder with AI" always works on the keyword top 50, so it never sees people that meaning-based search added
  or moved up (stated in the code of `aiRerank()`).
- The AI can only pick and reorder within the local top 50 and returns at most 10.
- The Assistant uses a simpler scorer than Search, so the two can pick different people for the same words.
- Gemini runs on the free tier: `gemini-2.5-flash` allows 20 requests per day (Google's quota table, checked
  2026-11-30), and quotas are per model. The Worker caps all users together at 34 Gemini calls per Pacific day,
  keeps the last 6 of them for allowlisted accounts, and limits every account that is not allowlisted to 5
  requests per day (`worker/wrangler.toml`). On the live site AI is currently allowlist-only.
- Whether "Reorder with AI" actually improves on the local ranking has not been measured with real Gemini
  calls (the harness is in `bench/rerank/`; a real run would spend the demo quota). See "Closed as not planned"
  below.
- The browser sends each candidate's email, profile URL and "Connected On" text to the proxy although neither
  proxy puts them into the prompt; the free-tier notice therefore lists profile links and email addresses as
  sent. Dropping these fields in the browser would shrink what leaves the device.
- Meaning-based search: fusion settings were chosen on a saturated tuning set and checked on one blind set that
  is now used up, so further tuning needs a new blind set (see `lib/semantic/fusion.ts`). Vectors are rebuilt after
  every page reload. First use depends on Hugging Face and jsDelivr being reachable.
- No Content Security Policy is set (neither in `firebase.json` nor in `index.html`). Adding one would have to
  allow, among others, the inline `blob:` worker, WebAssembly (`wasm-unsafe-eval`), the Hugging Face and jsDelivr
  hosts, the Firebase hosts, Google Fonts and the proxy URL.

**Data**

- Saving connections replaces the whole collection; writes are serialized per browser tab only, so two tabs or
  devices saving at the same time can interleave.
- People without a profile URL are identified for votes and saved people by name + company, so two such people
  with the same name and company share votes. They are also never part of the shared graph.
- Votes cannot be deleted, and saved searches and saved people cannot be edited (no update rule).
- `users/{uid}` and `users/{uid}/connections` have owner-only rules but no field validation.

**Shared graph**

- Known limitation (stated on the page): a member who already knows someone's profile link can add themselves to
  that person's node and see which other members have that person. The rules cannot tell whether the member
  really has that connection, because there is no server-side check.
- The 5,000-key limit per user is enforced only in the client (the rules cap a node at 10,000 members).
- Emptied nodes are never deleted.

**Operations and quality**

- The Node proxy's rate limit lives in memory and resets on restart (the Worker's does not).
- No formal concurrent-load test was run, and no response-time targets were agreed with the client.

**Closed as not planned** (2026-12-02; the reasons are in the issues' closing comments)

- AI industry tagging and profile enrichment (issue #52): hosted AI is limited to approved accounts on the free
  Gemini tier; search already infers a connection's industry from the company name with the local taxonomy
  (`lib/searchTaxonomy.ts`); and using AI-written tags in ranking would mean re-tuning against a benchmark whose
  blind test sets are already spent. The export has no industry or summary column, and an AI-written summary
  would be invented.
- Measuring what "Reorder with AI" adds (issue #69): the harness is in `bench/rerank/` with offline tests in CI,
  but the real run needs several days of the free Gemini quota that the live demo shares. Until it is run, the
  project makes no claim about the AI's lift.

**Issues on the board** (as of 2026-12-02): #29 AI reply formatting was closed as completed by earlier work; #52
and #69 are above; #8 and #12 (account settings and details), #30 (incomplete data) and #63 (Network-page tests)
are covered by the Account panel on Profile, the "No job title in your export" list and "Missing job title"
filter, and the graph tests in section 11; #28 (CSV enhancement research) is answered by
[research/PROFILE_ENHANCEMENT.md](research/PROFILE_ENHANCEMENT.md); #73 is the Sprint 6 report.
