import { useEffect, useState } from "react";
import { useRoute } from "./lib/route";
import { getStudent, type Student } from "./lib/storage";
import { useStoreTick } from "./lib/useStoreTick";
import { wbMetrics } from "./lib/metrics";
import { installVersionApi } from "./lib/version";
import { TopNav, CatalogHome } from "./components/Catalog";
import QuestionView from "./components/QuestionView";
import AnalysisView from "./components/AnalysisView";
import ReviewPanel from "./components/ReviewPanel";
import StudentMenu from "./components/StudentMenu";
import MeasurePanel from "./components/MeasurePanel";

installVersionApi();

export default function App() {
  const { route, go } = useRoute();
  const [student, setStudent] = useState<Student | null>(() => getStudent());
  useStoreTick(); // 学生/草稿/提交变化时刷新目录状态点与署名

  useEffect(() => {
    wbMetrics.mark("app:mounted");
  }, []);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-text">
          <p className="app-kicker">课堂自练 · 本机草稿 · 解析入口与浏览器后退续答 · React + TypeScript + Vite 静态发布版</p>
          <h1>平板数学练习册</h1>
        </div>
        <StudentMenu student={student} onChange={setStudent} />
      </header>

      <TopNav active={route.key} go={go} />

      <main className="app-main">
        <div className="app-layout">
          <div className="app-primary">
            {route.view === "analysis" && route.key ? (
              <AnalysisView key={"analysis-" + route.key} questionKey={route.key} caseNo={route.caseNo} />
            ) : route.key ? (
              <QuestionView key={route.key} questionKey={route.key} student={student} caseNo={route.caseNo} />
            ) : (
              <CatalogHome go={go} />
            )}
            <ReviewPanel />
          </div>
          <aside className="app-aside" aria-label="使用说明">
            <section className="help-card">
              <h2>三种进入方式</h2>
              <ul>
                <li>上方目录按钮：甲册第 7 / 19 题、乙册第 19 题。</li>
                <li>首页「册别 + 题号」直达（甲 19 / 乙 19）。</li>
                <li>网址直达：<code>?key=B19</code>、<code>?key=A19</code>、<code>?key=A7</code>；完整解析加 <code>&amp;analysis=1</code>（兼容 <code>?case=2&amp;key=A19&amp;analysis=1</code>）。</li>
              </ul>
            </section>
            <section className="help-card">
              <h2>解析与后退续答</h2>
              <ul>
                <li>每题作答区有「查看完整解析」真实入口，进入独立历史页。</li>
                <li>按浏览器后退返回：草稿、光标、阅读位置立即恢复，350ms 内可继续输入。</li>
                <li>解析图走浏览器缓存，同版往返不重复完整传输。</li>
                <li>题图在另一标签页被更正时，返回会锁定提交：旧草稿保留可查看，确认核对新版后才能交。</li>
              </ul>
            </section>
            <section className="help-card">
              <h2>草稿与提交</h2>
              <ul>
                <li>每次输入即时写入浏览器 localStorage，键为 <code>practice-draft:&lt;题号&gt;</code>。</li>
                <li>甲册 A19 与乙册 B19 同号不同键，切题/沿历史返回各自恢复。</li>
                <li>「交答案」后在下方核对面板查看全部提交记录。</li>
              </ul>
            </section>
            <section className="help-card">
              <h2>几何题图怎么看</h2>
              <ul>
                <li>进甲册第 19 题先出轻量全图概览，答案框立即可写。</li>
                <li>点「参考线①／②」按需加载对应远距区域的全分辨率明细。</li>
                <li>回看走内存缓存，不重复传输；<code>?measure=1</code> 可看实时测量。</li>
              </ul>
            </section>
          </aside>
        </div>
      </main>

      <footer className="app-footer">
        <p>
          合成练习样本 · 题图与题面来自题目公开附件（geometry.svg 两条参考线线型原样保留；analysis.svg / geometry-v2.svg 为附件解析图与更正版）·
          本地验收：<code>npm run acceptance</code> 与 <code>npm run verify:analysis</code>
        </p>
      </footer>

      {route.measure && <MeasurePanel />}
    </div>
  );
}
