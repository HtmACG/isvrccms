ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE} AS deps
ARG NPM_REGISTRY=https://registry.npmjs.org
ENV NEXT_TELEMETRY_DISABLED=1 CI=1 npm_config_replace_registry_host=always
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --registry="$NPM_REGISTRY" --no-fund --no-audit
COPY geeker-admin/package.json geeker-admin/package-lock.json ./geeker-admin/
RUN cd geeker-admin && npm ci --registry="$NPM_REGISTRY" --ignore-scripts --no-fund --no-audit

FROM deps AS builder
COPY geeker-admin ./geeker-admin
RUN cd geeker-admin && npm run build:cms
COPY . .
RUN CMS_STANDALONE=1 npm run build

FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=4300 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1 TZ=Asia/Shanghai
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/db ./db
COPY --from=builder --chown=node:node /app/scripts ./scripts
RUN mkdir -p /app/public/uploads /app/storage && chown node:node /app/public/uploads /app/storage
USER node
EXPOSE 4300
CMD ["node", "--require", "./scripts/server-wrap.cjs", "server.js"]
