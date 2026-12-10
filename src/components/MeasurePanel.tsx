import { useEffect, useState } from "react";
import { wbMetrics, type ResourceRow } from "../lib/metrics";
import { FIGURE_BUDGET } from "../data/figure-layers.generated";

interface Snapshot {
  marks: Record<string, number>;
  resources: ResourceRow[];
}

function fmtBytes(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + " MB";
  if (n >= 1000) return (n / 1000).toFixed(1) + " KB";
  return n + " B";
}

/** ?measure=1 时显示的实时测量面板（验收脚本以 window.__WB__ 为准，此面板供人工核对画面）。 */
export default function MeasurePanel() {
  const [snap, setSnap] = useState<Snapshot>(() => wbMetrics.snapshot());

  useEffect(() => {
    const timer = window.setInterval(() => setSnap(wbMetrics.snapshot()), 600);
    return () => window.clearInterval(timer);
  }, []);

  const markEntries = Object.entries(snap.marks)
    .filter(([name]) => /answer:ready|draft:first|base:ready|line:ready|line:cached|nav:click|submit/.test(name))
    .sort((a, b) => a[1] - b[1]);

  const figRows = snap.resources.filter((r) => /figure\/|lessons\/geometry/.test(r.name));
  const figWire = figRows.reduce((sum, r) => sum + r.transferSize, 0);

  return (
    <aside className="measure-panel" data-measure-panel aria-label="验收测量实时数据">
      <header>
        <strong>验收测量（performance 时钟，原点=导航开始）</strong>
        <span>window.__WB__.snapshot()</span>
      </header>
      <div className="measure-grid">
        <div>
          <h3>关键时间标记 ms</h3>
          <ul className="measure-marks">
            {markEntries.length === 0 && <li>暂无标记</li>}
            {markEntries.map(([name, t]) => (
              <li key={name}>
                <code>{name}</code>
                <b>{t.toFixed(0)}</b>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3>题图资源（PerformanceObserver）</h3>
          <ul className="measure-res">
            {figRows.length === 0 && <li>尚未请求题图分层</li>}
            {figRows.map((r) => (
              <li key={r.name + r.startTime}>
                <code>{r.name.split("/").slice(-2).join("/")}</code>
                <b>
                  {r.fromCache ? "缓存" : fmtBytes(r.transferSize)} · {r.duration.toFixed(0)}ms
                </b>
              </li>
            ))}
            <li className="measure-total">
              题图真实传输合计 <b>{fmtBytes(figWire)}</b>；线①预算上限 {fmtBytes(FIGURE_BUDGET.maxBytes)}
            </li>
          </ul>
        </div>
      </div>
    </aside>
  );
}
