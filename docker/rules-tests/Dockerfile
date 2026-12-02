# Firestore rules tests (tests/rules) run against the composed emulators.
# Build context: the repository root (only the files allowed by Dockerfile.dockerignore next
# to this file are sent). The tests read ../../firestore.rules, so the repo layout is kept
# under /repo. They connect to 127.0.0.1:8181 as written; compose runs this container in the
# emulators container's network namespace, where the Firestore emulator listens on 8181.
FROM node:24.23.0-alpine

WORKDIR /repo/tests/rules
RUN chown node:node /repo /repo/tests/rules
USER node

COPY --chown=node:node tests/rules/package.json tests/rules/package-lock.json ./
RUN npm ci && npm cache clean --force

COPY --chown=node:node tests/rules/test.rules.mjs tests/rules/test.graph.rules.mjs ./
COPY --chown=node:node firestore.rules /repo/firestore.rules

CMD ["npm", "run", "test:node"]
