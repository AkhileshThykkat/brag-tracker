FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    PUBLIC_URL=http://127.0.0.1:8787 \
    DATABASE_PATH=/data/bragger.sqlite \
    AUTH_MODE=local \
    SIGNUP_MODE=single-user \
    CLASSIFIER_PROVIDER=heuristic \
    MCP_OAUTH=off \
    NETWORK_MODE=offline

WORKDIR /app

# The local runtime has no package install step: it uses Node built-ins only.
COPY --chown=node:node src/local ./src/local

RUN mkdir -p /data && chown node:node /data

USER node

VOLUME ["/data"]
EXPOSE 8787

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=6 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8787/health').then(async r => { if (!r.ok) process.exit(1); const body = await r.json(); if (body.status !== 'ok' || body.network !== 'offline') process.exit(1); }).catch(() => process.exit(1))"]

CMD ["node", "--experimental-strip-types", "src/local/index.ts"]
