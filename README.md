# Network Connection Recommendation Platform

## Project summary

### One-sentence description of the project

Upload your LinkedIn data export, say who you are looking for in plain language, and get a ranked, explained
shortlist of the people already in your own network to contact first.

### Additional information about the project

Most people's best introduction is already somewhere in their LinkedIn contacts, buried under a few thousand rows
they will never scroll through. This web app turns that export into something searchable. You sign in, import the
LinkedIn export `.zip` (or just `Connections.csv`, or a JSON list), check what was read, and type what you need, such
as "engineering manager" or "someone at Microsoft". A local ranker reads every job title by its meaning (synonyms,
abbreviations, related roles, industries, company name variants), ranks every connection and explains each match,
so the ranking is never a black box. From the full export it also derives how well you know each person (message
counts and dates, shared employers, endorsements, recommendations) without keeping any message text, and among
equally good matches it puts the people you know better first.

On top of that: Relevant / Not relevant votes that the next run of the same search follows, saved searches and saved
people, an optional meaning-based search that runs a small language model inside your browser, an opt-in Network
page that shows which other members know the same people you do (only a one-way hash of each profile link is
shared), and two AI features through Google Gemini, "Reorder with AI" and the Assistant. The AI only reorders and
explains people the local ranker already found, so it cannot invent a contact you do not have. Since 2026-11-18 the
whole site uses the "Workbench" layout the client chose: a sidebar, a command bar (Ctrl/Cmd+K) and list + detail
panes.

Built by Tz-Ray Wang and Alan Qiu (Team 9) for Washington State University's CptS 421 (sprints 1-3) and CptS 423
(sprints 4-6), for the client and industry mentor Blake Gibson (Cowles Ventures). The frontend is
React 19, TypeScript and Vite; sign-in and storage are Firebase Authentication and Cloud Firestore; the site is on
Firebase Hosting; the Gemini API key stays server-side in a small AI proxy (Node in `server/` for local development,
a Cloudflare Worker in `worker/` for the live site). Live app: https://connectionrecommender.web.app

## Installation

### Prerequisites

- **Git** and **Node.js 24** with npm. CI and the Docker images use Node 24, and the `.ts` test files rely on
  Node's built-in TypeScript type stripping. Verified on Node 24.13.1 / npm 11.8.0.
- A **Firebase project** (free Spark plan) with a Web app, **Email/Password** and **Google** sign-in enabled, and a
  **Cloud Firestore** database. `localhost` is an authorized domain by default; add any other domain you serve the
  app from, or Google sign-in fails.
- Optional: a **Gemini API key** from Google AI Studio for real AI answers (a mock mode needs none); **Java 21** for
  the Firestore rules tests; **Docker** for the containerized proxy and emulators; the **Firebase CLI 15.9.1**
  (`npm install -g firebase-tools@15.9.1`) and a **Cloudflare account** only to deploy.

### Add-ons

Frontend (`package.json`):

- `react`, `react-dom` - the user interface.
- `react-router-dom` - hash-based routes and the signed-in / signed-out route guards.
- `firebase` - Authentication (email/password, Google popup) and Firestore reads and writes.
- `fflate` - opens the LinkedIn `.zip` in the browser and decompresses only the 14 files the app reads.
- `@huggingface/transformers` (pinned 4.3.0) - meaning-based search: runs the `all-MiniLM-L6-v2` model in a Web
  Worker; downloaded only when a user turns the feature on.
- `recharts` and `sql.js` - charts and in-browser SQLite for the experimental Insights page only
  (`VITE_EXPERIMENTAL=on`); neither ships in the production build.
- `vite`, `@vitejs/plugin-react` (dev server and build), `typescript` and `@types/*` (type check).

AI proxy and tests:

- `server/`: `dotenv` (loads `.env.local` and `.env` from the repository root) and `jose` (verifies Firebase ID
  tokens against Google's public keys).
- `worker/`: `jose` (same check) and `wrangler` (runs the Worker locally, deploys it, sets its secrets).
- `tests/rules/`: `@firebase/rules-unit-testing` and `firebase` (security-rule tests on the Firestore emulator).
- `functions/`: `firebase-functions`, `firebase-admin` - an unused copy of the proxy, installed only because the
  root type check reads it ([functions/README.md](functions/README.md)).

Services: Firebase Authentication, Cloud Firestore and Hosting; the Google Gemini API; Cloudflare Workers with a
SQLite-backed Durable Object for rate limits; the Geist fonts from Google Fonts; the meaning-based search model from
huggingface.co and its runtime from cdn.jsdelivr.net.

### Installation Steps

Clone and install (the second `npm ci` is needed for `npx tsc --noEmit` to pass):

```bash
git clone https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform.git
cd 421-Network-Connection-Recommendation-Platform
npm ci
npm ci --prefix functions
cp .env.example .env.local
```

Fill in the six `VITE_FIREBASE_*` values in `.env.local` from Firebase console > Project settings > General > Your
apps > Web app (the table in [documentation/RUNBOOK.md](documentation/RUNBOOK.md#32-environment-file) maps each
one). Never commit `.env.local`. Then start the app:

```bash
npm run dev                   # http://localhost:3000
```

For the AI features, run the AI proxy in a second terminal. Mock mode needs no Gemini key and spends no quota:

```bash
cd server
npm ci
GEMINI_MOCK=1 npm run dev     # http://localhost:8787
```

For real answers, put `GEMINI_API_KEY` in `.env.local` and run `npm run dev` in `server/` without `GEMINI_MOCK`.

**Seed data.** There is no database to seed: each user imports a file. To try the app without your own LinkedIn
export, import one of the fictional sample networks in `testdata/`, for example
`testdata/networks/full/N04_kristine-chua.zip` (390 connections) or a plain `Connections.csv` from
`testdata/networks/classic/` ([testdata/README.md](testdata/README.md)).

**Checks** (from the repository root; CI runs the same on every push):

```bash
npx tsc --noEmit
node --test testdata/tests/*.test.ts
node --test lib/semantic/*.test.ts
node --test experimental/sql-insights/*.test.ts
(cd server && npm ci && npm test)
VITE_AI_PROXY_URL=off npm run build
```

Firestore rules tests (Java 21): `(cd tests/rules && npm ci && npm test)`. Containers for the proxy and the Firebase
emulators: [docker/README.md](docker/README.md). Deploying to Firebase Hosting and Cloudflare, post-deploy checks,
free-tier limits and the hand-over checklist: [documentation/RUNBOOK.md](documentation/RUNBOOK.md).

## Functionality

A short walkthrough; every screen is described step by step in
[documentation/USER_MANUAL.md](documentation/USER_MANUAL.md).

1. **Sign in.** Open http://localhost:3000 (or the live site). Use **Create an account** or **Continue with Google**;
   **Forgot password?** sends a reset link.
2. **Import your connections.** On **Search** (or Home), press **Choose export file** or drop the file. LinkedIn's
   export (Settings > Data privacy > Get a copy of your data) is read in your browser; only the needed files are
   opened and message text is never kept. **Check your import** lists the files used, row counts, match coverage
   and skipped files. Nothing is saved until you press **Save these N connections** (or **Replace my ... connections
   with these ...**).
3. **Search.** Type who you need in "Who can help? e.g. engineering manager" and press **Search**. Each result opens
   a detail pane with **Why this person** and **How the order is built**. Mark results **Relevant** or **Not
   relevant**; the next run of the same search follows your votes. Optional: **Title matches only**, **Meaning-based
   search** (downloads a ~23 MB model once and runs it in your browser) and **Reorder with AI**.
4. **Save.** The star saves a person to **Saved people**; the bookmark (**Save this search**) adds the query to
   **Saved searches**, which also appear in the sidebar and the command bar.
5. **Home** shows connections saved, the share with a job title, companies, the top 10 companies, recently connected
   people and **Worth a catch-up**.
6. **Connections** is a paged, sortable table of everything saved in your account (filter, **Warmest first**,
   **Most in common**, **Last contact**, ...), with **Use in Search** and **Import**.
7. **Network.** **Share my connections** (opt-in) to see a graph and a list of the members you share people with
   and whom to ask for an introduction; **Stop sharing…** removes you.
8. **Assistant.** Ask about your network in plain words; **What is sent?** shows exactly what goes to the AI.
   Conversations are kept for this visit only.
9. **Command bar.** Press Ctrl+K (Cmd+K on a Mac) to jump to a page, search, open a person, run a saved search,
   switch theme or sign out.
10. **Profile and sign out.** Your name in the sidebar opens **Profile** (details, theme, **Save changes**). **Sign
    out** clears the cached network from the browser session.

On the live site the AI features work only for allowlisted accounts; other accounts see a note explaining why.

## Known Problems

- **AI on the live site is allowlist-only.** The Worker's access switch is `allowlist` (`AI_ACCESS`,
  [worker/README.md](worker/README.md)) because the Gemini free tier allows 20 requests per day per model. When the
  daily quota of the model (and of the fallback model) is gone, the proxy answers 503 (`callGeminiModel` in
  `server/index.js` and `worker/src/gemini.js`).
- **Rows with missing data are not ranked.** A connection that matches nothing in the query is dropped, not ranked
  low (`rankConnections` in `lib/search.ts`, `if (s.relevance <= 0) continue`). Meaning-based search adds back at most
  10 such rows (`lib/semantic/fusion.ts`). Connections whose export has no job title are listed separately after a
  role search ("No job title in your export") and can be filtered on Connections (issue #30, `lib/incompleteRows.ts`).
- **"Reorder with AI" ignores meaning-based search.** `aiRerank` in `screens/RecommenderScreen.tsx` always sends the
  top 50 of the keyword ranking (`rankConnections`), so people added by meaning are never sent to Gemini.
- **Ranking is tuned on synthetic data.** NDCG@10 is 0.994 on the tuning set but 0.687 and 0.739 on two blind
  networks ([bench/README.md](bench/README.md)); the title knowledge is a hand-written English list
  (`lib/searchTaxonomy.ts`), so niche or non-English titles fall back to plain word matching.
- **Meaning-based search is slow the first time**: ~23 MB model plus ~6 MB runtime, and every title is embedded
  once per page load (17.5 s for the first search on 1,450 connections; `lib/semantic/`).
- **Saving replaces the whole collection and is serialized per browser tab only** (`enqueue` in
  `lib/connectionsStore.ts`): imports confirmed from two tabs or devices at the same time can interleave.
- **CSV and zip import limits.** Without a row containing "First Name" and "Last Name", row 0 becomes the header
  (`findHeaderRowIndex` in `lib/connectionFields.ts`); only comma-separated UTF-8 is handled. In a zip, signals join
  by profile URL, else by a unique name, and the owner of `messages.csv` is inferred (`lib/linkedinExport.ts`); the
  whole archive is loaded into memory.
- **Shared graph trust gap.** With no server, the rules cannot prove a member knows a person: a sharing member who
  knows a profile link can add themselves to that person's record (`graph_people` in `firestore.rules`). The
  Network page's opt-in text says so.
- **The local Node proxy's rate limit is in memory** (`rateLimit` in `server/index.js`) and resets on restart; the
  Worker keeps its limits in a Durable Object.
- **Not measured:** no concurrent-load test, no response-time targets agreed with the client, and no measurement of
  what real Gemini reordering adds over the local ranker (it would spend the free quota).
- **Dependencies and bundle.** On 2026-12-02 `npm ci` in a fresh clone reported 12 npm audit advisories in the
  frontend's dependency tree (1 critical, 9 high), including the direct dependencies `vite` and
  `react-router-dom`; they are not triaged. The production build's main script is 1,045.90 kB (293.77 kB gzip)
  and Vite warns about chunks over 500 kB.
- All issues are closed. AI profile enrichment (#52) and measuring what Gemini reordering adds (#69) were closed as
  not planned, with the reasons on GitHub.

## Contributing

This is a course project with an all-rights-reserved license (see License), so changes come from the two team
members, Tz-Ray Wang and Alan Qiu. Anyone else can report a bug or propose a change by opening a GitHub issue.

The team's workflow:

1. Open or pick a GitHub issue for the change.
2. Work on a feature branch (`git checkout -b my-new-feature`), or on `main` with a commit the other team member
   has reviewed.
3. Run the checks under Installation Steps; all must pass.
4. Reference the issue in the commit message or pull request (`git commit -am 'Describe the change (#30)'`), push
   (`git push origin my-new-feature`) and open a pull request for a branch.
5. CI (`.github/workflows/ci.yml`) runs on every push and pull request and must be green; close the issue when the
   change is merged.

## Additional Documentation

Project documentation:

- [User manual](documentation/USER_MANUAL.md) - every screen, step by step.
- [Architecture](documentation/ARCHITECTURE.md) - how the frontend, Firebase, the AI proxy and Gemini fit together.
- [Data model and API](documentation/DATA_MODEL_AND_API.md) - Firestore collections, security rules and the proxy
  routes.
- [Setup and deployment runbook](documentation/RUNBOOK.md) - local setup, tests, CI, production deploy, post-deploy
  checks, free-tier limits, hand-over checklist and troubleshooting.

Sprint reports (sprints 1-3: CptS 421, spring 2026; sprints 4-6: CptS 423, fall 2026):

- [Sprint reports index](reports/README.md) - every sprint's report, slides, video and the client meeting minutes.
- [Sprint 6 report](reports/sprint-6/sprint-6-report.md) and
  [presentation](reports/sprint-6/sprint-6-presentation.pptx) (video: https://youtu.be/UGEZZ70wgG4).
- [Sprint 5 report](reports/sprint-5/sprint-5-report.md) and
  [presentation](reports/sprint-5/sprint-5-presentation.pptx) (video: https://youtu.be/0cw2YuDh3aU).
- [Sprint 4 report](reports/sprint-4/sprint-4-report.md) and
  [presentation](reports/sprint-4/sprint-4-presentation.pptx) (video: https://youtu.be/mZMDa78OG2M).
- [CptS 423 sprint 4-6 plan](reports/plans/cpts423-sprint-4-6-deliverables.pdf).
- [Sprint 3 report](reports/archive/sprint-3/sprint-3-report.md) (CptS 421).
- [Sprint 2 report](reports/archive/sprint-2/sprint-2-report.pdf),
  [presentation](reports/archive/sprint-2/sprint-2-presentation.pptx) and
  [video links](reports/archive/sprint-2/sprint-2-video-links.txt) (CptS 421; video: https://youtu.be/2E1b6IBm9fI).

Developer references: [server/README.md](server/README.md) (Node AI proxy), [worker/README.md](worker/README.md)
(Cloudflare Worker proxy), [docker/README.md](docker/README.md) (containers), [testdata/README.md](testdata/README.md)
(sample networks), [bench/README.md](bench/README.md) (ranking benchmark), [functions/README.md](functions/README.md)
(unused Cloud Functions copy), [.env.example](.env.example) (environment variables).

User links:

- Live app: https://connectionrecommender.web.app
- Kanban board: https://github.com/users/Tz-Ray/projects/4 (a private board)
- Issues: https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues

## License

Copyright (c) 2026 Tz-Ray Wang and Alan Qiu. All rights reserved.

This project was built at a client's request, and no open-source license has been granted. The code is publicly
viewable for course review only; it may not be used, copied, modified or redistributed without written permission
from the authors. See [LICENSE](LICENSE).
