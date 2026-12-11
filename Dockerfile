# Multi-stage source build for the self-hosted Quiet Winners local dashboard and MCP server.
FROM node:22-slim AS builder

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/contract/package.json packages/contract/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/renderer/package.json packages/renderer/package.json
COPY packages/web/package.json packages/web/package.json
COPY packages/local/package.json packages/local/package.json

RUN npm ci --no-audit --no-fund

COPY packages/ packages/

RUN npm run build:packages && npm prune --omit=dev

FROM node:22-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV QUIETWINNERS_HOME=/data
ENV QUIETWINNERS_HOST=0.0.0.0
ENV QUIETWINNERS_PORT=3478
ENV QUIETWINNERS_ENABLE_MCP=true

RUN mkdir -p /data && chown -R node:node /data /app && chmod 700 /data

COPY --chown=node:node --from=builder /app/package.json ./package.json
COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/packages/contract ./packages/contract
COPY --chown=node:node --from=builder /app/packages/core/package.json ./packages/core/package.json
COPY --chown=node:node --from=builder /app/packages/core/dist ./packages/core/dist
COPY --chown=node:node --from=builder /app/packages/renderer/package.json ./packages/renderer/package.json
COPY --chown=node:node --from=builder /app/packages/renderer/dist ./packages/renderer/dist
COPY --chown=node:node --from=builder /app/packages/web/package.json ./packages/web/package.json
COPY --chown=node:node --from=builder /app/packages/local/package.json ./packages/local/package.json
COPY --chown=node:node --from=builder /app/packages/local/dist ./packages/local/dist
COPY --chown=node:node --from=builder /app/packages/local/web-dist ./packages/local/web-dist

USER node

VOLUME ["/data"]
EXPOSE 3478

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.QUIETWINNERS_PORT || 3478) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "packages/local/dist/cli.js", "serve"]
