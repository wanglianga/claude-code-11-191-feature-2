# 平板数学练习册 —— 多阶段构建：Node 构建 → nginx 托管静态产物
# 一键启动：docker compose up --build  （访问 http://127.0.0.1:8080）

FROM node:22-bookworm-slim AS build
WORKDIR /app

# 验收脚本使用的 Playwright 仅在本地/CI 跑 E2E 时需要浏览器；镜像构建阶段不下载浏览器。
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
    npm_config_registry=https://registry.npmmirror.com

# 先拷依赖清单，充分利用层缓存
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# 拷贝源码与公开题库/题图样本，构建期由 scripts/build-figure-layers.mjs 生成分层题图
COPY . .
RUN npm run build

# ---------- 静态发布 ----------
FROM nginx:1.27-alpine AS runtime
LABEL org.opencontainers.image.title="tablet-math-workbook" \
      org.opencontainers.image.description="平板数学练习册（React+TS+Vite 静态发布版）"
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8080/ >/dev/null 2>&1 || exit 1

CMD ["nginx", "-g", "daemon off;"]
