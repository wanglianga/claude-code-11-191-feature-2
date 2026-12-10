/**
 * 验收测量埋点：所有时间戳都基于 performance.now()（原点为导航开始），
 * 与“从打开页面算起”的验收时钟一致。verify-e2e.mjs 通过 window.__WB__ 读取。
 */

export interface WbEvent {
  /** 距导航开始的毫秒数 */
  t: number;
  name: string;
  data?: unknown;
}

export interface ResourceRow {
  name: string;
  initiatorType: string;
  startTime: number;
  duration: number;
  /** 实际通过网络收到的字节（命中缓存为 0） */
  transferSize: number;
  encodedBodySize: number;
  decodedBodySize: number;
  fromCache: boolean;
}

export interface OrientationProbe {
  ok: boolean;
  darkPixels: number;
  slope: number;
  orientation: "slash" | "backslash" | "unknown";
  expected: "slash" | "backslash";
  pass: boolean;
}

class WorkbookMetrics {
  readonly marks: Record<string, number> = {};
  readonly events: WbEvent[] = [];
  private readonly resources: ResourceRow[] = [];
  private observer: PerformanceObserver | null = null;

  constructor() {
    try {
      const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      for (const e of entries) this.resources.push(this.toRow(e));
      this.observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries() as PerformanceResourceTiming[]) this.resources.push(this.toRow(e));
      });
      this.observer.observe({ type: "resource", buffered: true });
    } catch {
      /* 测量埋点不应影响练习主流程 */
    }
  }

  private toRow(e: PerformanceResourceTiming): ResourceRow {
    return {
      name: e.name,
      initiatorType: e.initiatorType,
      startTime: e.startTime,
      duration: e.duration,
      transferSize: e.transferSize,
      encodedBodySize: e.encodedBodySize,
      decodedBodySize: e.decodedBodySize,
      fromCache: e.transferSize === 0 && e.encodedBodySize > 0,
    };
  }

  /** 首次记录某标记（重复事件用 event() 记录每次）。 */
  mark(name: string, data?: unknown): number {
    const t = performance.now();
    if (this.marks[name] === undefined) this.marks[name] = t;
    this.events.push({ t, name, data });
    return t;
  }

  event(name: string, data?: unknown): void {
    this.events.push({ t: performance.now(), name, data });
  }

  resourceRows(): ResourceRow[] {
    return this.resources.map((r) => ({ ...r }));
  }

  /** 按 URL 子串汇总网络字节（只计真实传输 transferSize）。 */
  bytesFor(match: string | RegExp): { wire: number; body: number; requests: number; cached: number } {
    const re = typeof match === "string" ? new RegExp(escapeRegExp(match)) : match;
    let wire = 0;
    let body = 0;
    let requests = 0;
    let cached = 0;
    for (const r of this.resources) {
      if (re.test(r.name)) {
        requests += 1;
        wire += r.transferSize;
        body += r.encodedBodySize;
        if (r.fromCache) cached += 1;
      }
    }
    return { wire, body, requests, cached };
  }

  snapshot() {
    return {
      now: performance.now(),
      timeOrigin: performance.timeOrigin,
      marks: { ...this.marks },
      events: this.events.slice(-300),
      resources: this.resourceRows(),
    };
  }

  /**
   * 像素级核对当前题图舞台中深色参考线的朝向。
   * 线①（M32 380 -> 520 58）在其查看窗内为 "/"（画布坐标斜率 < 0）；
   * 线②（M32 58 -> 520 380）为 "\"（斜率 > 0）。
   */
  async probeLineOrientation(expected: 1 | 2): Promise<OrientationProbe> {
    const stage = document.querySelector<SVGSVGElement>("[data-figure-stage]");
    const expectedOrient: OrientationProbe["expected"] = expected === 1 ? "slash" : "backslash";
    if (!stage) {
      return { ok: false, darkPixels: 0, slope: 0, orientation: "unknown", expected: expectedOrient, pass: false };
    }
    try {
      const vb = stage.viewBox.baseVal;
      const vbW = vb && vb.width ? vb.width : 560;
      const vbH = vb && vb.height ? vb.height : 410;
      const clone = stage.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      const W = 640;
      const H = Math.max(1, Math.round((W * vbH) / vbW));
      clone.setAttribute("width", String(W));
      clone.setAttribute("height", String(H));
      clone.removeAttribute("style");
      const xml = new XMLSerializer().serializeToString(clone);
      const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("svg rasterize failed"));
        img.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.drawImage(img, 0, 0, W, H);
      const data = ctx.getImageData(0, 0, W, H).data;
      let sx = 0;
      let sy = 0;
      let sxx = 0;
      let sxy = 0;
      let n = 0;
      for (let y = 0; y < H; y += 1) {
        for (let x = 0; x < W; x += 1) {
          const i = (y * W + x) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          // 只认公开样本参考线 #16516c=(22,81,108) 及其抗锯齿像素，排除黑色文字与淡色波线
          if (r < 95 && g > 50 && g < 155 && b > 80 && b < 185 && b - r > 22 && g - r > 12) {
            sx += x;
            sy += y;
            sxx += x * x;
            sxy += x * y;
            n += 1;
          }
        }
      }
      if (n < 60) {
        return { ok: true, darkPixels: n, slope: 0, orientation: "unknown", expected: expectedOrient, pass: false };
      }
      const mx = sx / n;
      const my = sy / n;
      const varX = sxx / n - mx * mx;
      const covXY = sxy / n - mx * my;
      const slope = varX > 0 ? covXY / varX : 0;
      const orientation: OrientationProbe["orientation"] = slope < -0.18 ? "slash" : slope > 0.18 ? "backslash" : "unknown";
      return { ok: true, darkPixels: n, slope: Number(slope.toFixed(3)), orientation, expected: expectedOrient, pass: orientation === expectedOrient };
    } catch (err) {
      return { ok: false, darkPixels: 0, slope: 0, orientation: "unknown", expected: expectedOrient, pass: false, ...(err instanceof Error ? { error: err.message } : {}) } as OrientationProbe & { error?: string };
    }
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const wbMetrics = new WorkbookMetrics();

export interface WbApi {
  marks: Record<string, number>;
  events: WbEvent[];
  snapshot: () => ReturnType<WorkbookMetrics["snapshot"]>;
  bytesFor: WorkbookMetrics["bytesFor"];
  probeLineOrientation: WorkbookMetrics["probeLineOrientation"];
}

declare global {
  interface Window {
    __WB__?: WbApi;
  }
}

export function installWbApi(): void {
  window.__WB__ = {
    get marks() {
      return wbMetrics.marks;
    },
    get events() {
      return wbMetrics.events;
    },
    snapshot: () => wbMetrics.snapshot(),
    bytesFor: (m) => wbMetrics.bytesFor(m),
    probeLineOrientation: (n) => wbMetrics.probeLineOrientation(n),
  };
}
