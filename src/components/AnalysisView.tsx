import { useEffect, useRef, useState } from "react";
import { QUESTIONS, type QuestionKey } from "../data/lessons";
import { ANALYSIS_CONTENT, answerHref } from "../data/analysis";
import { wbMetrics } from "../lib/metrics";
import { subscribeRevision } from "../lib/version";

interface Props {
  questionKey: QuestionKey;
  caseNo: number | null;
}

type FigureState = "loading" | "ready" | "error" | "empty";

const ANALYSIS_SCROLL_PREFIX = "wb:analysis-scroll:";

/**
 * 完整解析页：由真实 URL（?key=K&analysis=1，兼容附件 ?case=2&…&analysis=1）打开，
 * 是浏览器历史中的独立条目；「回到练习」#back 是真实链接，浏览器后退同样回到答题页。
 * 解析图按版本缓存（服务端长缓存 + 浏览器 HTTP 缓存），往返不重复完整传输同版图。
 */
export default function AnalysisView({ questionKey, caseNo }: Props) {
  const meta = QUESTIONS[questionKey];
  const content = ANALYSIS_CONTENT[questionKey];
  const [figureState, setFigureState] = useState<FigureState>(content.figureSrc ? "loading" : "empty");
  const [note, setNote] = useState(content.figureSrc ? "解析图准备中…" : "本题为文字解析，无独立解析图");
  const [revisionNotice, setRevisionNotice] = useState<number | null>(null);
  const scrollRef = useRef(0);

  // 解析页自身的阅读位置也按题记忆（再次打开解析时回到上次滚动处）。
  useEffect(() => {
    wbMetrics.mark(`analysis:mount:${questionKey}`);
    try {
      const raw = window.localStorage.getItem(ANALYSIS_SCROLL_PREFIX + questionKey);
      if (raw) scrollRef.current = Number.parseInt(raw, 10) || 0;
    } catch {
      /* ignore */
    }
    const restoreTimer = window.setTimeout(() => window.scrollTo(0, scrollRef.current), 60);
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        try {
          window.localStorage.setItem(ANALYSIS_SCROLL_PREFIX + questionKey, String(Math.round(window.scrollY)));
        } catch {
          /* ignore */
        }
      });
    };
    const onHide = () => {
      try {
        window.localStorage.setItem(ANALYSIS_SCROLL_PREFIX + questionKey, String(Math.round(window.scrollY)));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", onHide);
    return () => {
      window.clearTimeout(restoreTimer);
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", onHide);
      onHide();
    };
  }, [questionKey]);

  // 学生停在解析页时，出题人可能在另一标签页更正本题题图。
  useEffect(() => {
    const unsub = subscribeRevision(questionKey, () => {
      const rev = Number.parseInt(window.localStorage.getItem("practice-revision:" + questionKey) ?? "1", 10) || 1;
      setRevisionNotice(rev);
      wbMetrics.event("analysis:revision-notice", { key: questionKey, revision: rev });
    });
    return unsub;
  }, [questionKey]);

  const onFigureLoad = () => {
    setFigureState("ready");
    setNote(`解析图已打开 · ${questionKey}`);
    wbMetrics.mark(`analysis:figure:ready:${questionKey}`);
    wbMetrics.event("analysis:figure-loaded", { key: questionKey, bytes: content.figureBytes });
  };
  const onFigureError = () => {
    setFigureState("error");
    setNote("解析图暂时读取失败，下方文字解析仍可阅读");
    wbMetrics.event("analysis:figure-error", { key: questionKey });
  };

  return (
    <article className="analysis-view" data-analysis-view={questionKey} data-analysis-state={figureState}>
      <header className="analysis-header">
        <p className="q-kicker">
          {meta.book}册 · 第 {meta.no} 题 · 题号入口 {questionKey} · 完整解析
        </p>
        <h2 id="analysis-heading" className="q-heading">{content.title}</h2>
        <p className="analysis-lead">{content.lead}</p>
      </header>

      {revisionNotice != null && (
        <div className="analysis-revision-notice" id="analysis-revision-notice" role="status" data-revision={revisionNotice}>
          出题人已在另一标签页更正本题题图（当前版本 v{revisionNotice}）。返回答题页后，你的旧草稿将保留供查看，
          并需确认已核对新版题图才能继续提交。
        </div>
      )}

      {content.figureSrc && (
        <section className="analysis-figure-card" aria-label="解析图">
          <div className="analysis-figure-wrap" data-analysis-figure-wrap>
            {figureState === "loading" && <div className="figure-skeleton">完整解析图加载中（浏览器缓存后往返不再重复传输）…</div>}
            <img
              id="analysis-figure"
              data-analysis-figure={questionKey}
              src={content.figureSrc}
              alt={content.figureAlt}
              onLoad={onFigureLoad}
              onError={onFigureError}
              style={{ visibility: figureState === "ready" ? "visible" : "hidden" }}
            />
            {figureState === "error" && <div className="figure-badge figure-badge-error">解析图加载失败</div>}
          </div>
          <p id="analysis-note" className="analysis-note" aria-live="polite">
            {note}
          </p>
          <p className="analysis-figure-meta">
            解析图资产 <code>{content.figureSrc}</code>
            {content.figureSha256 ? <> · SHA-256 <code>{content.figureSha256.slice(0, 16)}…</code></> : null}
            {" "}· {content.figureBytes.toLocaleString()} B；同版往返命中浏览器缓存时不重复完整传输。
          </p>
        </section>
      )}

      <section className="analysis-steps" aria-label="解析步骤">
        {content.steps.map((step) => (
          <div className="analysis-step" key={step.heading}>
            <h3>{step.heading}</h3>
            <p>{step.body}</p>
            {step.formula && <pre className="analysis-formula">{step.formula}</pre>}
          </div>
        ))}
        <div className="analysis-conclusion">
          <strong>结论：</strong>
          {content.conclusion}
        </div>
      </section>

      <nav className="analysis-return" aria-label="返回练习">
        <a id="back" className="btn btn-primary analysis-back-link" href={answerHref(questionKey, caseNo)}>
          ← 回到{meta.book}册第 {meta.no} 题继续作答
        </a>
        <p className="analysis-back-hint">
          也可以直接按浏览器后退键：草稿、光标与阅读位置会在 350ms 内恢复，可立即继续输入。
          顶部目录可切换到同号的另一册（{questionKey === "A19" ? "乙册 B19" : questionKey === "B19" ? "甲册 A19" : "甲册 A7"}）。
        </p>
      </nav>
    </article>
  );
}
