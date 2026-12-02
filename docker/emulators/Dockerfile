# Firebase Auth + Firestore emulators for local development.
# Build context: the repository root (only the files allowed by Dockerfile.dockerignore next
# to this file are sent). Project id demo-ncrp: a demo-* id needs no credentials and never
# reaches a real Firebase project.
FROM node:24.23.0-trixie-slim

# Java 21 runtime for the Firestore emulator, copied from the pinned Temurin JRE image.
COPY --from=eclipse-temurin:21.0.13.1_2-jre-noble /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk \
    PATH=/opt/java/openjdk/bin:$PATH \
    NO_UPDATE_NOTIFIER=1

# Same firebase-tools pin as tests/rules/package.json.
RUN npm install -g firebase-tools@15.9.1 && npm cache clean --force

WORKDIR /emulators
RUN chown node:node /emulators
USER node

# Download the Firestore emulator jar now, so `docker compose up` needs no download.
RUN firebase setup:emulators:firestore

COPY --chown=node:node docker/emulators/firebase.json ./firebase.json
COPY --chown=node:node firestore.rules ./firestore.rules

# Auth 9199. Firestore listens on 8181 inside the container; compose publishes it on host
# port 8190 (the app's emulator-mode default) and the rules tests reach 127.0.0.1:8181 by
# sharing this container's network namespace.
EXPOSE 9199 8181

HEALTHCHECK --interval=10s --timeout=3s --start-period=180s --start-interval=1s --retries=3 \
  CMD ["node", "-e", "Promise.all([fetch('http://127.0.0.1:9199/'), fetch('http://127.0.0.1:8181/')]).then((rs) => process.exit(rs.every((r) => r.ok) ? 0 : 1), () => process.exit(1))"]

CMD ["firebase", "emulators:start", "--only", "auth,firestore", "--project", "demo-ncrp"]
