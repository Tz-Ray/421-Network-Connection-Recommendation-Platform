# AI proxy (server/index.js) for local development. Build context: server/.
# No secrets in the image: .dockerignore keeps every .env* file out, and index.js's
# ../.env.local and ../.env resolve to /.env.local and /.env, which do not exist here.
FROM node:24.23.0-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY index.js ./

USER node
EXPOSE 8787

HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.AI_PROXY_PORT || 8787) + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

CMD ["node", "index.js"]
