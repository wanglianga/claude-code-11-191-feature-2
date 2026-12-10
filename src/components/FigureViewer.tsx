import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FIGURE_LAYERS, FIGURE_CANONICAL, FIGURE_BUDGET, LINE_FOCUS } from "../data/figure-layers.generated";
import { wbMetrics } from "../lib/metrics";

type LineNo = 1 | 2;
type ViewState = { kind: "full" } | { kind: "intersection" } | { kind: "line"; line: LineNo };
type LayerStatus = "idle" | "loading" | "ready" | "error";
type Box = [number, number, number, number];

const FULL_BOX: Box = [0, 0, 560, 410];
const INTERSECTION_BOX: Box = [176, 129, 200, 180]; // 两条参考线交点 P ≈ (276,219)

const layerUrl = (id: string): string => FIGURE_LAYERS.find((l) => l.id === id)?.url ?? `figure/${id}.svg`;

/** 模块级缓存：同一层在会话内只请求一次；回看直接命中内存，不产生重复传输。 */
const svgTextCache = new Map<string, Promise<string>>();

function extractInnerSvg(text: string): string {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== "svg") throw new Error("题图 SVG 解析失败");
  return [...root.children].map((node) => (node as Element).outerHTML).join("");
}

function loadLayerInner(id: string): Promise<string> {
  const url = layerUrl(id);
  let pending = svgTextCache.get(url);
  if (!pending) {
    pending = fetch(url, { headers: { Accept: "image/svg+xml" } })
      .then((res) => {
        if (!res.ok) throw new Error(`题图层 ${url} HTTP ${res.status}`);
        return res.text();
      })
      .then((text) => extractInnerSvg(text));
    svgTextCache.set(url, pending);
    pending.catch(() => svgTextCache.delete(url));
  }
  return pending;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** viewBox 平滑过渡（平板上在整图与两处参考线之间来回查看时不跳变）。 */
function useTweenedBox(target: Box): Box {
  const [box, setBox] = useState<Box>(target);
  const currentRef = useRef<Box>(target);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const from = currentRef.current;
    const start = performance.now();
    const duration = 260;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const e = easeOutCubic(p);
      const next: Box = [
        from[0] + (target[0] - from[0]) * e,
        from[1] + (target[1] - from[1]) * e,
        from[2] + (target[2] - from[2]) * e,
        from[3] + (target[3] - from[3]) * e,
      ];
      currentRef.current = next;
      setBox(next);
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [target]);

  return box;
}

function boxForView(view: ViewState, zoom: number): Box {
  let base: Box;
  if (view.kind === "full") base = FULL_BOX;
  else if (view.kind === "intersection") base = INTERSECTION_BOX;
  else base = focusMeta(view.line).window as unknown as Box ?? FULL_BOX;
  if (zoom === 1) return base;
  const cx = base[0] + base[2] / 2;
  const cy = base[1] + base[3] / 2;
  const w = base[2] / zoom;
  const h = base[3] / zoom;
  return [cx - w / 2, cy - h / 2, w, h];
}

const kb = (bytes: number) => `${(bytes / 1000).toFixed(0)} KB`;

function focusMeta(n: LineNo) {
  return LINE_FOCUS[n === 1 ? "1" : "2"];
}

/** 题图布局稳定后通知答题页重新校准滚动位置（图片/分层到达会改变高度）。 */
function notifyFigureReady(variant: string): void {
  window.dispatchEvent(new CustomEvent("wb:figure-ready", { detail: { key: "A19", variant } }));
}

export default function FigureViewer({
  variant = "layers",
  staleMark = false,
  staleVersion = 1,
}: {
  variant?: "layers" | "corrected-v2";
  /** 改版未确认时，在旧版分层图上挂“旧版”标记，避免返回页静默恢复旧画面。 */
  staleMark?: boolean;
  staleVersion?: number;
}) {
  const [baseInner, setBaseInner] = useState<string | null>(null);
  const [baseStatus, setBaseStatus] = useState<LayerStatus>("loading");
  const [lineInner, setLineInner] = useState<Record<LineNo, string | null>>({ 1: null, 2: null });
  const [lineStatus, setLineStatus] = useState<Record<LineNo, LayerStatus>>({ 1: "idle", 2: "idle" });
  const [view, setView] = useState<ViewState>({ kind: "full" });
  const [zoom, setZoom] = useState(1);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // 进入 A19：只加载轻量概览层；两条参考线明细绝不预取。
  // 学生在改版核对中切换到「更正版 v2」时改为展示 geometry-v2.svg，不再拉分层。
  useEffect(() => {
    if (variant === "corrected-v2") return;
    wbMetrics.mark("figure:base:start:A19");
    loadLayerInner("a19-overview")
      .then((inner) => {
        if (!aliveRef.current) return;
        setBaseInner(inner);
        setBaseStatus("ready");
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (aliveRef.current) {
              wbMetrics.mark("figure:base:ready:A19");
              notifyFigureReady("layers-v1");
            }
          }),
        );
      })
      .catch(() => {
        if (aliveRef.current) setBaseStatus("error");
      });
  }, [variant]);

  // 更正版 v2 题图（出题人在另一标签页更正后随版本号切换）。
  const [v2State, setV2State] = useState<LayerStatus>("loading");
  useEffect(() => {
    if (variant !== "corrected-v2") return;
    setV2State("loading");
    wbMetrics.mark("figure:v2:start:A19");
    const img = new Image();
    img.onload = () => {
      setV2State("ready");
      wbMetrics.mark("figure:v2:ready:A19");
      requestAnimationFrame(() => requestAnimationFrame(() => notifyFigureReady("corrected-v2")));
    };
    img.onerror = () => setV2State("error");
    img.src = "lessons/geometry-v2.svg";
  }, [variant]);

  const focusLine = useCallback((n: LineNo) => {
    setZoom(1);
    setView({ kind: "line", line: n });
    wbMetrics.mark(`figure:line:click:${n}`);
    const already = lineInner[n] !== null;
    if (already) {
      wbMetrics.mark(`figure:line:cached:${n}`);
      wbMetrics.mark(`figure:line:ready:${n}`);
      return;
    }
    setLineStatus((s) => ({ ...s, [n]: "loading" }));
    wbMetrics.mark(`figure:line:start:${n}`);
    loadLayerInner(`a19-line-${n}`)
      .then((inner) => {
        if (!aliveRef.current) return;
        setLineInner((m) => ({ ...m, [n]: inner }));
        setLineStatus((s) => ({ ...s, [n]: "ready" }));
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (aliveRef.current) wbMetrics.mark(`figure:line:ready:${n}`);
          }),
        );
      })
      .catch(() => {
        if (aliveRef.current) setLineStatus((s) => ({ ...s, [n]: "error" }));
      });
  }, [lineInner]);

  const showFull = useCallback(() => {
    setZoom(1);
    setView({ kind: "full" });
    wbMetrics.mark("figure:view:full");
  }, []);

  const showIntersection = useCallback(() => {
    setZoom(1);
    setView({ kind: "intersection" });
    wbMetrics.mark("figure:view:intersection");
  }, []);

  const targetBox = boxForView(view, zoom);
  const box = useTweenedBox(targetBox);

  const composedHtml = useMemo(() => {
    if (!baseInner) return "";
    const groups: string[] = [baseInner];
    for (const n of [1, 2] as LineNo[]) {
      const inner = lineInner[n];
      if (!inner) continue;
      const visible = view.kind === "line" && view.line === n;
      groups.push(
        `<g data-line-group="${n}" style="${visible ? "" : "display:none"}">${inner}</g>`,
      );
    }
    return groups.join("");
  }, [baseInner, lineInner, view]);

  const activeLine = view.kind === "line" ? view.line : null;
  const overviewMeta = FIGURE_LAYERS.find((l) => l.id === "a19-overview");
  const line1Meta = FIGURE_LAYERS.find((l) => l.id === "a19-line-1");
  const line2Meta = FIGURE_LAYERS.find((l) => l.id === "a19-line-2");

  if (variant === "corrected-v2") {
    return (
      <div
        id="diagram"
        className="figure-viewer figure-viewer-v2"
        data-figure-viewer="a19-v2"
        data-figure-state={v2State}
        data-figure-version="2"
      >
        <div className="figure-stage-wrap figure-stage-wrap-v2">
          <div className="figure-version-ribbon" data-figure-ribbon="v2">
            新版题图 v2 · 出题人更正版
          </div>
          {v2State === "loading" && <div className="figure-skeleton">新版题图加载中…（答案框可直接书写）</div>}
          <img
            className="figure-v2-img"
            data-figure-v2=""
            src="lessons/geometry-v2.svg"
            alt="更正后的甲册第 19 题参考图（v2）：波线族已更正，两条深青参考线仍为 #16516c 实线"
            style={{ visibility: v2State === "ready" ? "visible" : "hidden" }}
          />
          {v2State === "error" && <div className="figure-badge figure-badge-error">新版题图加载失败</div>}
        </div>
        <p className="figure-meta" data-figure-meta>
          当前展示出题人更正的 <code>lessons/geometry-v2.svg</code>（SHA-256 <code>72604796…c231</code>）。
          旧版分层题图仍保留在草稿核对流程中，确认已核对新版后可继续提交。
        </p>
      </div>
    );
  }

  return (
    <div
      id="diagram"
      className="figure-viewer"
      data-figure-viewer="a19"
      data-figure-state={baseStatus}
      data-active-view={view.kind}
      data-active-line={activeLine ?? ""}
      data-line1-state={lineStatus[1]}
      data-line2-state={lineStatus[2]}
    >
      <div className="figure-stage-wrap">
        {staleMark && (
          <div className="figure-version-ribbon figure-version-ribbon-stale" data-figure-ribbon="v1-stale">
            旧版题图 v{staleVersion} · 草稿基于此版，新版待核对
          </div>
        )}
        {baseStatus !== "ready" && (
          <div className="figure-skeleton" role="status" aria-live="polite">
            {baseStatus === "error" ? "题图概览加载失败，请刷新重试" : "题图概览分层加载中…（答案框可直接书写，无需等待）"}
          </div>
        )}
        <svg
          className="figure-stage"
          data-figure-stage=""
          role="img"
          aria-label={
            activeLine
              ? `甲册第 19 题几何题图，正在查看${focusMeta(activeLine).label}`
              : "甲册第 19 题几何题图：浅色波线族与两条深色参考线交叉"
          }
          viewBox={`${box[0].toFixed(2)} ${box[1].toFixed(2)} ${box[2].toFixed(2)} ${box[3].toFixed(2)}`}
          style={{ aspectRatio: `${box[2]} / ${box[3]}` }}
          dangerouslySetInnerHTML={{ __html: composedHtml }}
        />
        {activeLine !== null && lineStatus[activeLine] === "loading" && (
          <div className="figure-badge" data-line-loading={activeLine}>
            {focusMeta(activeLine).label} 全分辨率明细加载中…
          </div>
        )}
        {activeLine !== null && lineStatus[activeLine] === "error" && (
          <div className="figure-badge figure-badge-error">参考线明细加载失败，概览中的参考线仍可辨认</div>
        )}
      </div>

      <div className="figure-controls" role="group" aria-label="题图查看与缩放">
        <button type="button" data-view="full" className={view.kind === "full" ? "is-active" : ""} onClick={showFull}>
          整题图
        </button>
        <button
          type="button"
          data-line-focus="1"
          className={view.kind === "line" && view.line === 1 ? "is-active" : ""}
          onClick={() => focusLine(1)}
          aria-pressed={view.kind === "line" && view.line === 1}
        >
          参考线① <span className="line-glyph line-glyph-slash">／</span>
        </button>
        <button
          type="button"
          data-line-focus="2"
          className={view.kind === "line" && view.line === 2 ? "is-active" : ""}
          onClick={() => focusLine(2)}
          aria-pressed={view.kind === "line" && view.line === 2}
        >
          参考线② <span className="line-glyph line-glyph-back">＼</span>
        </button>
        <button type="button" data-view="intersection" className={view.kind === "intersection" ? "is-active" : ""} onClick={showIntersection}>
          交点 P
        </button>
        <span className="figure-zoom-group">
          <button type="button" data-zoom="out" aria-label="缩小" onClick={() => setZoom((z) => Math.min(4, z / 1.25))}>
            －
          </button>
          <button type="button" data-zoom="in" aria-label="放大" onClick={() => setZoom((z) => Math.max(1, z * 1.25))}>
            ＋
          </button>
        </span>
      </div>

      <p className="figure-meta" data-figure-meta>
        两条参考线均保留公开样本线型：<code>#16516c</code> 实线、线宽 4（① 为上升／，② 为下降＼）。
        分层资料：概览 {kb(overviewMeta?.bytes ?? 0)}
        {line1Meta ? <> · 线①明细 {kb(line1Meta.bytes)}（首次查看时按需加载）</> : null}
        {line2Meta ? <> · 线②明细 {kb(line2Meta.bytes)}（跳到远处第二条时才加载）</> : null}
        ；首次到达线①的题图资料 {kb(FIGURE_BUDGET.firstLineStageBytes)} ≈ 完整清晰原图 {kb(FIGURE_CANONICAL.bytes)}
        的 {(FIGURE_BUDGET.firstLineStageRatio * 100).toFixed(1)}%（上限 2/3 ≈ {kb(FIGURE_BUDGET.maxBytes)}）。
      </p>
    </div>
  );
}
