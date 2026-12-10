#!/usr/bin/env node
/**
 * 题图分层生成器（构建期运行，确定性、无外部依赖）。
 *
 * 输入：public/lessons/geometry.svg —— 题目公开样本原图（560x410，1,084,162 字节）：
 *   - 1 个背景 rect；
 *   - 242 条密集淡色波曲线 <polyline>（每条 320 个采样点，占原图绝大部分体积）；
 *   - 1 个深色粗 <path>，含两条互相交叉的细参考线：
 *       线① "/"  M32 380 L520 58 （左下 -> 右上，右上臂位于 R1 窗口）
 *       线② "\"  M32 58  L520 380 （左上 -> 右下，左上臂位于 R2 窗口）
 *
 * 输出（全部为可直接托管的静态 SVG）：
 *   public/figure/a19-overview.svg  全图概览：背景 + 抽稀波线 + 两条原样参考线（首屏“题图可辨”）
 *   public/figure/a19-line-1.svg    参考线① 远距区域 R1 的全分辨率波线裁剪 + 线① 原样路径
 *   public/figure/a19-line-2.svg    参考线② 远距区域 R2 的全分辨率波线裁剪 + 线② 原样路径
 *   public/figure/figure-manifest.json   字节清单与 2/3 预算
 *   src/data/figure-layers.generated.ts  供应用使用的层元数据（含真实字节数）
 *
 * 预算约束：首次只到达参考线①时，题图资料 = overview + line-1，
 * 必须 <= 完整清晰原图 geometry.svg 字节数的 2/3。
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(root, "public/lessons/geometry.svg");
const OUT_DIR = join(root, "public/figure");
const SRC_DATA_DIR = join(root, "src/data");

const OVERVIEW_STRIDE = 8; // 概览每条波线每 8 个采样点取 1 个（320 -> 40 点）
const ROUND = (n) => Math.round(n * 10) / 10;

// 两个“远处”参考线查看窗口（用户坐标系 560x410），互不重叠且各自只含一条参考线的臂。
const FOCUS = {
  1: {
    key: "line-1",
    lineId: "ref-line-1",
    label: "参考线①（上升 /）",
    lineD: "M32 380 L520 58",
    window: [300, 0, 260, 200], // x0,y0,w,h -> 右上区域，仅含线①上臂
  },
  2: {
    key: "line-2",
    lineId: "ref-line-2",
    label: "参考线②（下降 \\）",
    lineD: "M32 58 L520 380",
    window: [0, 0, 260, 200], // 左上区域，仅含线②上臂
  },
};

const svg = readFileSync(SRC, "utf8");
const canonicalBytes = Buffer.byteLength(svg, "utf8");
const canonicalSha = createHash("sha256").update(svg).digest("hex");

const bgTag = svg.match(/<rect\b[^>]*\/>/)?.[0] ?? '<rect width="560" height="410" fill="#e6f3f4"/>';
const titleTag = svg.match(/<text\b[^>]*>[\s\S]*?<\/text>/)?.[0] ?? "";

// 解析全部波曲线
const polylines = [];
for (const m of svg.matchAll(/<polyline\b[^>]*\bpoints="([^"]*)"[^>]*>/g)) {
  const pts = [...m[1].matchAll(/([-\d.]+),([-\d.]+)/g)].map((p) => [Number(p[1]), Number(p[2])]);
  if (pts.length > 1) polylines.push(pts);
}
if (polylines.length !== 242) {
  console.warn(`[figure] 警告：期望 242 条波曲线，实际解析到 ${polylines.length} 条`);
}

const header =
  '<svg xmlns="http://www.w3.org/2000/svg" width="560" height="410" viewBox="0 0 560 410">';
const WAVE_ATTRS = 'fill="none" stroke="#7ca8b4" opacity=".28"';
const LINE_ATTRS = 'fill="none" stroke="#16516c" stroke-width="4"';

function pointsToAttr(pts) {
  return pts.map(([x, y]) => `${ROUND(x).toFixed(1)},${ROUND(y).toFixed(1)}`).join(" ");
}

// Liang–Barsky 线段与矩形裁剪
function clipSegment(ax, ay, bx, by, [x0, y0, w, h]) {
  const x1 = x0 + w;
  const y1 = y0 + h;
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const p = [-dx, dx, -dy, dy];
  const q = [ax - x0, x1 - ax, ay - y0, y1 - ay];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return null;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }
  return [ax + t0 * dx, ay + t0 * dy, ax + t1 * dx, ay + t1 * dy];
}

function clippedWavePaths(windowRect) {
  const paths = [];
  for (const pts of polylines) {
    let d = "";
    for (let i = 1; i < pts.length; i++) {
      const seg = clipSegment(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], windowRect);
      if (seg) {
        d += `M${ROUND(seg[0]).toFixed(1)} ${ROUND(seg[1]).toFixed(1)}L${ROUND(seg[2]).toFixed(1)} ${ROUND(seg[3]).toFixed(1)}`;
      }
    }
    if (d) paths.push(`<path d="${d}" ${WAVE_ATTRS}/>`);
  }
  return paths.join("");
}

// ---------- 概览层 ----------
const overviewWaves = polylines
  .map((pts) => {
    const decimated = pts.filter((_, i) => i % OVERVIEW_STRIDE === 0 || i === pts.length - 1);
    return `<polyline points="${pointsToAttr(decimated)}" ${WAVE_ATTRS}/>`;
  })
  .join("");

const overviewSvg =
  `${header}${bgTag}${titleTag}` +
  overviewWaves +
  `<path id="${FOCUS[1].lineId}" data-line="1" d="${FOCUS[1].lineD}" ${LINE_ATTRS}/>` +
  `<path id="${FOCUS[2].lineId}" data-line="2" d="${FOCUS[2].lineD}" ${LINE_ATTRS}/>` +
  `</svg>\n`;

// ---------- 两条参考线的远距明细层 ----------
const lineLayers = {};
for (const n of [1, 2]) {
  const f = FOCUS[n];
  const waves = clippedWavePaths(f.window);
  const layerSvg =
    `${header}<g id="layer-${f.key}" data-layer="${f.key}" data-line="${n}">` +
    waves +
    `<path id="${f.lineId}-detail" data-line="${n}" d="${f.lineD}" ${LINE_ATTRS}/>` +
    `</g></svg>\n`;
  lineLayers[n] = layerSvg;
}

mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(SRC_DATA_DIR, { recursive: true });

const files = {
  "a19-overview.svg": overviewSvg,
  "a19-line-1.svg": lineLayers[1],
  "a19-line-2.svg": lineLayers[2],
};
const layerMetas = [];
for (const [name, content] of Object.entries(files)) {
  writeFileSync(join(OUT_DIR, name), content, "utf8");
  const bytes = Buffer.byteLength(content, "utf8");
  const role = name === "a19-overview.svg" ? "overview" : "line-detail";
  const line = name.includes("line-1") ? 1 : name.includes("line-2") ? 2 : undefined;
  layerMetas.push({
    id: name.replace(".svg", ""),
    file: `figure/${name}`,
    url: `figure/${name}`,
    role,
    line,
    bytes,
    window: line ? FOCUS[line].window : [0, 0, 560, 410],
    label: line ? FOCUS[line].label : "甲册 A19 全图概览（抽稀波线 + 两条参考线）",
  });
}

const firstLineBytes = layerMetas.find((l) => l.id === "a19-overview").bytes +
  layerMetas.find((l) => l.id === "a19-line-1").bytes;
const budget2of3 = Math.floor((canonicalBytes * 2) / 3);

const manifest = {
  generatedBy: "scripts/build-figure-layers.mjs",
  canonicalFullFigure: {
    file: "lessons/geometry.svg",
    url: "lessons/geometry.svg",
    bytes: canonicalBytes,
    sha256: canonicalSha,
    note: "题目公开样本原图，两条参考线线型（#16516c、stroke-width 4、实线）的权威来源",
  },
  budget: {
    rule: "首次只到达参考线①时，题图资料 <= 完整清晰题图的 2/3",
    ratio: 2 / 3,
    maxBytes: budget2of3,
    firstLineStageBytes: firstLineBytes,
    firstLineStageRatio: Number((firstLineBytes / canonicalBytes).toFixed(4)),
    pass: firstLineBytes <= budget2of3,
  },
  focus: Object.fromEntries(
    [1, 2].map((n) => [String(n), { label: FOCUS[n].label, lineD: FOCUS[n].lineD, window: FOCUS[n].window }]),
  ),
  layers: layerMetas,
};
writeFileSync(join(OUT_DIR, "figure-manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

const ts = `// 此文件由 scripts/build-figure-layers.mjs 自动生成，请勿手工编辑。
// 题图分层元数据；字节数为构建期实测（UTF-8 字节，与静态服务器 Content-Length 一致）。
export interface FigureLayerMeta {
  id: string;
  file: string;
  url: string;
  role: "overview" | "line-detail";
  line?: 1 | 2;
  bytes: number;
  window: [number, number, number, number];
  label: string;
}

export const FIGURE_CANONICAL = {
  url: "lessons/geometry.svg",
  bytes: ${canonicalBytes},
  sha256: "${canonicalSha}",
} as const;

export const FIGURE_BUDGET = {
  maxBytes: ${budget2of3},
  firstLineStageBytes: ${firstLineBytes},
  firstLineStageRatio: ${(firstLineBytes / canonicalBytes).toFixed(4)},
} as const;

export const FIGURE_LAYERS: readonly FigureLayerMeta[] = ${JSON.stringify(layerMetas, null, 2)};

export const LINE_FOCUS = ${JSON.stringify(
  Object.fromEntries([1, 2].map((n) => [String(n), { label: FOCUS[n].label, lineD: FOCUS[n].lineD, window: FOCUS[n].window }])),
  null,
  2,
)} as const;
`;
writeFileSync(join(SRC_DATA_DIR, "figure-layers.generated.ts"), ts, "utf8");

console.log("[figure] 分层生成完成");
for (const l of layerMetas) console.log(`  ${l.id.padEnd(16)} ${String(l.bytes).padStart(8)} B  ${l.label}`);
console.log(`  canonical geometry.svg ${canonicalBytes} B; 2/3 预算 ${budget2of3} B`);
console.log(`  首处参考线①阶段题图资料 ${firstLineBytes} B = ${(firstLineBytes / canonicalBytes * 100).toFixed(1)}%  -> ${manifest.budget.pass ? "PASS" : "FAIL"}`);
if (!manifest.budget.pass) process.exit(1);
