# 枫击 MapleStrike · Cloudflare Containers 运行镜像
# 构建上下文：仓库根目录（由 game-worker/wrangler.containers.jsonc 指定）
FROM node:22-alpine

WORKDIR /app
ENV PORT=8080 HOST=0.0.0.0 NODE_ENV=production

COPY package.json ./
COPY index.html ./
COPY server ./server
COPY src ./src
COPY vendor ./vendor

EXPOSE 8080
CMD ["node", "server/standalone.mjs"]
