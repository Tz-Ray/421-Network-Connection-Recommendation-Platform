# Sprint 6 Report (Nov 1, 2026 to Dec 5, 2026)

GitHub: https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform

## YouTube link of Sprint 6 Video (Make this video unlisted)

[placeholder: unlisted YouTube link]

## What's New (User Facing)

Everything below went live on https://connectionrecommender.web.app on Nov 18, 2026.

- **A new layout on every page ("Workbench").** The client chose this design at our Nov 10 meeting. Every
  signed-in page now shares one layout: a sidebar with Home, Search, Connections, Network and Assistant, your
  saved searches, your name (which opens your Profile), the theme switch and Sign out. On tablets the sidebar
  becomes an icon rail, and on phones a tab bar.
- **Command bar.** Press Ctrl+K (⌘K on a Mac) or click the bar at the top of the page to go to a page, open a
  person, run a saved search, search your connections, import connections, switch the theme or sign out. For
  accounts that can use AI it also offers "Ask the assistant", which replaces the old floating chat bubble.
- **List and details side by side.** On Search, Connections and Network, choosing a person (or a point on the
  Network graph) opens the details next to the list. On smaller screens the details slide over the list.
- **Light and dark themes.** Choose light, dark, or match your device. The choice is remembered in this
  browser.
- **Clearer control names.** "AI Rerank" is now "Reorder with AI" and "Strict title-only" is now "Title
  matches only". The ranking and what is sent to the AI did not change.
- **Home** shows your network at a glance: connections saved, the share with a job title, companies, and,
  when your export includes messages, how many people you messaged in the last 12 months. Below are your top 10
  companies, your most recent connections and a "Worth a catch-up" list of people with no message in over 180
  days.
- **Connections** is a paged, sortable table (50 people per page by default).
- **Network** draws a fixed-size graph of up to 28 of the people you share with other members, and its List
  tab shows all of them.
- **Assistant** keeps your conversations while you use the site and states exactly what is sent to the AI
  (under "What is sent?" on phones). When it chooses which of your connections to send, it now ignores
  punctuation and common words.
- **Profile** saves in place: you stay on the page after Save.
- **Undo.** After an action that can be undone, such as saving or removing a saved person on Connections, the
  status message offers Undo.

Also live since Dec 2, 2026:

- **Account panel on Profile.** It shows how you sign in, whether your email is verified, when you joined and your
  last sign-in. Email-and-password accounts can send themselves a verification email or a password reset link.
- **Connections without a job title.** After a role search, Search lists the connections whose export has no job
  title in a folded "No job title in your export" section, so they are not silently left out. Connections has a
  matching "Missing job title" filter, and Home counts missing titles the same way.
- **Phones.** On Search, opening a person now replaces the result list with their details, with "Back to list" to
  return (before, the details appeared below the list).

## Work Summary (Developer Facing)

The two of us split the sprint about evenly. Alan Qiu [placeholder: Alan's Sprint 6 contributions]. Tz-Ray
Wang built the Workbench redesign and the Docker setup, merged the CI workflow, the Insights page, the Gemini
reorder benchmark and the Network Signals Chrome extension into `main`, and wrote the handoff documentation, the minutes and this report. On
Nov 10 we showed the client our UI options and he picked Option #2, "Workbench"
([minutes](minutes/2026-11-10-client-meeting-6.pdf)). On Dec 1 we discussed the Dec 8 showcase, wrapping up and
the handoff; the client approved the poster design and the use of the Cowles Ventures logo on it, and he already has
access to the code base ([minutes](minutes/2026-12-01-client-meeting-7.pdf)). We built the new layout on every page in one change (`e325382`: 42 files, +10,318 / -3,413 lines)
and deployed it on Nov 18. The main barrier was the size of that change. We kept the ranking and what is sent
to the AI unchanged so our existing tests still applied, had one reviewer critique each page (7 review reports,
about 150 findings, fixed in one round before the deploy), and checked the live site after the deploy. The
second barrier was merging experiments without letting them reach the hosted site. CI now runs four jobs on
every push and pull request and fails the build if experimental code or WebAssembly reaches it, so we could
merge the experimental Insights page, an in-browser SQLite view of your own saved connections with 7 charts and
tables and a read-only SQL editor (not on the hosted site), and Docker images for local development (not on the
hosted site). The third was the Gemini free tier of 20 requests per model per day: measuring what "Reorder with
AI" adds would spend the quota the live demo uses, so we built and tested the measurement harness offline
(`bench/rerank/`, on `main` since Dec 2, not part of the app) and did not run it for real. Because this is the last
sprint, every experimental feature is now on `main` and documented in
[experimental/README.md](../../experimental/README.md), and the three that are still experimental stay unwired:
the Insights page, the reorder benchmark, and a Network Signals Chrome extension that badges LinkedIn posts from
people in your own network (tested only on fictional pages: 223 unit tests, 102/102 browser checks; not published,
because LinkedIn's User Agreement forbids scraping plugins). We learned to test our
tests: in a local run, a deliberately world-readable Firestore rule made the CI rules job fail (61/62) before we
reverted it. We also learned to re-check our own numbers: an audit for the capstone poster found that the search
speed quoted in earlier reports (8-15 ms) was measured on a small set, and the realistic figure is 20-40 ms. In the last days
of the sprint we resolved every remaining issue on the board: an Account panel on the Profile page (#8, #12), a list
and a filter for connections without a job title (#30), the Network page tests moved into the repository and CI
(#63), and a research note on profile enhancement (#28,
[documentation/research/PROFILE_ENHANCEMENT.md](../../documentation/research/PROFILE_ENHANCEMENT.md)); AI profile
enrichment (#52) and the reorder measurement (#69) were closed as not planned, with the reasons on GitHub. The end
of the sprint went to the handoff: the documentation in `documentation/`, the poster and pitch for the Dec 8
capstone showcase, and this report.

Planned deliverables (from [reports/plans/cpts423-sprint-4-6-deliverables.pdf](../plans/cpts423-sprint-4-6-deliverables.pdf),
Sprint 6 page). The plan's goal: "Harden and polish the deployed platform, resolve remaining defects, and
produce complete documentation and a handoff package that enables a future development team to maintain and
extend the system independently."

| Deliverable | Owner | Status | Evidence |
|---|---|---|---|
| Defect Resolution & Final Polish | Alan Qiu | Done. The UI polish came with the Workbench redesign, reviewed page by page and deployed Nov 18. Sprint 5's seven feedback defects were already fixed in Sprint 5. The remaining older issues were resolved on Dec 2 (#8, #12, #28, #30, #63). Response times were measured, but no numeric target was ever agreed with the client, so we cannot claim that they "meet agreed targets". Alan's own Sprint 6 work: [placeholder: Alan's contributions] | `e325382`; 7 review reports (about 150 findings) fixed before the deploy; `9c33c0c` (Sprint 5 defects); `3716210` (Dec 2 issues); live site Nov 30: Reorder with AI 3,428 ms, Assistant chat 2,561 ms; keyword search 20-40 ms at 30,000 connections (testing table below) |
| Technical Documentation & Handoff Package | Tz-Ray Wang | Done. Written this sprint: a user manual, an architecture overview, a setup and deployment runbook, and a data model and API reference, all new in `documentation/`. Recorded code walkthrough: [placeholder: recorded code walkthrough]. Ownership and access transfer: done; the Firebase project, the Cloudflare account, the Gemini API key and the GitHub repository were handed over to the client (the client already had the code base, meeting 7, Dec 1) | New: [User manual](../../documentation/USER_MANUAL.md), [Architecture](../../documentation/ARCHITECTURE.md), [Data model and API](../../documentation/DATA_MODEL_AND_API.md), [Runbook](../../documentation/RUNBOOK.md), [docker/README.md](../../docker/README.md) (`12eb3ad`). Earlier: [server/README.md](../../server/README.md), [worker/README.md](../../worker/README.md), [functions/README.md](../../functions/README.md), [testdata/README.md](../../testdata/README.md), [bench/README.md](../../bench/README.md) |
| Final Presentation & Demo Preparation | Alan Qiu and Tz-Ray Wang | Done. A 48 x 36 in poster with every claim checked against our measurements (Nov 30) and a two-speaker pitch for the capstone showcase on Dec 8, 2026, 11:00-4:00. A scripted end-to-end demo runs headless or in a presenter mode. Sprint 6 slides: [sprint-6-presentation.pptx](sprint-6-presentation.pptx). Rehearsal: [placeholder: rehearsal] | Testing table below (the demo run) |
| Client delivery and feedback | Alan Qiu and Tz-Ray Wang | Done. The system is live, the client has the code base and every account, and the client's feedback after delivery was overall positive. | Meeting 7 minutes (Dec 1); live new-user test on Dec 2: 13/13 steps, 0 console errors (testing table) |
| AI profile enrichment pipeline (moved from Sprint 5) | Alan Qiu | Closed as not planned (Dec 2): hosted AI is limited to approved accounts on the free tier, search already infers industry from the company name, and AI tags in ranking would need re-tuning against spent blind sets | [#52](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/52) |
| Concurrent-load test (moved from Sprint 5) | Alan Qiu and Tz-Ray Wang | Not done; no load target was agreed with the client | See Unfinished Work |

Testing (run on Dec 2, 2026 unless noted):

| Level | What | Result |
|---|---|---|
| Static | TypeScript type check and the AI-off production build | pass; no experimental code in the build |
| Unit / data | `testdata/tests`: importer answers and graph truth on 20 synthetic networks | 286/286 |
| Unit | Meaning-based search (`lib/semantic/*.test.ts`) | 19/19 |
| Unit | Network page view model and layout (`lib/graphView.test.ts`, moved from the local suites into the repository and CI) | 9/9 |
| Unit | Account panel helpers (`lib/accountInfo.test.ts`, new, in CI) | 20/20 |
| Unit | Missing job titles (`lib/incompleteRows.test.ts`, new, in CI) | 19/19 |
| Unit | Insights page, experimental (`experimental/sql-insights/*.test.ts`) | 62/62 |
| Unit (local suites, not in the repository) | Ranker, ranking invariants, graph view, import, relationship signals | 196 tests: 195 passed on Dec 2 under heavy CPU load (one timing check took 496 ms against a 400 ms cap; the same call took 342-894 ms depending on load, and the ranking code did not change); 196/196 on Nov 30 |
| Integration | Node AI proxy with mock Gemini (`cd server && npm test`) | 24/24 |
| Integration | Cloudflare Worker on local workerd with a real Firebase sign-in (`cd worker && npm test`) | 24/24 |
| Integration | Firestore security rules on the emulator (`tests/rules`, tracked and run in CI since this sprint) | 62/62 |
| Integration | Shared connection graph on the Auth + Firestore emulators (`tests/graph`, new in the repository and CI): per-pair counts against an independent count, leave and rejoin, re-sync, privacy scan, rules | 5/5 |
| CI | GitHub Actions on every push and pull request: build (type check + AI-off build, refuses experimental code), unit, rules, AI proxy | green on `main` in 1 min 28 s (run 46876033306); in a local run, a deliberately world-readable rule made the rules job fail (61/62); reverted |
| System (local, Dec 2, before the deploy) | End-to-end browser run on `main` (`3716210`) with mock AI: sign-in, zip upload, confirm, search, meaning-based search, vote, Reorder with AI, Assistant chat, command bar, Connections, Home | 11/11 steps, 0 console errors |
| System (live site, Nov 18, after the deploy) | End-to-end run without AI on https://connectionrecommender.web.app, plus the command bar | 8/8 flows and 11/11 command bar checks, 0 console errors |
| System (live site, Dec 2, after each deploy: `3716210`, then `8de935b`) | The same live checks on https://connectionrecommender.web.app | 8/8 steps and 11/11 command bar checks, 0 console errors, both times |
| System (live site, Dec 2, as a brand-new user) | A new account registered on the live site imported a sample export of 390 fictional people and went through every feature in a visible Chrome window: import, Home, Search, meaning-based search, votes, saved searches and people, Connections and its missing-title filter, Network sharing, the AI notices for a non-approved account, Profile and the Account panel, the command bar, and phone width | 13/13 steps, 0 console errors (import 3.9 s, first search 462 ms, meaning-based search ready 4.7 s). Step 13 first failed: on phones the result list stayed above a person's details (a layout bug since Nov 18); fixed in `8de935b`, deployed, and passed on re-run |
| System (live AI, Dec 2) | Reorder with AI and Assistant chat as the allowlisted test account | 6/6 steps; both AI calls HTTP 200 |
| System (live AI, Nov 30, approved by the team) | Reorder with AI and Assistant chat as an allowlisted test account | both pass: Reorder with AI 3,428 ms (10 picks), chat 2,561 ms |
| Performance (Nov 30, poster audit) | Keyword ranker on 30,000 synthetic connections (16,207 distinct title and company pairs), Chrome 149 | warm median 19.5 ms (p95 36.6 ms), first search median 639 ms; 38.6 ms warm when every title is distinct. Reported as "20-40 ms per search, first search about 1 s"; this replaces the older 8-15 ms figure, which was measured on 242 distinct rows |
| Performance | Meaning-based search on 1,450 connections (Oct 27) | 17.5 s the first time, 60-110 ms after that |
| Quality | Ranking benchmark NDCG@10 with AI-made labels (re-run Nov 30) | dev 0.994, test 0.953, seen networks 0.926 and 0.912, blind network 1 0.687, blind network 2 0.739 (0.777 with meaning-based search) |
| Totals | All suites | Nov 30: 611 tests in 6 suites, all passing. On `main` (Dec 2): 530 tracked tests run by CI or `npm test` (the earlier 477 plus graph view 9, account 20, missing titles 19 and graph integration 5) |
| User testing | Client review and delivery | The client chose the Workbench direction at meeting 6 (Nov 10) and approved the poster design and the logo use at meeting 7 (Dec 1). Client feedback after delivery: overall positive. |

**Responsible use of generative AI.** The team used Claude Code (Anthropic, Opus models) as the main coding and
documentation assistant, and the OpenAI Codex CLI (model "Astra") for some builds and as a second, independent
reviewer. In the product, Gemini 2.5 Flash powers "Reorder with AI" and the Assistant; it receives only short,
capped summaries, never message text, notes or the user's name, and only allowlisted accounts can use it. Every
build was reviewed by two independent reviewers with identical briefs, and their findings were fixed before
commit. Every change ran the type check, the test suites and an end-to-end browser run before commit, and a
privacy scan ran before every push. We saw the limits of AI help: AI-tuned ranking scored 0.994 on its tuning
set but 0.687 on a blind network (Sprint 4); an AI-written change stored "(no name)" favorites and was caught by
the end-to-end check (Sprint 5); the "8-15 ms" search speed we quoted came from a 242-row set repeated to 30,000
rows, and our poster audit corrected it to 20-40 ms (Nov 30); and a reviewer found that a Docker setup passed an
API key through by default, which we fixed before commit (Dec 2). The team reviews, tests and decides, and all
deliverables are our responsibility.

## Unfinished Work

This is the final sprint, so there is no next sprint to move work into. Every issue on the board is closed. These
items were deliberately not built, or remain for a team that continues the project:

- **What "Reorder with AI" adds** ([#69](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/69), closed as not planned). The harness
  (`bench/rerank/`, on `main`) passes 22 offline tests and a mock run (24/24), but the real run needs several days of
  the free-tier Gemini quota that the live demo shares.
- **AI profile enrichment pipeline** ([#52](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/52), closed as not planned). Hosted AI is
  limited to approved accounts on the free tier, search already infers industry from the company name, and AI tags
  in ranking would need re-tuning against blind sets that are already spent.
- **Load and response-time targets.** There is no formal concurrent-load test of search and chat, and no
  response-time targets were agreed with the client.
- **AI on the live site** is limited to allowlisted accounts because of the Gemini free tier.

## Completed Issues/User Stories

Here are links to the issues that we completed in this sprint:

- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/62 - Choose a Direction for the Website UI Redesign
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/70 - Apply the Workbench Redesign to the Whole Website
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/65 - Add GitHub Actions CI and AI Proxy Integration Tests
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/67 - Prototype an In-Browser SQL Insights Screen
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/68 - Add Docker Images and a Compose File for Local Development
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/71 - Final Project Report
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/72 - Capstone Showcase Poster Design
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/8 - Account Settings: fitted to the current site; the Profile page gained an Account panel with email verification and a password reset link.
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/12 - Account Details: the Account panel shows the sign-in method, email verification, member since and last sign-in.
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/30 - Improve Matching Accuracy for Incomplete Connection Data: connections without a job title are listed after a title search and filterable on Connections; ranking unchanged.
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/63 - Review and Adopt Automated Tests for the Network Page and Meaning-Based Search: the graph view unit tests and the graph emulator tests are in the repository and CI.
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/28 - Research CSV Profile Enhancement Workflow: answered by the research note in `documentation/research/PROFILE_ENHANCEMENT.md`.
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/73 - Sprint 6 Report
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/29 - Refine AI Recommendation Response Formatting: resolved by earlier work; closed on Dec 2 (Sprint 3 column).

## Incomplete Issues/User Stories

Here are links to issues we closed as not planned in this sprint, with the reasons on GitHub:

- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/69 - Measure What the Gemini Reorder Adds on the Ranking Benchmark: the harness and its 22 offline tests pass, but the real run needs several days of the free-tier Gemini quota the live demo shares.
- https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/issues/52 - Add AI Profile Enrichment Pipeline for Missing Industry and Summary Fields: hosted AI is limited to approved accounts on the free tier, search already infers industry from the company name, and AI tags in ranking would need re-tuning against spent blind sets.

## Code Files for Review

Please review the following code files, which were actively developed during this sprint, for quality:

- [components/AppShell.tsx](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/blob/main/components/AppShell.tsx) - the shared layout of every signed-in page: sidebar, icon rail, phone tab bar, top strip, status message with Undo, and sign-out.
- [components/CommandBar.tsx](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/blob/main/components/CommandBar.tsx) - the Ctrl/Cmd+K command bar: go to a page, people, saved searches, actions, search, and "Ask the assistant".
- [components/DetailPane.tsx](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/blob/main/components/DetailPane.tsx) - the list and detail panes: keeps the selection in the URL and becomes a slide-over below 1024 px.
- [styles/tokens.css](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/blob/main/styles/tokens.css) - the design tokens (colours, fonts, shadows) for the light and dark themes.
- [screens/RecommenderScreen.tsx](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/blob/main/screens/RecommenderScreen.tsx) - the Search page rebuilt for the new layout: import, search, "Title matches only", "Reorder with AI", results and details.
- [.github/workflows/ci.yml](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/blob/main/.github/workflows/ci.yml) - the CI workflow: type check and AI-off build that refuses experimental code, unit tests, Firestore rules tests and AI proxy tests.
- [experimental/sql-insights/InsightsScreen.tsx](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/blob/main/experimental/sql-insights/InsightsScreen.tsx) - the experimental Insights page (not on the hosted site), ported to the new layout: charts and a read-only SQL editor over your own connections.
- [lib/incompleteRows.ts](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/blob/main/lib/incompleteRows.ts) - which connections count as having no job title, shared by Home, Search and Connections.
- [screens/ProfileScreen.tsx](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/blob/main/screens/ProfileScreen.tsx) - the Profile page with the new Account panel.
- [compose.yaml](https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform/blob/main/compose.yaml) - Docker Compose for local development: the AI proxy in mock mode and the Firebase emulators, ports on 127.0.0.1 only.

## Retrospective Summary

Here's what went well:

- The client chose a UI direction on Nov 10, and it was live on every page on Nov 18, with the live checks
  passing after the deploy and 0 console errors.
- CI now runs on every push and pull request, and in a local run its rules job caught a deliberately broken
  security rule.
- Experimental work (the Insights page, Docker, the reorder measurement) was merged or kept on branches without
  reaching the hosted site.
- We re-checked our own numbers before the showcase and corrected the search speed we had been quoting.
- Two independent reviewers per build found real problems before commit, such as the Docker setup passing an
  API key through by default.
- Every issue on the board was resolved or closed with a reason before the end of the sprint.

Here's what we'd like to improve:

- The redesign was one large change (42 files) instead of one issue per page, so the board does not show its
  progress page by page.
- As in Sprint 5, issues for finished work (the redesign and Docker) were filed after the work was done.
- No response-time targets were agreed with the client, so we cannot say whether our measured times meet them.
- There is still no formal concurrent-load test.
- Older issues (#8, #12, #28, #29) waited until the last days of the sprint to be resolved.

Here are changes we recommend for a team that continues the project:

- Open one issue per page or task before starting work, and close it when the work is merged.
- Agree response-time targets with the client, then add a concurrent-load test of search and chat.
- Run the Gemini reorder measurement on a day with no demo, and use the result to decide whether "Reorder with
  AI" is worth its free-tier quota.
- Before reopening AI profile enrichment (#52), read the reasons in its closing comment and in
  `documentation/research/PROFILE_ENHANCEMENT.md`.
- Write a description for every issue when it is opened, so its scope is clear.
