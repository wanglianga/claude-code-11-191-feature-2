#!/usr/bin/env node
/**
 * 零依赖静态服务器：托管构建产物 dist/，供本地验证与验收脚本使用。
 * - 正确的 SVG/JS/JSON MIME；
 * - 哈希资源长缓存，figure/lessons 短缓存，HTML 不缓存；
 * - 每个请求输出一行 JSON 日志到 stdout（验收脚本可采集做服务端字节交叉核对）。
 * 生产一键托管请用 Dockerfile + nginx（见 docker/nginx.conf）。
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync, mkdirSync, appendFileSync } from "node:fs";
import { dirname, join, normalize, extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(root, "dist");
const PORT = Number(process.env.PORT ?? process.argv[2] ?? 8770);
const HOST = process.env.HOST ?? "127.0.0.1";
const LOG_FILE = process.env.SERVE_LOG ?? join(root, "reports", "server-requests.jsonl");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

if (LOG_FILE) {
  try {
    mkdirSync(dirname(LOG_FILE), { recursive: true });
  } catch {
    /* ignore */
  }
}

function log(entry) {
  const line = JSON.stringify(entry);
  console.log(line);
  if (LOG_FILE) {
    try {
      appendFileSync(LOG_FILE, line + "\n");
    } catch {
      /* ignore */
    }
  }
}

function cacheHeader(pathname) {
  if (pathname === "/" || pathname.endsWith(".html")) return "no-cache";
  if (pathname.startsWith("/assets/")) return "public, max-age=31536000, immutable";
  // 版本清单必须每次核对新鲜度（改版检查等待的就是这一次轻量往返）。
  if (pathname === "/lessons/figure-versions.json") return "no-cache";
  // 同版题图/解析图（含分层 SVG 与附件 analysis.svg / geometry-v2.svg）文件名稳定、
  // 内容按版本固定：强缓存 1 天，浏览器后退/再开解析命中缓存，不重复完整传输。
  if (pathname.endsWith(".svg")) return "public, max-age=86400";
  if (pathname.startsWith("/figure/") || pathname.startsWith("/lessons/")) return "public, max-age=3600";
  return "public, max-age=300";
}

const server = createServer(async (req, res) => {
  const started = performance.now();
  const url = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);
  const pathname = decodeURIComponent(url.pathname);
  const entry = {
    t: new Date().toISOString(),
    method: req.method,
    path: pathname,
    status: 0,
    bytes: 0,
    ms: 0,
  };
  try {
    let rel = normalize(pathname).replace(/^\/+/, "");
    let filePath = join(DIST, rel);
    if (!filePath.startsWith(DIST)) {
      res.writeHead(403);
      res.end("forbidden");
      entry.status = 403;
    } else {
      let st;
      try {
        st = await stat(filePath);
      } catch {
        st = null;
      }
      if (!st || !st.isFile()) {
        // SPA/query 路由回退到 index.html（本应用主要使用 ?key= 查询参数）
        filePath = join(DIST, "index.html");
      }
      const data = await readFile(filePath);
      const ext = extname(filePath).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME[ext] ?? "application/octet-stream",
        "Content-Length": data.length,
        "Cache-Control": cacheHeader(pathname),
      });
      if (req.method === "HEAD") res.end();
      else res.end(data);
      entry.status = 200;
      entry.bytes = data.length;
    }
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("server error: " + (err instanceof Error ? err.message : String(err)));
    entry.status = 500;
  } finally {
    entry.ms = Math.round(performance.now() - started);
    log(entry);
  }
});

server.listen(PORT, HOST, () => {
  if (!existsSync(DIST)) {
    console.error(`[serve] 找不到 ${DIST}，请先运行 npm run build`);
  }
  console.log(`[serve] 练习册静态发布版：http://${HOST}:${PORT}/  (dist=${DIST})`);
});
