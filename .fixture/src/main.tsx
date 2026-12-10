import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { openLesson } from "./lesson";
import "./style.css";

const query = new URLSearchParams(location.search);
const scenario = Number(query.get("case") ?? "0");
const initial = query.get("key") ?? "A7";
const analysis = query.has("analysis");

function App() {
  useEffect(() => { openLesson(scenario, initial, analysis); }, []);
  return (
    <main data-scenario={scenario}>
      <header><p>课堂自练 · 本机草稿</p><h1>平板数学练习册</h1></header>
      {analysis ? (
        <section aria-label="完整解析">
          <h2>题目解析 · {initial}</h2>
          <p id="analysis-note">准备题图</p><img id="analysis-figure" alt="几何问题的完整解析图" />
          <p><a id="back" href={"?case=2&key=" + initial}>回到练习</a></p>
        </section>
      ) : (
        <>
          <nav aria-label="题目目录">
            <button id="A7">甲册第 7 题</button><button id="A19">甲册第 19 题</button>
            <button id="B19">乙册第 19 题</button>
          </nav>
          <output id="heading">准备题目</output>
          <section id="exercise" aria-label="题目">
            <p id="prompt">读取题目</p><div id="diagram" hidden />
            {scenario === 2 && <p><a id="analysis" href="?case=2&key=A19&analysis=1">查看完整解析</a> <button id="revise">更正本题题图</button></p>}
            {scenario === 3 && <section id="geometry">
              <canvas id="plot" width="560" height="280" aria-label="可拖动的参考点图" />
              <button id="scale">放大</button><button id="pan">平移</button>
              <button id="pin">保存图中位置</button><p id="location" />
            </section>}
            {scenario === 4 && <section id="mathematics">
              <button id="large">大字模式</button><button id="short">查看短式</button>
              <button id="long">查看长式</button><div id="formula" aria-label="公式" />
            </section>}
            {scenario === 5 && <section aria-label="限时练习">
              <button id="start">开始限时练习</button><output id="clock" />
            </section>}
          </section>
          <label htmlFor="answer">我的答案</label>
          <textarea id="answer" aria-label="我的答案" rows={4} disabled />
          <p>
            <button id="submit" disabled>交答案</button>
            <button id="confirm" hidden>确认继续答新版</button>
            <output id="message" aria-live="polite">尚未作答</output>
          </p>
          {scenario === 1 && <details id="hints"><summary>证明符号提示</summary><p id="hint-text">等待答案</p></details>}
        </>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
