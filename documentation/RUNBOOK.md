# Setup and deployment runbook

This runbook lets a new developer stand up the Network Connection Recommendation Platform from scratch: first on
their own machine, then as a production deployment in their own Firebase project and Cloudflare account. It ends
with post-deploy checks, the free-tier limits the project runs under, a hand-over checklist and troubleshooting for
the error messages the code actually prints.

Related references: [README.md](../README.md) (overview and quick start), [server/README.md](../server/README.md)
(the Node AI proxy), [worker/README.md](../worker/README.md) (the Cloudflare Worker AI proxy),
[docker/README.md](../docker/README.md) (containers for local development),
[functions/README.md](../functions/README.md) (an unused Cloud Functions copy of the proxy),
[testdata/README.md](../testdata/README.md) (sample data), [ARCHITECTURE.md](ARCHITECTURE.md) and
[DATA_MODEL_AND_API.md](DATA_MODEL_AND_API.md).

## 1. How the pieces fit

```mermaid
flowchart LR
  B["Browser: React app<br/>(built by Vite)"] -->|"sign-in"| A["Firebase Authentication"]
  B -->|"read/write own data<br/>(firestore.rules)"| F["Cloud Firestore"]
  H["Firebase Hosting<br/>serves dist/"] --> B
  B -->|"AI requests with a Firebase ID token<br/>(VITE_AI_PROXY_URL)"| P["AI proxy<br/>server/ (local) or worker/ (production)"]
  P -->|"API key stays here"| G["Google Gemini API"]
  B -.->|"meaning-based search, only when turned on"| M["huggingface.co (model)<br/>cdn.jsdelivr.net (runtime)"]
```

| Piece | Folder or file | Local development | Production |
|---|---|---|---|
| Web app | repository root (`index.tsx`, `App.tsx`, `screens/`, `components/`, `lib/`, `styles/`) | `npm run dev` on port 3000 | `npm run build` -> `dist/` -> Firebase Hosting |
| Sign-in and data | `firebase.ts`, `firestore.rules`, `firestore.indexes.json` | a real Firebase project, or the Auth and Firestore emulators in Docker | Firebase Authentication and Cloud Firestore |
| AI proxy | `server/` (Node) and `worker/` (Cloudflare Worker, same routes) | `server/` on port 8787, or `worker/` on port 8788 | `worker/` on Cloudflare Workers Free |
| Hosting config | `firebase.json`, `.firebaserc` | not used | `firebase deploy --only hosting` / `--only firestore` |

`firebase.json` also names a `functions` target (`functions/`). That code is unused and needs the paid Blaze plan
to deploy, so **every `firebase deploy` in this runbook carries `--only`** (see
[functions/README.md](../functions/README.md)).

## 2. Prerequisites

| Tool | Version | Needed for | Where the version comes from |
|---|---|---|---|
| Git | any recent | cloning | - |
| Node.js and npm | **Node 24** | everything | `.github/workflows/ci.yml` runs every job on Node 24 ("the testdata tests rely on its built-in TypeScript type stripping"); the Docker images use `node:24.23.0`. Verified locally on Node 24.13.1 with npm 11.8.0. `wrangler` 4.151.0 itself requires Node 22 or newer (`worker/package-lock.json`). |
| Java runtime | **21** | Firestore rules tests and emulators outside Docker | `ci.yml` installs Temurin 21 for the rules job; `docker/emulators/Dockerfile` copies a Temurin 21 JRE |
| Firebase CLI (`firebase-tools`) | **15.9.1** | deploying Hosting and Firestore rules | pinned in `tests/rules/package.json` and `docker/emulators/Dockerfile`; install with `npm install -g firebase-tools@15.9.1` |
| Docker with Compose (`docker compose`) | not pinned | optional: proxy and emulators in containers | `compose.yaml`, [docker/README.md](../docker/README.md) |
| Wrangler | 4.151.0 (installed by `npm ci` in `worker/`, run with `npx wrangler`) | the Cloudflare Worker | `worker/package.json` |
| glibc | 2.35 or newer | running the Worker locally (`workerd`) | [worker/README.md](../worker/README.md), "Older Linux" |

Accounts (all free plans):

- A **Firebase project** on the free Spark plan (Authentication, Cloud Firestore, Hosting).
- A **Gemini API key** from Google AI Studio, only for the AI features ("Reorder with AI" and the Assistant).
  Everything else works without one, and the mock mode below needs none.
- A **Cloudflare account**, only to deploy the production AI proxy. Running the Worker locally needs no account.

## 3. Local setup

### 3.1 Clone and install

```bash
git clone https://github.com/Tz-Ray/421-Network-Connection-Recommendation-Platform.git
cd 421-Network-Connection-Recommendation-Platform
npm ci                        # frontend dependencies (package-lock.json)
npm ci --prefix functions     # only for the type check: tsconfig.json has no "include", so tsc also reads functions/src
npx tsc --noEmit              # type check; prints nothing when it passes
```

Without the second line, `npx tsc --noEmit` fails in a fresh clone with
`functions/src/index.ts: Cannot find module 'firebase-functions/v2/https'` (checked from a fresh clone on
2026-12-02). npm prints an `EBADENGINE` warning for `functions/` (it asks for Node 20); the install still succeeds.

### 3.2 Environment file

```bash
cp .env.example .env.local    # gitignored; never commit it
```

Fill in `.env.local`. Every variable is described in [.env.example](../.env.example); the values come from these
places:

| Variable | Where the value comes from | Read by |
|---|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | Firebase console > Project settings > General > Your apps > your Web app > SDK setup and configuration: the `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId` and `appId` fields of `firebaseConfig`. If the project has no Web app yet, add one there first. | `firebase.ts` (ships in the browser bundle) |
| `VITE_FIREBASE_MEASUREMENT_ID` | optional, same place (`measurementId`); the app does not load Analytics | `firebase.ts` |
| `VITE_AI_PROXY_URL` | `http://localhost:8787` for local development (already in `.env.example`); a production build overrides it in the shell | `lib/proxyClient.ts`, `vite.config.ts` |
| `GEMINI_API_KEY` | Google AI Studio > API keys. Leave it empty to use mock mode. | `server/index.js` only |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_THINKING_BUDGET` | model names; `.env.example` suggests `gemini-2.5-flash` and `gemini-3.5-flash-lite` | `server/index.js` only |
| `AI_PROXY_PORT`, `FIREBASE_PROJECT_ID`, `AI_PROXY_ALLOWED_ORIGINS`, `AI_RATE_LIMIT_PER_MIN`, `AI_RATE_LIMIT_PER_DAY` | optional proxy settings with working defaults ([server/README.md](../server/README.md), "Configuration") | `server/index.js` only |
| `NCRP_TEST_EMAIL`, `NCRP_TEST_PASSWORD` | the sign-in of a Firebase test account, only for the Worker tests (section 4) | `worker/test/` only |

Never give a server-only variable a `VITE_` prefix: Vite puts every `VITE_*` value into the browser bundle, and
`vite.config.ts` deliberately loads only `VITE_*` variables. Restart `npm run dev` after changing any `VITE_*` value.

Dev-only switches (never in a production build; `vite.config.ts` refuses the first two when they come from an env
file): `VITE_EXPERIMENTAL=on` (the experimental Insights page), `VITE_FIREBASE_EMULATOR=on` (use the local
emulators), and `VITE_FIREBASE_EMULATOR_AUTH` / `VITE_FIREBASE_EMULATOR_FIRESTORE` (emulator addresses; defaults
`127.0.0.1:9199` and `127.0.0.1:8190`).

### 3.3 Firebase project settings the app needs

In the Firebase console of the project named by `VITE_FIREBASE_PROJECT_ID`:

1. **Authentication > Sign-in method:** enable **Email/Password** and **Google** (the Login and Register screens
   offer both; Google uses a popup).
2. **Authentication > Settings > Authorized domains:** `localhost` is allowed by default. Add every other domain
   you serve the app from, or Google sign-in fails.
3. **Firestore Database:** create the database, then deploy this repository's rules (section 5.3).

### 3.4 Run the app

```bash
npm run dev                   # Vite dev server on http://localhost:3000 (listens on 0.0.0.0)
```

Sign up at `http://localhost:3000/#/register` (the app uses hash routes), then import a sample export from
`testdata/` (section 6).

To try the experimental Insights page: `VITE_EXPERIMENTAL=on npm run dev` (experimental, never deployed).

### 3.5 Run the AI proxy locally

The AI features call the proxy named by `VITE_AI_PROXY_URL` with the signed-in user's Firebase ID token. Locally
use the Node proxy in `server/`.

**Mock mode (no Gemini key, no quota used):**

```bash
cd server
npm ci
GEMINI_MOCK=1 npm run dev     # node index.js on http://localhost:8787
curl localhost:8787/health    # "mock": true
```

In mock mode "Reorder with AI" returns the first two candidates with the reason `mock`, and the Assistant answers
`Mock answer.` The proxy still checks the Firebase ID token, so you still sign in. Set `GEMINI_MOCK` only in the
shell, never in `.env.local`.

**With a real key:** put `GEMINI_API_KEY` (and `GEMINI_MODEL`) in `.env.local` and run `npm run dev` in `server/`
without `GEMINI_MOCK`. `/health` then reports `"keyLoaded": true` and `"mock": false`. Every call counts against
the free-tier quota (section 8).

The proxy loads `.env.local`, then `.env`, from the repository root; a value already set in the shell wins. It needs
a Firebase project id (`FIREBASE_PROJECT_ID`, else `VITE_FIREBASE_PROJECT_ID`) to verify tokens. Its default CORS
allowlist is `http://localhost:3000`, `http://127.0.0.1:3000` and the two `connectionrecommender` Hosting domains;
set `AI_PROXY_ALLOWED_ORIGINS` for any other origin.

**The Worker locally (optional):** the production proxy can run on your machine without a Cloudflare account:

```bash
cd worker
npm ci
printf 'GEMINI_MOCK=1\nAI_ACCESS=public\n' > .dev.vars   # gitignored local settings
npx wrangler dev                                        # http://localhost:8788
curl localhost:8788/health
```

Then start the app against it with `VITE_AI_PROXY_URL=http://localhost:8788 npm run dev`. The Worker reads its
Firebase project id from `worker/wrangler.toml` (`FIREBASE_PROJECT_ID = "connectionrecommender"`), so it accepts
tokens only from that project until you change it (section 5.4).

### 3.6 Firebase emulators in Docker (optional)

`compose.yaml` runs the AI proxy (always mock Gemini, no key is ever passed) and the Firebase Auth and Firestore
emulators, with every port bound to `127.0.0.1`. Full details: [docker/README.md](../docker/README.md).

```bash
docker compose up --build                 # proxy on 8787, Auth emulator on 9199, Firestore emulator on 8190
VITE_FIREBASE_EMULATOR=on npm run dev     # in a second terminal: the app on the emulators (project demo-ncrp-graph)
```

Accounts you create in emulator mode exist only in the container and are lost on `docker compose down`. The proxy
does not accept emulator tokens (they are unsigned), so AI requests answer 401 in emulator mode.

## 4. Tests and CI

There is no `npm test` script at the repository root; each suite is run directly. Counts below are from a fresh
clone on 2026-12-02 unless marked otherwise.

| Suite | Command (from the repository root) | Needs | Result |
|---|---|---|---|
| Type check | `npx tsc --noEmit` | `npm ci` and `npm ci --prefix functions` | pass |
| Production build, AI off | `VITE_AI_PROXY_URL=off npm run build` | `npm ci` | pass |
| Test data and importer | `node --test testdata/tests/*.test.ts` | Node 24 | 286/286 |
| Graph view (Network page view model and layout) | `node --test lib/graphView.test.ts` | Node 24 | 9/9 (2026-12-02) |
| Account details (Profile page helpers) | `node --test lib/accountInfo.test.ts` | Node 24 | 20/20 (2026-12-02) |
| Missing job titles (Search and Connections helper) | `node --test lib/incompleteRows.test.ts` | Node 24 | 19/19 (2026-12-02) |
| Meaning-based search (fake embeddings, no network) | `node --test lib/semantic/*.test.ts` | Node 24 | 19/19 |
| Experimental SQL insights | `node --test experimental/sql-insights/*.test.ts` | Node 24 | 62/62 |
| AI proxy (mock Gemini, throwaway signing key) | `cd server && npm ci && npm test` | nothing else; never uses port 8787 | 24/24 |
| Firestore security rules (emulator on port 8181) | `cd tests/rules && npm ci && npm test` | Java 21; downloads `firebase-tools@15.9.1` through `npx` | 62/62 |
| Shared graph integration (Auth + Firestore emulators on ports 9299 and 8282) | `cd tests/graph && npm test` | root `npm ci`, Java 21, `firebase` 15.9.1 on the PATH; see [tests/graph/README.md](../tests/graph/README.md) | 5/5 (2026-12-02) |
| Firestore rules in Docker | `docker compose --profile test run --rm --build rules-tests` | Docker | 62/62 in 149 s (team run, 2026-12-02) |
| Cloudflare Worker (local `workerd`) | `cd worker && npm ci && npm test` | glibc 2.35+, `VITE_FIREBASE_API_KEY`, `NCRP_TEST_EMAIL` and `NCRP_TEST_PASSWORD` of a real Firebase test account in the shell or `.env.local` | 24/24 (team run, 2026-12-02) |

The Worker tests sign in to a shared test account; run them one at a time with anything else that signs in to the
same account. The ranking benchmark (`node bench/eval.ts --set dev`) is described in
[bench/README.md](../bench/README.md).

Regenerate the sample data (seeded, byte-identical output) with `node testdata/generator/generate.mjs`; edit the
generator, never the generated files ([testdata/README.md](../testdata/README.md)).

**Continuous integration.** `.github/workflows/ci.yml` runs on every push and pull request, with no secrets and no
deploy step. Four jobs, all on Node 24:

| Job | What it runs |
|---|---|
| Typecheck and build (AI off) | `npm ci`, `npm ci --prefix functions`, `npx tsc --noEmit`, `npm run build` with `VITE_AI_PROXY_URL=off`, then fails if `dist/` contains experimental markers (`data-experimental`, `sql-wasm`, `ins-page`) or any `.wasm` file |
| Unit tests | the test data, graph view, account details, missing job titles, meaning-based search and SQL insights suites above, `bench/rerank`, and the Chrome extension's build and tests |
| Firestore rules and shared graph (emulators) | Java 21, `npm ci` and `npm test` in `tests/rules`; then the root `npm ci` and `npm test` in `tests/graph` (Firebase CLI 15.9.1 through `npx`) |
| AI proxy integration tests | `npm ci` and `npm test` in `server/` |

The latest run on `main` before this runbook was written (run 46876033306) passed all four jobs in 1 min 28 s.
Results are on the repository's Actions tab.

## 5. Production deployment

The live deployment is the Firebase project `connectionrecommender` (`.firebaserc`), served at
https://connectionrecommender.web.app, with the AI proxy on Cloudflare as the Worker `ncrp-ai-proxy`. The steps below
work for that project or for a new one. Run each deploy step only with the project owner's approval.

### 5.1 Firebase project

1. Create a project in the Firebase console (Spark plan, no billing account). Note its **project id**.
2. Add a **Web app** (Project settings > General > Your apps) and copy its config into `.env.local` (section 3.2).
3. Enable **Email/Password** and **Google** sign-in (section 3.3).
4. Create the **Firestore** database.
5. If the console's Hosting page offers "Get started", complete it but skip its `firebase init` step: the
   repository's `firebase.json` already serves `dist/` with a rewrite of every path to `/index.html`.
6. Optional, for password-reset emails: Authentication > Templates > Password reset > Customize action URL, set to
   `https://<project-id>.web.app/`. The app's `/reset-password` page then handles the emailed link; until then the
   link opens Firebase's own hosted reset page, which also works.

### 5.2 Point the Firebase CLI at the project

```bash
npm install -g firebase-tools@15.9.1
firebase login
firebase use --add            # pick the project; this edits .firebaserc
```

`.firebaserc` in the repository names `connectionrecommender` as `default`. To deploy a different project without
editing it, add `--project <project-id>` to each `firebase` command instead.

### 5.3 Deploy the Firestore rules

```bash
firebase deploy --only firestore    # firestore.rules and firestore.indexes.json
```

Run it again after every change to `firestore.rules`, after the rules tests pass (section 4). The rules make every
`users/{uid}/...` document readable and writable only by its owner; the full model is in
[DATA_MODEL_AND_API.md](DATA_MODEL_AND_API.md).

### 5.4 Deploy the AI proxy (Cloudflare Worker)

Skip this section to ship without AI (`VITE_AI_PROXY_URL=off` in 5.5).

1. **For a new Firebase project**, first edit `[vars]` in `worker/wrangler.toml`: set `FIREBASE_PROJECT_ID` to the
   new project id, and replace the two `connectionrecommender` domains in `AI_PROXY_ALLOWED_ORIGINS` with
   `https://<project-id>.web.app` and `https://<project-id>.firebaseapp.com`. The Worker accepts only ID tokens of
   that project and only browser requests from those origins.
2. Log in and deploy (from [worker/README.md](../worker/README.md), "Deploying"):

   ```bash
   cd worker
   npm ci
   npx wrangler login
   npx wrangler deploy                       # prints https://ncrp-ai-proxy.<account-subdomain>.workers.dev
   npx wrangler secret put GEMINI_API_KEY    # paste the key from Google AI Studio
   npx wrangler secret put AI_ALLOWED_UIDS   # comma-separated Firebase uids (Authentication > Users > User UID)
   npx wrangler secret put AI_ACCESS         # off | allowlist | public
   ```

   Secrets are typed at the prompt and never written to a file. The first deploy also creates the SQLite-backed
   Durable Object that holds the rate-limit counters (`[[migrations]]` in `wrangler.toml`). Go back to the repository
   root afterwards (`cd ..`): the website build below runs there.
3. **The access switch `AI_ACCESS`** decides who may use AI, without a rebuild of the website (the site reads
   `/health` once per page load):

   | Value | Effect |
   |---|---|
   | `off` (also a missing or unknown value) | every AI route answers 503 "AI features are switched off right now."; the site shows its AI-off notice |
   | `allowlist` | only signed-in users whose uid is in `AI_ALLOWED_UIDS`; others get 403 and see why |
   | `public` | any signed-in user, within the per-user, per-address and shared daily limits; visitors from the EEA, Switzerland and the UK (and unknown countries) get 403 |

   On 2026-12-02 the live Worker's `/health` reported `access: "allowlist"`, `model: "gemini-2.5-flash"`,
   `fallbackModel: "gemini-3.5-flash-lite"`, `keyLoaded: true` and `mock: false`.

Never set `GEMINI_MOCK` or `ALLOW_TEST_COUNTRY` on the deployed Worker (test-only settings).

### 5.5 Build and deploy the website

The build bakes `VITE_AI_PROXY_URL` into the bundle. Set it **in the shell**, because `.env.local` holds the
localhost value for development and the shell value wins:

```bash
VITE_AI_PROXY_URL=https://ncrp-ai-proxy.<account-subdomain>.workers.dev npm run build   # AI through the Worker
# or, to ship with the AI features switched off:
VITE_AI_PROXY_URL=off npm run build

firebase deploy --only hosting
```

`vite.config.ts` stops a production build on purpose when `VITE_AI_PROXY_URL` is missing, or when it points at
`localhost`, `127.0.0.1` or `0.0.0.0`: such a bundle would make every visitor's browser call a proxy on the
visitor's own machine. It also refuses `VITE_FIREBASE_EMULATOR=on`, and `VITE_EXPERIMENTAL=on` coming from an env
file. With `off`, "Reorder with AI" and the Assistant show
"AI features (Reorder with AI and the AI assistant) aren't available on the hosted version of this app."

Before deploying, check the build the way CI does:

```bash
grep -rlE 'data-experimental|sql-wasm|ins-page' dist/ || echo "no experimental code"
grep -rl "localhost:8787" dist/ || echo "no localhost proxy URL"
```

On a fresh clone (2026-12-02) both print their "no ..." line after `VITE_AI_PROXY_URL=off npm run build`.

**Rollback:** set `AI_ACCESS` to `off` (AI only), or roll Hosting back to the previous release in the Firebase
console (Hosting > release history).

## 6. Post-deploy checks

A new team can run these without any special access. Replace the placeholders with your own URLs.

1. **Worker health** (public, not rate limited):

   ```bash
   curl -s https://ncrp-ai-proxy.<account-subdomain>.workers.dev/health
   ```

   Expect `"ok":true`, `"authConfigured":true`, `"keyLoaded":true`, `"mock":false` and the `"access"` value you set.
2. **The site serves the new build:**

   ```bash
   grep -o 'assets/index-[^"]*\.js' dist/index.html
   curl -s https://<project-id>.web.app/ | grep -o 'assets/index-[^"]*\.js'
   ```

   Both lines must name the same file.
3. **Sign in:** open `https://<project-id>.web.app`. The page says "Sign in to Connection Recommender". Use
   "Create an account" (or "Continue with Google") and check that you land on Home.
4. **Import a sample export:** go to **Search**, press **Choose export file** and pick
   `testdata/networks/full/N04_kristine-chua.zip` from your clone (fictional people). "Check your import" should
   list 14 files used, with `Connections.csv` at 390 rows. Press **Save these 390 connections**.
5. **Search:** type `nurse` and press **Search**. With "Meaning-based search" off, the list header should read
   "Top 10 of 48" (the count the keyword ranker gives for this file: `rankConnections` run on
   `testdata/expected/N04.json`, 2026-12-02). Open a result to see "Why this person".
6. **Connections:** the Connections page should show "390 connections".
7. **AI (only if `AI_ACCESS` is `allowlist` or `public`):** with an allowed account, one press of
   **Reorder with AI** should reorder the list; other accounts should see a note explaining why AI is unavailable.
   Each press uses the free-tier quota.
8. **Sign out** (sidebar footer or the command bar) and confirm you are back on the sign-in page.

## 7. Day-to-day operation

- **Turn AI on for a demo, off afterwards:** `npx wrangler secret put AI_ACCESS` in `worker/`, then reload the site.
- **Allow another account:** add its uid to `AI_ALLOWED_UIDS` with `npx wrangler secret put AI_ALLOWED_UIDS` (the
  value replaces the old list).
- **Change a rule:** edit `firestore.rules`, run the rules tests, then `firebase deploy --only firestore`.
- **Ship a code change:** CI green, then `VITE_AI_PROXY_URL=<worker URL or off> npm run build` and
  `firebase deploy --only hosting`, then the checks in section 6.

## 8. Free-tier limits

The project runs with billing off on the Firebase and Gemini projects (checked 2026-12-02). What that means:

| Service | Limit that matters | Source |
|---|---|---|
| Gemini API, free tier | 20 requests per day per model per project for `gemini-2.5-flash` (Google's quota table, 2026-11-30). Quotas are per model, so the fallback model gives a second daily budget. A "Reorder with AI" request can cost two calls (strict second pass). | team check; `server/README.md`, "Known limitations" |
| Gemini data use | the free tier may use what it receives to improve Google's products; the site shows a disclosure next to the AI features whenever the Worker is in `allowlist` or `public` mode | `worker/README.md`, "Privacy"; `AI_FREE_TIER_NOTICE` in `lib/proxyClient.ts` |
| Worker limits (`worker/wrangler.toml`) | per user: 10 requests per sliding minute and 5 per Pacific day (allowlisted uids exempt from the daily limits); 10 per network address per day; 34 Gemini calls per day for everyone together, of which the last 6 are reserved for allowlisted uids | `worker/README.md`, "Limits" |
| Node proxy limits | 10 per minute and 40 per UTC day per user, held in memory (reset on restart) | `server/README.md` |
| Cloudflare Workers Free | only SQLite-backed Durable Objects; request bodies capped at 256 KB to stay inside the CPU limit | `worker/wrangler.toml`, `worker/README.md` |
| Firebase Spark | Cloud Functions and Cloud Run need the paid Blaze plan, which is why the proxy runs on Cloudflare. Firestore and Hosting quotas: see https://firebase.google.com/pricing (not measured by the project). | `functions/README.md` |

## 9. Hand-over checklist (ownership transfer)

A checklist for moving the project to a new team. Nothing here is marked done: tick each item when it has actually
been done and verified.

| Item | Current holder | Done |
|---|---|---|
| GitHub repository `Tz-Ray/421-Network-Connection-Recommendation-Platform` | personal account `Tz-Ray` (from the URL) | [ ] |
| Kanban board https://github.com/users/Tz-Ray/projects/4 (private) | personal account `Tz-Ray` (from the URL) | [ ] |
| Firebase project `connectionrecommender` | [placeholder: owner account] | [ ] |
| Cloudflare account that hosts the Worker `ncrp-ai-proxy` | [placeholder: account owner] | [ ] |
| Gemini API key (the Google project it belongs to) | [placeholder: key owner] | [ ] |
| Firebase test account used by the Worker tests and demos | [placeholder: who holds the sign-in] | [ ] |

**GitHub**

- [ ] Transfer the repository, or add the new maintainers as admins (Settings > Collaborators). CI needs no secrets.
- [ ] Give the new team access to the board, or copy its open issues.
- [ ] Note that the repository has no open-source license ([LICENSE](../LICENSE)): reuse needs the authors' written
      permission.

**Firebase**

- [ ] Add the new owner to the project (Project settings > Users and permissions) and confirm they can run
      `firebase deploy --only hosting` and `--only firestore`.
- [ ] Check the Authentication providers (Email/Password, Google) and the authorized domains list.
- [ ] Decide the password-reset email action URL (section 5.1, step 6) and set it if wanted.
- [ ] Keep the project on Spark unless the new team decides otherwise; never run a bare `firebase deploy`.
- [ ] Remove departing members once the new owner has confirmed access.

**Cloudflare Worker**

- [ ] Either add the new owner to the Cloudflare account, or redeploy the Worker into the new team's account
      (section 5.4) and rebuild Hosting with the new Worker URL (section 5.5).
- [ ] Set all three secrets in the account that serves the site: `GEMINI_API_KEY`, `AI_ACCESS`,
      `AI_ALLOWED_UIDS`. Secret values cannot be read back, so the new owner sets fresh values.
- [ ] Update `FIREBASE_PROJECT_ID` and `AI_PROXY_ALLOWED_ORIGINS` in `worker/wrangler.toml` if the Firebase project
      or the site's domain changes.
- [ ] Confirm `/health` (section 6, check 1).

**Gemini**

- [ ] The new team creates its own key in Google AI Studio and stores it only as the Worker secret (and in its own
      `.env.local` for local development).
- [ ] The previous key's owner revokes the old key after the switch.

**Knowledge transfer**

- [ ] Walk the new team through this runbook, [ARCHITECTURE.md](ARCHITECTURE.md),
      [DATA_MODEL_AND_API.md](DATA_MODEL_AND_API.md) and [USER_MANUAL.md](USER_MANUAL.md).
- [ ] Recorded code walkthrough: [placeholder: link, if one is recorded].
- [ ] Hand over the test account's sign-in privately (never in the repository), or create a new test account and add
      its uid to `AI_ALLOWED_UIDS`.

## 10. Troubleshooting

Only messages the code actually prints are listed.

**Build (`vite.config.ts`)**

| Message | Cause | Fix |
|---|---|---|
| `VITE_AI_PROXY_URL is http://localhost:8787 (probably from .env.local); a production build needs a public proxy URL, or 'off' to ship without AI. ...` | `npm run build` picked up the development value from `.env.local` | Build with the Worker URL or `off` in the shell: `VITE_AI_PROXY_URL=off npm run build` |
| `VITE_AI_PROXY_URL must be set for a production build (a public proxy URL, or 'off' to ship without AI); ...` | no value anywhere (for example a clone without `.env.local`) | same fix |
| `VITE_FIREBASE_EMULATOR=on is dev-only (local emulators); a production build must not use it. ...` | emulator mode set in the shell or an env file | unset it: `VITE_FIREBASE_EMULATOR= VITE_AI_PROXY_URL=off npm run build` |
| `VITE_EXPERIMENTAL=on comes from an env file (.env/.env.local); a production build must not include experimental features. ...` | the Insights switch left in an env file | remove it from the file |

**Type check**

| Message | Cause | Fix |
|---|---|---|
| `functions/src/index.ts(...): error TS2307: Cannot find module 'firebase-functions/v2/https'` | `functions/` dependencies not installed | `npm ci --prefix functions` |

**Browser and sign-in**

| Message | Cause | Fix |
|---|---|---|
| Console: `Firebase config is incomplete: missing VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID. Set them in .env.local at the repo root and restart the dev server.` | empty Firebase values (`firebase.ts`) | fill in `.env.local` (section 3.2) and restart `npm run dev` |
| Console: `Invalid emulator address "...", using 127.0.0.1:9199.` (or `8190`) | a malformed `VITE_FIREBASE_EMULATOR_AUTH` / `_FIRESTORE` | use `host:port` |
| `Sign-in failed. Please try again.` | an Auth error code the app does not map (`describeAuthError` in `firebase.ts`), for example a domain missing from the authorized domains | add the domain (section 3.3); check the browser console for the code |
| `Your browser blocked the sign-in popup.` | Google sign-in uses a popup | allow popups for the site |
| `This reset link has expired. ...` / `This reset link is invalid or has already been used. ...` | old or reused reset email link | request a new one with "Forgot password?" |
| `This file is not a .zip archive. ...`, `Could not read this .zip archive. ...`, `No Connections.csv found in this .zip. ...` | the file chosen on the Search page is not a LinkedIn export (`lib/linkedinExport.ts`) | upload the archive from LinkedIn's "Get a copy of your data", or `Connections.csv` |
| Import warning `Could not tell which messages are yours; message history was not used` | the importer could not identify the owner in `messages.csv` | the import still works without message counts |

**AI features (app side, `lib/proxyClient.ts`)**

| Message | Cause | Fix |
|---|---|---|
| `AI features (Reorder with AI and the AI assistant) are unavailable: the AI proxy can't be reached right now. Reload the page to try again.` | the proxy's `/health` (or the Worker's `/access`) failed or took longer than 5 seconds | start the proxy (section 3.5) or check the Worker URL baked into the build |
| `AI features (Reorder with AI and the AI assistant) aren't available on the hosted version of this app.` | the build used `VITE_AI_PROXY_URL=off` | rebuild with the Worker URL |
| `AI features need an AI proxy, and this build has none configured.` | a production build without a proxy URL (normally stopped by `vite.config.ts`) | rebuild with the Worker URL or `off` |

**AI proxy (`server/index.js`; the Worker answers the same way unless noted)**

| Message or status | Cause | Fix |
|---|---|---|
| Startup warning `WARNING: no FIREBASE_PROJECT_ID / VITE_FIREBASE_PROJECT_ID. Every route except /health will answer 503 until one is set.`, then 503 `Proxy auth is not configured.` | no project id to verify tokens against | set `VITE_FIREBASE_PROJECT_ID` (or `FIREBASE_PROJECT_ID`) |
| `Invalid AI_PROXY_PORT "..." (want an integer 1-65535); using 8787.` | bad port value | fix `AI_PROXY_PORT` |
| 401 `Sign in to use the AI proxy.` / `Sign in again to use the AI proxy.` | no token, or a token from another project or from the emulators | sign in; make sure the proxy's project id matches the app's |
| 403 `Origin not allowed.` on the preflight | the page's origin is not in the CORS allowlist (for example a dev server on a port other than 3000) | run the app on port 3000, or set `AI_PROXY_ALLOWED_ORIGINS` (Worker: `wrangler.toml`) |
| 429 `Rate limit reached. Try again in N seconds.` | per-user minute limit (Node proxy: also its per-user UTC-day limit) | wait for `Retry-After` |
| Worker only: 429 `You've used your N AI requests for today. ...`, `Too many AI requests from your network today. ...` | per-user or per-address daily limit (Pacific day) | wait until midnight Pacific time, or add the uid to `AI_ALLOWED_UIDS` |
| Worker only: 503 `Today's shared AI allowance is used up. ...` | the shared daily cap of Gemini calls | wait until midnight Pacific time |
| 500 `GEMINI_API_KEY is missing. Put it in root .env.local` (Worker: `... Set it with \`wrangler secret put GEMINI_API_KEY\``) | no key and no mock mode | add the key, or use `GEMINI_MOCK=1` locally |
| 503 `Gemini free-tier daily quota exhausted for <model>. Try again tomorrow, ...` (non-allowlisted Worker users see `The AI service has used up today's free quota. Please try again tomorrow.`) | the model's free daily quota is used up | wait for the reset, or set a different `GEMINI_FALLBACK_MODEL` / `GEMINI_MODEL` |
| 502 `Gemini <model> unreachable (...) after N attempts.` / `Gemini upstream error <status> (<model>): ...` | Gemini timed out or failed after the retries | try again later |
| Worker only: 503 `AI features are switched off right now.` | `AI_ACCESS` is `off` | `npx wrangler secret put AI_ACCESS` |
| Worker only: 403 `AI features aren't available for this account right now.` | `allowlist` mode and the uid is not listed | add the uid to `AI_ALLOWED_UIDS` |
| Worker only: 403 `AI features aren't available in your region.` | `public` mode and a blocked or unknown country | expected behaviour (Gemini API terms) |
| Worker tests: `VITE_FIREBASE_API_KEY not found in the shell, .env.local or .env`, or `NCRP_TEST_EMAIL not found ...` | test-account settings missing | set them in the shell or `.env.local` (section 4) |
| Worker tests: `wrangler dev exited early (...)` or `wrangler dev did not become ready in ... ms` | `wrangler dev` could not start; its log follows the message. One known cause: `workerd` needs glibc 2.35 or newer | read the log; on older Linux see [worker/README.md](../worker/README.md), "Older Linux" |
