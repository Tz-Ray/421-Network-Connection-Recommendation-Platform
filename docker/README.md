# Docker setup for local development

`compose.yaml` at the repository root runs the AI proxy and the Firebase emulators in containers. It is optional:
`npm run dev`, `cd server && npm run dev` and the other local workflows are unchanged. Nothing here is used by the
hosted site or by CI.

## Services

| Service | Built from | Host port | What it is |
|---|---|---|---|
| `proxy` | `server/Dockerfile` | `8787` (`NCRP_PROXY_PORT`) | `server/index.js`, always **mock Gemini** unless the real-mode override is added |
| `emulators` | `docker/emulators/Dockerfile` | `9199` Auth (`NCRP_AUTH_EMULATOR_PORT`), `8190` Firestore (`NCRP_FIRESTORE_EMULATOR_PORT`) | Firebase Auth + Firestore emulators, project `demo-ncrp`, the repo's `firestore.rules`, no emulator UI |
| `rules-tests` | `docker/rules-tests/Dockerfile` | none | `tests/rules` (62 tests) against the `emulators` service; only with `--profile test` |

## Commands

```bash
docker compose up --build                        # proxy + emulators (add -d to run in the background)
docker compose up -d proxy                       # only the proxy
docker compose --profile test run --rm --build rules-tests   # rules tests; starts the emulators if needed
docker compose --profile test down --remove-orphans          # stop and remove the containers
```

`--build` matters for the rules tests: their image holds a copy of `firestore.rules` taken at build time, so
without it a rules change would be tested against the old copy.

All ports are published on `127.0.0.1` only. The emulators have no access control, so they must not be reachable
from the network.

`curl localhost:8787/health` should report `"mock": true` and `"keyLoaded": false`.

## Mock Gemini by default

`compose.yaml` never passes a Gemini API key: the proxy runs with `GEMINI_MOCK=1` and no key, even when the repo's
`.env` or `.env.local` holds `GEMINI_API_KEY` (the image contains no `.env*` file, and `compose.yaml` only reads
variables prefixed `NCRP_`). Real Gemini takes two deliberate steps: add the override file and set the key in
the shell (each call counts against your free-tier quota; compose refuses to start without the key):

```bash
NCRP_PROXY_GEMINI_API_KEY=<your key> docker compose -f compose.yaml -f docker/compose.real.yaml up -d proxy
```

The override sets `GEMINI_MOCK=0`, the key, and `GEMINI_MODEL` (`NCRP_PROXY_GEMINI_MODEL`, default
`gemini-2.5-flash`). Run `docker compose up -d proxy` without it to go back to mock replies.

Other settings: `NCRP_PROXY_ALLOWED_ORIGINS` (CORS allowlist, default `http://localhost:3000,http://127.0.0.1:3000`).
The proxy verifies Firebase ID tokens for the public project id `connectionrecommender` (from `.firebaserc`), so
AI requests from the dev app signed in with real Firebase accounts work. Tokens from the Auth emulator are not
accepted by the proxy (they are unsigned), so the AI buttons answer 401 while the app runs in emulator mode.

## Pointing the dev app at the containers

```bash
VITE_AI_PROXY_URL=http://localhost:8787 npm run dev   # app with real Firebase, AI through the container proxy
VITE_FIREBASE_EMULATOR=on npm run dev                 # app on the Auth (9199) and Firestore (8190) emulators
```

In emulator mode the app uses project id `demo-ncrp-graph` (or `VITE_FIREBASE_PROJECT_ID` if that starts with
`demo-`). The emulators accept any project id, and `firestore.rules` applies to all of them. Emulator data lives
only in the container and is lost on `docker compose down`.

## Ports and the rules tests

The Firestore emulator listens on `8181` inside its container and is published on host port `8190`. The rules
tests connect to `127.0.0.1:8181` as written: the `rules-tests` container shares the emulators container's
network (`network_mode: "service:emulators"`), so no test changes are needed. The tests use project
`demo-rules-test` and clear only that project's data. The test image copies `firestore.rules` and `tests/rules`
at build time, hence `run --build` above. The emulators image also copies `firestore.rules` at build time: after a
rules change, restart it with `docker compose up -d --build emulators`.

From WSL with Docker Desktop but without WSL integration, call `docker.exe` and list the variables you set in
`WSLENV` (for example `WSLENV=NCRP_PROXY_PORT`), otherwise the Windows client does not see them. Published ports
are then on Windows `localhost`.
