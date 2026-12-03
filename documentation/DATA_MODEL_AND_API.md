# Data model and API reference

Reference for developers: what the app stores in Cloud Firestore and in the browser, who may read and write each
piece, the HTTP API of the AI proxy, and the environment variables. For how the parts fit together, read
[ARCHITECTURE.md](ARCHITECTURE.md) first.

Sources of truth: [`firestore.rules`](../firestore.rules) for access, the modules named in each section for the
fields, [server/README.md](../server/README.md) and [worker/README.md](../worker/README.md) for every detail of
the proxy. When this document and the code disagree, the code wins.

## 1. Firestore at a glance

The browser reads and writes Firestore directly with the Firebase Web SDK; there is no server in between, so
`firestore.rules` is the only guard. `uid` is the Firebase Authentication user id.

| Path | Purpose | Written by (code) | Client access (rules) |
|---|---|---|---|
| `users/{uid}` | Profile fields and the owner's network context | `screens/ProfileScreen.tsx`, `saveNetworkContext` in `lib/connectionsStore.ts` | Owner only: read and write, no field checks |
| `users/{uid}/connections/{autoId}` | One document per imported connection | `saveConnections` in `lib/connectionsStore.ts` | Owner only: read and write, no field checks |
| `users/{uid}/rankingFeedback/{queryKey}_{candidateId}` | The user's latest vote per search and person | `recordRankingFeedback` in `lib/telemetry.ts` | Owner: read, create, update (strict fields); no delete |
| `ranking_telemetry/{autoId}` | Append-only log of votes | `recordRankingFeedback` in `lib/telemetry.ts` | Any signed-in user may create their own entries (strict fields); nobody may read, update or delete |
| `users/{uid}/savedSearches/{autoId}` | Saved searches | `saveSearch` in `lib/savedItems.ts` | Owner: read, create (strict fields), delete; no update |
| `users/{uid}/favorites/{candidateId}` | Saved people ("Save" star) | `addFavorite` in `lib/savedItems.ts` | Owner: read, create (strict fields), delete; no update |
| `graph_members/{uid}` | Opt-in flag and display name for the shared graph | `joinGraph` / `leaveGraph` in `lib/networkGraph.ts` | Get: the member, or any member who opted in; never listed; the member creates, updates, deletes |
| `graph_people/{personKey}` | Which opted-in members have this person | `syncNetworkGraph`, `joinGraph`, `leaveGraph` in `lib/networkGraph.ts` | Read only by members on the node; add or remove only your own uid; never deleted |
| anything else | | | Denied (`match /{document=**}` allows nothing) |

Timestamps written with `serverTimestamp()` are Firestore timestamps. For the collections in sections 2.3 to 2.8
the rules require `updatedAt`, `timestamp`, `createdAt` and `savedAt` to equal `request.time`, so clients cannot
back-date them.

## 2. Collections and documents

### 2.1 `users/{uid}`: profile and network context

| Field | Type | Written by | Notes |
|---|---|---|---|
| `displayName` | string | Profile page | Also used for the shared graph's display name and the sidebar. |
| `photoURL` | string | Profile page | Picture URL (validated as a URL in the page). |
| `jobTitle` | string | Profile page | Also loaded into the shell's profile (`useShell().profile`). |
| `dob` | string | Profile page | From a date input; the page refuses a future date. |
| `bio` | string | Profile page | At most 500 characters (page check). |
| `gender` | string | Profile page | From a select. |
| `pronouns` | string | Profile page | |
| `updatedAt` | timestamp | Profile page | The client's current time (not a server timestamp). |
| `networkContext` | map or null | `saveNetworkContext` | See below. `null` means "this account has no context". |

The Profile page saves with `setDoc(..., { merge: true })`, and `saveNetworkContext` writes only the
`networkContext` field (`mergeFields: ['networkContext']`), so neither overwrites the other. Registration does
not create this document; the first Profile save or the first confirmed import does. `loadNetworkContext`
returns null when the document or field is missing or malformed (validated by `toNetworkContext` in
`lib/connectionFields.ts`).

**`networkContext`** (type `NetworkContext` in `lib/connectionFields.ts`), built from the owner files of a
LinkedIn export zip. Every key is always present; lists are de-duplicated (case-insensitive) and capped.

| Key | Type | Source file in the export | Cap |
|---|---|---|---|
| `name` | string or null | `Profile.csv` (First Name + Last Name) | |
| `headline`, `industry` | string or null | `Profile.csv` | |
| `positions` | list of `{ company: string, title: string, current: boolean }` | `Positions.csv` (`current` = no end date) | 30 |
| `schools` | list of strings | `Education.csv` | 10 |
| `skills` | list of strings | `Skills.csv` | 50 |
| `followedCompanies` | list of strings | `Company Follows.csv` | 200 |
| `appliedCompanies`, `appliedTitles` | lists of strings | `Job Applications.csv` and `Saved Jobs.csv` | 100 each |
| `dreamCompanies`, `desiredTitles` | lists of strings | `Job Seeker Preferences.csv` | 50 each |
| `source` | `{ fileName: string, importedAt: string }` | The zip's file name; ISO time of the import | |

Rules: `allow read, write` when `request.auth.uid == userId`. There is no field validation.

### 2.2 `users/{uid}/connections/{autoId}`

One document per connection (type `ConnectionDoc` in `lib/connectionsStore.ts`). Document ids are random and
change on every save, because `saveConnections` **replaces** the whole collection (deletes every document, then
writes the new rows in batches of 400). Missing values are stored as `null`, never left out or `undefined`;
`loadConnections` turns any missing or wrongly typed field into `null` (older documents lack the enrichment
fields).

| Field | Type | From | Notes |
|---|---|---|---|
| `firstName`, `lastName`, `fullName` | string or null | `Connections.csv` | `fullName` is built from first + last when the file has none. |
| `company`, `position` | string or null | `Connections.csv` | Read through the header synonyms in `lib/connectionFields.ts`. |
| `email` | string or null | `Email Address` column | Null when the cell is empty. |
| `url` | string or null | `URL` column | The LinkedIn profile URL as exported. |
| `connectedOnRaw` | string or null | `Connected On` column | The raw text, e.g. `04 May 2026` in the synthetic test exports. |
| `connectedOn` | string or null | parsed | `YYYY-MM-DD`. |
| `messageCount` | number or null | `messages.csv` | Messages with this person (threads with more than 5 other people are ignored; drafts and spam are skipped). |
| `messagesSent`, `messagesReceived` | number or null | `messages.csv` | Messages sent to / received from them in one-to-one threads only; both above 0 means two-way. |
| `firstMessagedAt`, `lastMessagedAt` | string or null | `messages.csv` | `YYYY-MM-DD`. |
| `invitation` | `'incoming'`, `'outgoing'` or null | `Invitations.csv` | |
| `invitedAt` | string or null | `Invitations.csv` | `YYYY-MM-DD`. |
| `note` | string or null | `Notes.csv` | The user's own note, whitespace collapsed, at most 500 characters. |
| `endorsementCount` | number or null | `Endorsement_Received_Info.csv` | Accepted endorsements only. |
| `recommendedYou` | boolean or null | `Recommendations_Received.csv` | Visible recommendations only; the text is never kept. |

The enrichment fields (from `connectedOn` down) are normally null for CSV and JSON imports. `docToRow` turns a document
back into a row with LinkedIn's header names (`First Name`, `Last Name`, `Full Name`, `Company`, `Position`,
`Email Address`, `URL`, `Connected On`, plus `Connected On (ISO)`, `Messages`, `Messages Sent`,
`Messages Received`, `Last Messaged`, `First Messaged`, `Invitation`, `Invited At`, `Note`, `Endorsements`,
`Recommended You` when set), so loaded rows rank exactly like imported ones.

Rules: `allow read, write` for the owner. No field validation. The shell also runs a count query
(`getCountFromServer`) on this collection.

### 2.3 `users/{uid}/rankingFeedback/{queryKey}_{candidateId}`

| Field | Type | Rule check |
|---|---|---|
| `candidateId` | string | 64 lowercase hex characters |
| `queryKey` | string | 64 lowercase hex characters |
| `feedback` | string | `'relevant'` or `'irrelevant'` |
| `updatedAt` | timestamp | `== request.time` |

Rules: owner may read, create and update; no other fields allowed; the document id must equal
`queryKey + '_' + candidateId`. There is no delete rule, so a vote can only be switched, never removed.
The Search page reads votes with one query per search: `where('queryKey', '==', <key>)`.

### 2.4 `ranking_telemetry/{autoId}`

| Field | Type | Rule check |
|---|---|---|
| `userId` | string | must equal the caller's uid |
| `candidateId` | string | 64 lowercase hex characters |
| `queryText` | string | at most 500 characters (the raw query, trimmed) |
| `feedback` | string | `'relevant'` or `'irrelevant'` |
| `timestamp` | timestamp | `== request.time` |

Rules: create only; no client can read, update or delete. Written in the same batch as the `rankingFeedback`
document. Nothing in the app reads it; only someone with administrator access to the Firebase project (for
example in the Firebase console) can.

### 2.5 `users/{uid}/savedSearches/{autoId}`

| Field | Type | Rule check |
|---|---|---|
| `title` | string | 1 to 80 characters |
| `criteria` | string | 1 to 500 characters |
| `strictTitleOnly` | boolean | the "Title matches only" setting |
| `createdAt` | timestamp | `== request.time` |

Rules: owner may read, create and delete; exactly these four fields; no update. The client also refuses more
than 50 saved searches per user (`SAVED_SEARCH_LIMIT`); the rules do not count.

### 2.6 `users/{uid}/favorites/{candidateId}`

| Field | Type | Rule check |
|---|---|---|
| `name` | string | at most 200 characters |
| `position` | string | at most 300 characters |
| `company` | string | at most 200 characters |
| `url` | string | at most 500 characters |
| `savedAt` | timestamp | `== request.time` |

Rules: owner may read, create and delete; the document id must be 64 lowercase hex characters; exactly these
five fields; no update (saving an already saved person is treated as success by `addFavorite`).

### 2.7 `graph_members/{uid}`

| Field | Type | Rule check |
|---|---|---|
| `displayName` | string | 1 to 80 characters; the profile name, else the sign-in name, else "A member"; never the email |
| `updatedAt` | timestamp | `== request.time` |

The document's existence means "this user shares their connections". Rules: `get` by the member themselves or
by any signed-in user who has their own `graph_members` document; `list` never; create and update only by the
member, with exactly these two fields; delete by the member.

### 2.8 `graph_people/{personKey}`

| Field | Type | Notes |
|---|---|---|
| `members` | list of uids | Every opted-in member who has this person among their connections. |
| `updatedAt` | timestamp | `== request.time` on every write. |

No names or other person data are stored. Rules:

- **Read** (`get` and `list`): only when the caller's uid is in `members`. The app's query
  `where('members', 'array-contains', uid)` satisfies this.
- **Create**: the id must be 64 lowercase hex characters, the fields exactly `members` and `updatedAt`,
  `members == [caller's uid]`, and the caller must have a `graph_members` document after the write.
- **Update**: only `members` and `updatedAt` may change; at most 10,000 members; the only uid added or removed is
  the caller's own; the caller must be on the node before or after; adding yourself needs your
  `graph_members` document. Removing yourself is allowed even without it.
- **Delete**: never. A node whose last member left stays, readable by nobody.

The client adds itself with `set({ members: arrayUnion(uid), updatedAt }, { merge: true })` and removes itself
with `update({ members: arrayRemove(uid), updatedAt })`, in batches of 400. It shares at most 5,000 keys per
user (`MAX_GRAPH_KEYS`, client-side only).

Known limitation: because any member may add their own uid to an existing node, a member who already knows a
profile URL can compute its key, join that node and see which members have that person. The Network page states
this.

## 3. Ids and hashes

All hashes are SHA-256, written as 64 lowercase hex characters, computed in the browser (`crypto.subtle`).

| Id | Input to the hash | Code | Used for |
|---|---|---|---|
| Normalized profile URL (not hashed) | `linkedin.com/in/<slug>`: lower case, without scheme, `www.` or a two-letter locale subdomain, query, fragment, trailing slash or extra path; the slug URL-decoded. Null for anything that is not a `/in/` profile URL. | `normalizeProfileUrl` in `lib/linkedinExport.ts` | Input to the ids below; also joins export files to connections. |
| `candidateId` | `url:` + the normalized profile URL (or, for a URL that does not normalize, the URL lower-cased without trailing slashes); without any URL: `nc:` + name + `\|` + company, lower case | `candidateIdFor` in `lib/telemetry.ts` | Votes, telemetry, saved people. |
| legacy candidate id | `url:` + the URL lower-cased without trailing slashes; else the same `nc:` form | `legacyCandidateIdFor` | Read only, so votes saved before URL normalization still apply. |
| `queryKey` | `q:` + the query trimmed, lower-cased, with runs of whitespace collapsed | `queryKeyFor` in `lib/telemetry.ts` | Votes apply per search. |
| `personKey` | `url:` + the normalized profile URL; rows without one get no key and are not shared | `personKeyFor` in `lib/networkGraph.ts` | Shared graph nodes. |

For a connection with a valid profile URL, `candidateId` and `personKey` are the same value.

Person ids in page URLs (`?person=`) are a separate scheme for links only: the normalized profile URL, else a
short hash of name, title and company (`personIds` in `lib/presentation.ts`).

## 4. Indexes

[`firestore.indexes.json`](../firestore.indexes.json) defines no composite indexes and no field overrides. Every
query the app runs is a whole-collection read, a count, a single-document read, or a single-field filter
(`rankingFeedback` by `queryKey ==`, `graph_people` by `members array-contains`), which Firestore's automatic
single-field indexes serve. A new query that filters or sorts on more than one field will need an entry in that
file.

Deploy rules and indexes together with `firebase deploy --only firestore` (see [RUNBOOK.md](RUNBOOK.md)), and run
the rules tests in `tests/rules/` after any rules change.

## 5. Browser storage

| Storage | Key | Value | Written by | Cleared |
|---|---|---|---|---|
| sessionStorage | `network_connections_compact_v1` (`SESSION_KEY`) | JSON array of `CompactConnection` (below) | Search page on confirm and on loading the account; Assistant after a Firestore load | Sign-out, "Clear loaded data", password reset of the signed-in account |
| sessionStorage | `network_context_v1` (`CONTEXT_SESSION_KEY`) | JSON `NetworkContext`, or the text `null` meaning "no context" | Same as above; left absent when the context read failed, so the Assistant retries | Same as above |
| localStorage | `ncrp_theme_v1` | `light`, `dark` or `system`; `system` or absent = match the device | `lib/theme.ts` (read before first paint by `index.html`) | Never (choosing "Theme: system" stores `system`) |
| localStorage | `ncrp_meaning_search_v1` | `on`, or absent | `components/SemanticSearchToggle.tsx` | Turning meaning-based search off |
| Cache API | managed by transformers.js | The embedding model files and the ONNX Runtime WebAssembly | `lib/semantic/embed.worker.ts` | By the browser |

Both key constants are exported from `lib/connectionFields.ts` (and re-exported by `lib/connectionsStore.ts`);
import them instead of retyping the strings. Every storage access is wrapped in `try`/`catch`, because storage can
be blocked.

**`CompactConnection`** (`lib/connectionsStore.ts`): `name`, `position`, `company` (strings), and when known
`email`, `url`, `connectedOn` (the raw text), `connectedOnIso` (`YYYY-MM-DD`), `messageCount`, `messagesSent`,
`messagesReceived`, `lastMessagedAt`, `firstMessagedAt`, `invitation`, `invitedAt`, `note`, `endorsementCount`,
`recommendedYou`.

**Kept in memory only** (lost on reload): the Search page's last search (`lib/searchSession.ts`), Assistant
conversations (`lib/assistantSession.ts`), embedding vectors (`lib/semantic/store.ts`) and the AI availability
answer per user (`lib/proxyClient.ts`).

**Window events** used as an in-page contract: `ncrp-sign-out` (fired by `signOutOfAccount`; per-visit caches
reset), `ncrp-dataset-changed` (fired by `datasetChanged()`; the saved search state and the command bar's people
cache reset), `ncrp-profile-updated` (fired after a Profile save; the shell reloads the name and picture).

## 6. AI proxy HTTP API

There are two implementations of one contract: the Node proxy in `server/index.js` (local development, and the
`proxy` container in `compose.yaml`) and the Cloudflare Worker in `worker/src/` (the hosted site). The frontend
talks to whichever `VITE_AI_PROXY_URL` names, through `proxyFetch()` in `lib/proxyClient.ts`. Full details:
[server/README.md](../server/README.md) and, for the differences, [worker/README.md](../worker/README.md).

### 6.1 Authentication

Every route except `GET /health` and `OPTIONS` needs the header `Authorization: Bearer <Firebase ID token>`.
`proxyFetch()` adds it for the signed-in user. Both proxies verify the token with `jose` against Google's public
keys for Firebase ID tokens (RS256, issuer `https://securetoken.google.com/<project id>`, audience
`<project id>`, a non-empty `sub`); `email_verified` is not required. The project id comes from
`FIREBASE_PROJECT_ID` (the Node proxy falls back to `VITE_FIREBASE_PROJECT_ID`).

### 6.2 Request handling order

| Step | Node proxy (`server/`) | Worker (`worker/`) |
|---|---|---|
| 1 | CORS: an allowed `Origin` gets `Access-Control-Allow-Origin`; no `Origin` passes | same |
| 2 | `OPTIONS`: 403 for a disallowed origin, else 204 | same |
| 3 | `GET /health` (public) | same, plus `access` in the body |
| 4 | | Access switch `off`: 503 "AI features are switched off right now." |
| 5 | Token check (401) | same |
| 6 | Rate limit, charged before the body is read; unknown paths are charged too | Unknown route: 404, not charged |
| 7 | Route; unknown path: 404 (plain text `Not found`) | `GET /access` (not charged); then the access rules (allowlist, region: 403); `/models` (allowlisted only, not charged); then the rate limits (charged before the body is read) and the route |

### 6.3 Routes

| Route | Body | Response | Used by |
|---|---|---|---|
| `POST /gemini/rerank` | `{ criteria: string, candidates: Candidate[], context?: string }` | `{ recommendations: [{ id, reason }], debug? }` | "Reorder with AI" on the Search page; Assistant fallback |
| `POST /gemini/chat` | `{ query: string, messages?: [{ role, text }], candidates: Candidate[], context?: string }` | `{ answer: string, recommendations: [{ id, reason }], debug? }` | Assistant |
| `GET /health` | none, no token | `{ ok, model, keyLoaded, fallbackModel, mock, authConfigured, hint }`, plus `access` on the Worker | `useAiAvailability()` |
| `GET /access` (Worker only) | none, token required | `{ allowed: true }` or `{ allowed: false, error: string }` | `useAiAvailability()` |
| `GET /models` | none, token required | `{ currentModel, note, generateContentModels: [{ name, envValue, displayName, supportedGenerationMethods }] }` | Developers choosing `GEMINI_MODEL` (Worker: allowlisted accounts only) |

`Candidate` = `{ id, name, position?, company?, relationship? }`. Other fields are accepted and ignored: the app
also sends `email`, `url` and `connectedOn`, but only `id`, `name`, `position`, `company` and `relationship` reach
the Gemini prompt. Rules both proxies apply:

- `criteria` / `query` are trimmed; empty is a 400. `candidates` must be a non-empty array; entries that are not
  objects or have no usable `id` (non-empty string or finite number) are dropped first.
- `relationship` (per candidate) and `context` (per request) must be strings; whitespace is collapsed, `|`
  becomes `/`, and they are cut to 200 and 600 characters. Blank values are dropped.
- Use ids `c0`, `c1`, …: the prompts and the loose-text extractor expect that form. The app regenerates them per
  request.
- `recommendations` contains only ids that were sent, without duplicates, at most 10, each with a reason
  (a missing one becomes `Recommended by AI.`).
- `messages`: only the last 8 are used; `role: "assistant"` is labelled as the AI, anything else as the user.
- `debug` appears only when the proxy could not use the model's reply (rerank then returns the first 10
  candidates in the order sent with a fallback reason; chat returns the raw model text as `answer`).
- Keep both response shapes stable: the Search page, the Assistant and both proxies depend on them.

### 6.4 Errors

Errors are JSON `{ "error": string }`, except 404, which is the plain text `Not found`.

| Status | Node proxy | Worker |
|---|---|---|
| 400 | Malformed JSON, missing criteria / query / candidates, no valid candidates | same |
| 401 | Missing, malformed or invalid token | same |
| 403 | Preflight from a disallowed origin | also: account not allowlisted (in `allowlist` mode), blocked or unknown region (in `public` mode), `/models` for a non-allowlisted account |
| 404 | Any other method or path (after the token check) | same, before anything is charged |
| 413 | Body over 2 MB | Body over 256 KB |
| 429 | Per-user limit per minute or per UTC day, with `Retry-After` | Per-user per minute, per-user per Pacific day, per network address per day, or the shared daily cap, with `Retry-After` |
| 500 | Unexpected error (for example no `GEMINI_API_KEY`) | same, with a generic message for accounts that are not allowlisted |
| 502 | Gemini failed after retries and the fallback model | same, generic message for accounts that are not allowlisted |
| 503 | Gemini's daily quota used up (on the fallback model too, when one is configured); proxy auth not configured | also: access switch `off`; the shared daily cap ran out in the middle of a chat request |

The app shows the proxy's `error` text to the user (`proxyErrorMessage()` in `lib/proxyClient.ts`), so the
Worker's limit, region and access messages are written for end users.

### 6.5 Limits

| Limit | Node proxy | Worker |
|---|---|---|
| Request body | 2 MB | 256 KB |
| Candidates read / put into the prompt | all / first 120 | first 500 / first 120 |
| Field lengths | `relationship` 200, `context` 600 | also criteria, query and each chat message 1,000; name, title and company 200 |
| Recommendations returned | 10 | 10 |
| Chat history used | last 8 messages | last 8 messages |
| Per-user rate limit | `AI_RATE_LIMIT_PER_MIN` per sliding minute, `AI_RATE_LIMIT_PER_DAY` per UTC day; in memory | Same names per Pacific day (allowlisted accounts exempt from the daily one), plus `AI_RATE_LIMIT_PER_IP_DAY`, `AI_GLOBAL_DAILY_CAP` (counts every Gemini call) and `AI_DEMO_RESERVE`; stored in a Durable Object |
| Gemini call | 3 attempts per model, 40 s each, then the fallback model once | same |

Current values: see the defaults in [server/README.md](../server/README.md) and `[vars]` in
[`worker/wrangler.toml`](../worker/wrangler.toml).

### 6.6 Worker-only: the access switch

The secret `AI_ACCESS` decides who may use AI on the hosted Worker, without rebuilding the website:

| Value | Effect |
|---|---|
| `off` (also a missing or unknown value) | Every AI route answers 503 before the token check; `/health` reports `access: "off"`, and the website shows its AI-off notice. |
| `allowlist` | Only uids listed in the secret `AI_ALLOWED_UIDS`; everyone else gets 403. |
| `public` | Any signed-in user, within the limits; visitors from the countries in `AI_BLOCKED_COUNTRIES` (EEA, Switzerland, UK) or from an unknown country get 403. |

The website reads `/health` once per page load per user and, for `allowlist` or `public`, asks `GET /access`
whether this account may use AI, so it can disable the AI controls with a reason instead of failing on a click.
On 2026-12-02 the live Worker reported `access: allowlist`.

### 6.7 Mock mode

With `GEMINI_MOCK=1` both proxies make no Gemini call: rerank returns the first two candidate ids in the prompt
with the reason `mock`, and chat does the same with the answer `Mock answer.`. The token check and rate limits
still apply. Used by the tests, the Docker `proxy` service and local demos.

## 7. Environment variables

Names and purpose only. Never commit values: `.env`, `.env.local` and `worker/.dev.vars` are gitignored, and
[`.env.example`](../.env.example) lists the frontend and Node proxy variables with comments.

### 7.1 Frontend (read by Vite at build time)

Treat every `VITE_` variable as public: Vite exposes them to the browser code, which ships in the bundle.
`vite.config.ts` loads only `VITE_` variables, so nothing else can leak into the bundle.

| Variable | Read by | Purpose |
|---|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | `firebase.ts` | Firebase web app config. The page logs an error when the API key or project id is missing. |
| `VITE_FIREBASE_MEASUREMENT_ID` | `firebase.ts` | Optional; Analytics is not loaded. |
| `VITE_AI_PROXY_URL` | `lib/proxyClient.ts`, `vite.config.ts` | Base URL of the AI proxy, or `off` to build with AI switched off. A dev server falls back to `http://localhost:8787` when it is unset; a production build refuses an empty or localhost value. |
| `VITE_EXPERIMENTAL` | `App.tsx`, `components/AppShell.tsx`, `vite.config.ts` | `on` adds the experimental Insights page. A production build refuses it when it comes from an env file. |
| `VITE_FIREBASE_EMULATOR`, `VITE_FIREBASE_EMULATOR_AUTH`, `VITE_FIREBASE_EMULATOR_FIRESTORE` | `firebase.ts`, `vite.config.ts` | Dev only: `on` points Auth and Firestore at local emulators (host:port in the other two). A production build refuses it. |

### 7.2 Node AI proxy (`server/`)

Read from the shell, then `.env.local`, then `.env` at the repository root (a value already set wins).

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Gemini API key (secret). |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Primary model and the model tried once when the primary fails. |
| `GEMINI_THINKING_BUDGET` | Thinking budget for models that accept it (keep it at the default; see server/README.md). |
| `AI_PROXY_PORT` | Listening port. |
| `FIREBASE_PROJECT_ID` | Project whose ID tokens are accepted; falls back to `VITE_FIREBASE_PROJECT_ID`. |
| `AI_PROXY_ALLOWED_ORIGINS` | Comma-separated CORS allowlist. |
| `AI_RATE_LIMIT_PER_MIN`, `AI_RATE_LIMIT_PER_DAY` | Per-user limits. |
| `GEMINI_MOCK` | Tests only, set in the shell: canned replies, no Gemini call. |
| `NODE_ENV`, `AI_PROXY_TEST_JWKS` | Tests only: a test signing key, honored only when `NODE_ENV=test`. Never set them on a proxy real users call. |

### 7.3 Cloudflare Worker (`worker/`)

| Kind | Names |
|---|---|
| `[vars]` in `worker/wrangler.toml` | `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `FIREBASE_PROJECT_ID`, `AI_PROXY_ALLOWED_ORIGINS`, `AI_RATE_LIMIT_PER_MIN`, `AI_RATE_LIMIT_PER_DAY`, `AI_RATE_LIMIT_PER_IP_DAY`, `AI_GLOBAL_DAILY_CAP`, `AI_DEMO_RESERVE`, `AI_BLOCKED_COUNTRIES`; optional `GEMINI_THINKING_BUDGET` |
| Secrets (`npx wrangler secret put <NAME>`) | `GEMINI_API_KEY`, `AI_ACCESS`, `AI_ALLOWED_UIDS` |
| Test-only, in the local `.dev.vars`, never on the deployed Worker | `GEMINI_MOCK`, `ALLOW_TEST_COUNTRY` |
| Binding | `LIMITER` (the `RateLimiter` Durable Object) |
| Local runs on older Linux | `MINIFLARE_WORKERD_PATH` (a `workerd` wrapper; see worker/README.md) |

### 7.4 Tests and Docker

| Variable | Used by | Purpose |
|---|---|---|
| `NCRP_TEST_EMAIL`, `NCRP_TEST_PASSWORD` | `worker/test/` | Sign-in of the shared Firebase test account the Worker tests use for real ID tokens. |
| `NCRP_PROXY_PORT`, `NCRP_PROXY_ALLOWED_ORIGINS`, `NCRP_AUTH_EMULATOR_PORT`, `NCRP_FIRESTORE_EMULATOR_PORT` | `compose.yaml` | Host ports and CORS list of the local containers. |
| `NCRP_PROXY_GEMINI_API_KEY`, `NCRP_PROXY_GEMINI_MODEL` | `docker/compose.real.yaml` | Only for the deliberate real-Gemini override; the base compose file never passes a key. |

CI (`.github/workflows/ci.yml`) sets only `VITE_AI_PROXY_URL=off` for its build and uses no secrets.
