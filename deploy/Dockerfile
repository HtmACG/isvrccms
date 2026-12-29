# IsvrcCMS 生产镜像：Next.js standalone 两阶段构建
# 说明：合并原 deps/builder 为单阶段，避免跨阶段复制 node_modules 产生的超大 layer
#      （在慢盘机器上该 COPY 会耗时极久甚至卡死）
ARG NODE_IMAGE=node:22-bookworm-slim

# 1) 构建阶段（依赖 + 编译在同一层）
FROM ${NODE_IMAGE} AS builder
ARG NPM_REGISTRY=https://registry.npmmirror.com
WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_OPTIONS=--max-old-space-size=2048 \
    CI=1

COPY package.json package-lock.json ./
RUN npm config set registry "$NPM_REGISTRY" \
    && (npm ci --include=optional || npm install)

COPY . .
RUN npm run build

# 2) 运行时（非 root）
FROM ${NODE_IMAGE} AS runner
WORKDIR /app

ENV NODE_ENV=production \
    PORT=4300 \
    HOSTNAME=0.0.0.0 \
    NEXT_TELEMETRY_DISABLED=1 \
    TZ=Asia/Shanghai

COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
# 初始化/运维脚本（docker exec 里用得到）
COPY --from=builder --chown=node:node /app/db ./db
COPY --from=builder --chown=node:node /app/scripts ./scripts

RUN mkdir -p /app/public/uploads && chown -R node:node /app/public/uploads

USER node
EXPOSE 4300
CMD ["node", "server.js"]
