import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from "react";
import FigureViewer from "./FigureViewer";
import { QUESTIONS, type LessonJson, type QuestionKey } from "../data/lessons";
import { analysisHref } from "../data/analysis";
import {
  addSubmission,
  latestSubmission,
  loadDraft,
  saveDraft,
  type Student,
  type SubmissionRecord,
} from "../lib/storage";
import { wbMetrics } from "../lib/metrics";
import {
  applyViewRestoration,
  bindReturnTracking,
  readReturnSnapshot,
  stashReturnSnapshot,
} from "../lib/return-state";
import {
  acknowledgeCurrentVersion,
  bumpRevision,
  checkQuestionVersion,
  computeVerdict,
  subscribeRevision,
  type VersionVerdict,
} from "../lib/version";

interface Props {
  questionKey: QuestionKey;
  student: Student | null;
  caseNo?: number | null;
}

/** 改版锁定面板：旧草稿保留可见，明确未对新版核实，确认后才放行提交。 */
function VersionGate({
  verdict,
  hasFigure,
  onViewNewFigure,
  onConfirm,
}: {
  verdict: VersionVerdict;
  hasFigure: boolean;
  onViewNewFigure: () => void;
  onConfirm: () => void;
}) {
  const status = verdict.stale ? "stale" : verdict.acknowledged >= verdict.current && verdict.current > 1 ? "confirmed" : "current";
  return (
    <section
      id="version-gate"
      className={["version-gate", `version-gate-${status}`].join(" ")}
      data-gate-status={status}
      data-key={verdict.key}
      data-old-version={verdict.draftBase}
      data-new-version={verdict.current}
      aria-live="assertive"
    >
      {status === "stale" && (
        <>
          <h3 className="version-gate-title">
            ⚠️ 题图已换版（v{verdict.draftBase} → v{verdict.current}），当前答案尚未对新版核实
          </h3>
          <p id="version-banner" className="version-gate-text">
            出题人已在另一标签页更正《{verdict.key}》的题图。你刚才的草稿（{verdict.draftBase >= 1 ? `基于旧版 v${verdict.draftBase}` : "旧版"}）
            已原样保留在下方答案框中供查看；在确认核对新版题图之前，「交答案」保持锁定，不会把旧稿当作新版答案提交。
          </p>
          <div className="version-gate-actions">
            {hasFigure && (
              <button type="button" id="view-new-figure" className="btn btn-ghost" onClick={onViewNewFigure}>
                查看新版题图 v{verdict.current}
              </button>
            )}
            <button type="button" id="confirm" className="btn btn-primary" onClick={onConfirm}>
              确认继续答新版（我已核对新版题图）
            </button>
          </div>
          <p className="version-gate-meta" data-version-check>
            版本核对：本机修订 v{verdict.localRevision}
            {verdict.serverRevision != null ? ` · 服务端清单 v${verdict.serverRevision}` : " · 服务端清单未取到（以本机修订为准）"}
            {verdict.manifestMs != null ? ` · 清单往返 ${verdict.manifestMs} ms` : ""}
            {" · "}判定来源 {verdict.source}
          </p>
        </>
      )}
      {status === "confirmed" && (
        <>
          <h3 className="version-gate-title version-gate-ok">✅ 已确认基于新版题图 v{verdict.current} 继续作答</h3>
          <p id="version-banner" className="version-gate-text">
            旧草稿已确认可用于新版；你仍可在答案框中修改，修改会随草稿自动保存。
          </p>
        </>
      )}
      {status === "current" && (
        <p className="version-gate-current" data-version-current>
          题图版本 v{verdict.current} · 草稿与当前题图一致，可正常作答与提交。
        </p>
      )}
    </section>
  );
}

/**
 * 单题答题视图。App 以 key={questionKey} 挂载本组件：
 * 切题即整树重建，草稿初始值同步取自本题专属键，所有保存闭包都绑定当前题，
 * 从结构上杜绝旧版“迟到的 A19 续体把草稿填进 B19”的串题。
 * 答案框任何时候都不被题图/题面加载禁用；浏览器后退返回时先同步恢复光标与滚动，
 * 版本核对在后台进行，改版则锁定提交并要求显式确认。
 */
export default function QuestionView({ questionKey, student, caseNo = null }: Props) {
  const meta = QUESTIONS[questionKey];
  const [lesson, setLesson] = useState<LessonJson | null>(null);
  const [lessonFailed, setLessonFailed] = useState(false);
  const [draft, setDraft] = useState<string>(() => loadDraft(questionKey));
  const [status, setStatus] = useState<string>(() =>
    draft ? `已恢复本题本机草稿（${draft.length} 字），可直接续写` : "答案框已就绪，可以直接书写",
  );
  const [receipt, setReceipt] = useState<SubmissionRecord | null>(() => latestSubmission(questionKey));
  const [verdict, setVerdict] = useState<VersionVerdict>(() => computeVerdict(questionKey));
  // 若当前版本此前已确认（例如确认后又从书签/历史/关闭恢复重新进入），直接展示更正版。
  const [showV2, setShowV2] = useState<boolean>(
    () => verdict.acknowledged >= verdict.current && verdict.current > 1,
  );
  const saveCount = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const verdictRef = useRef<VersionVerdict>(verdict);
  verdictRef.current = verdict;

  useEffect(() => {
    wbMetrics.mark(`question:mount:${questionKey}`);
    // 文本框随首帧渲染且无 disabled —— “答案框可写”在任何网络等待之前成立。
    wbMetrics.mark(`answer:ready:${questionKey}`);
    let cancelled = false;
    const started = performance.now();
    fetch(`lessons/${questionKey}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<LessonJson>;
      })
      .then((data) => {
        if (cancelled) return;
        setLesson(data);
        wbMetrics.mark(`lesson:json:${questionKey}`, { ms: Math.round(performance.now() - started) });
      })
      .catch(() => {
        if (!cancelled) setLessonFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [questionKey]);

  // 后退/关闭恢复后的首帧：同步恢复光标与滚动（不等待版本核对或题图加载）。
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const result = applyViewRestoration(questionKey, el);
    wbMetrics.event("question:restore-layout", result);
  }, [questionKey]);

  // 持续跟踪光标/滚动 → localStorage 视图状态（关闭标签后重建用）；pagehide 立即 flush。
  useEffect(() => {
    return bindReturnTracking(
      questionKey,
      () => textareaRef.current,
      () => verdictRef.current?.current,
    );
  }, [questionKey]);

  // 版本核对：同步本地判定 + 异步服务端清单；订阅跨标签改版与 pageshow/可见性。
  useEffect(() => {
    const cancelCheck = checkQuestionVersion(questionKey, setVerdict);
    const unsubRev = subscribeRevision(questionKey, () => setVerdict(computeVerdict(questionKey)));
    const onPageShow = (event: PageTransitionEvent) => {
      const el = textareaRef.current;
      if (el) applyViewRestoration(questionKey, el);
      setVerdict(computeVerdict(questionKey));
      if (event.persisted) wbMetrics.event("return:bfcache-pageshow", { key: questionKey });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") setVerdict(computeVerdict(questionKey));
    };
    const onFigureReady = () => {
      // 分层图/v2 到达后布局高度变化，把滚动再校准到离开时的阅读位置。
      const snap = readReturnSnapshot(questionKey);
      if (snap) window.scrollTo(0, snap.scrollY);
    };
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("wb:figure-ready", onFigureReady);
    return () => {
      cancelCheck();
      unsubRev();
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("wb:figure-ready", onFigureReady);
    };
  }, [questionKey]);

  const persist = useCallback(
    (value: string) => {
      saveDraft(questionKey, value);
      // 同步草稿基准版本：未确认改版前保持旧版号；确认后 verdict.draftBase 已推进。
      try {
        window.localStorage.setItem(
          `practice-draft-version:${questionKey}`,
          String(verdictRef.current?.draftBase ?? 1),
        );
      } catch {
        /* ignore */
      }
      saveCount.current += 1;
      const n = saveCount.current;
      wbMetrics.mark(`draft:save:${questionKey}:${n}`);
      wbMetrics.event("draft-save", { key: questionKey, n, chars: value.length });
      if (n === 1) wbMetrics.mark(`draft:first:${questionKey}`);
      const clock = new Date().toLocaleTimeString("zh-CN", { hour12: false });
      setStatus(`草稿已自动保存 · ${questionKey} · ${clock}`);
    },
    [questionKey],
  );

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;
    setDraft(value);
    persist(value);
  };

  const onAnalysisClick = () => {
    // 真实导航离开前落精确快照（session 同标签历史 + local 跨关闭）。
    stashReturnSnapshot(questionKey, textareaRef.current, verdictRef.current?.current);
    wbMetrics.event("analysis:entry-click", { key: questionKey });
  };

  const onRevise = () => {
    const revision = bumpRevision(questionKey);
    setVerdict(computeVerdict(questionKey));
    setStatus(`出题人已更正本题题图至 v${revision}（另一标签页使用同一入口亦可）；返回答题页需核对新版。`);
  };

  const onViewNewFigure = () => {
    setShowV2(true);
    wbMetrics.event("version:view-new-figure", { key: questionKey, revision: verdict.current });
  };

  const onConfirm = () => {
    const next = acknowledgeCurrentVersion(questionKey);
    setVerdict(next);
    setShowV2(true);
    setStatus(`旧草稿已确认可用于新版题图 v${next.current}，现在可以继续填写并交答案。`);
    wbMetrics.mark(`version:confirm:${questionKey}`, { version: next.current });
  };

  const onSubmit = () => {
    if (verdict.stale) {
      setStatus("题图已换版且尚未确认核对：请先点击「确认继续答新版」后再交答案。");
      wbMetrics.event("submit:blocked-version", { key: questionKey, current: verdict.current });
      return;
    }
    if (!draft.trim()) {
      setStatus("还没有内容：请先在答案框写下答案，再交答案。");
      wbMetrics.event("submit:blocked-empty", { key: questionKey });
      return;
    }
    const record: SubmissionRecord = {
      key: questionKey,
      title: meta.title,
      text: draft,
      at: Date.now(),
      studentId: student?.id,
      studentName: student?.name,
    };
    addSubmission(record);
    setReceipt(record);
    wbMetrics.mark(`submit:${questionKey}`);
    wbMetrics.event("submitted", { key: questionKey, chars: draft.length, student: student?.id ?? null });
    setStatus(`已交答案 · ${questionKey}（署名：${student?.name ?? "本机学生"}）· 可在下方“已交答案核对”中查看`);
  };

  const placeholder =
    questionKey === "B19"
      ? "例如：3∶5 = 6∶10，两个比的比值都是 3/5，且前后项单位一致……"
      : questionKey === "A19"
        ? "先辨认两条参考线的线型与走向，再写出点 P（两线交点）的位置和理由……"
        : "用自己的话写下化简相同的比的方法与例子……";

  const gateLocked = verdict.stale;

  return (
    <article className="question-view" data-question={questionKey} data-answer-ready="true">
      <header className="q-header">
        <p className="q-kicker">
          {meta.book}册 · 第 {meta.no} 题 · 题号入口 {questionKey}
        </p>
        <h2 id="heading" className="q-heading">
          {lesson?.title ?? meta.title}
        </h2>
        <span className={["q-state-badge", receipt ? "is-done" : draft ? "is-draft" : "is-fresh"].join(" ")}>
          {receipt ? "已交答案" : draft ? "草稿已保存" : "未开始"}
        </span>
      </header>

      <div className="question-tools" role="toolbar" aria-label="出题人工具">
        {meta.hasFigure && (
          <button type="button" id="revise" className="btn btn-author" data-revise={questionKey} onClick={onRevise}>
            出题人更正本题题图
          </button>
        )}
        <span className="question-tools-hint">
          作答区「查看完整解析」是真实历史页，浏览器后退即恢复草稿 / 光标 / 阅读位置
        </span>
      </div>

      <section className="q-stem" aria-label="题干">
        <p id="prompt" className="q-prompt">
          {lesson?.prompt ?? meta.prompt}
        </p>
        {lessonFailed && <p className="q-load-error">题面数据暂时读取失败，已使用内置题面，作答不受影响。</p>}
      </section>

      {meta.hasFigure && (
        <FigureViewer
          variant={showV2 ? "corrected-v2" : "layers"}
          staleMark={gateLocked && !showV2}
          staleVersion={verdict.draftBase}
        />
      )}

      <VersionGate verdict={verdict} hasFigure={meta.hasFigure} onViewNewFigure={onViewNewFigure} onConfirm={onConfirm} />

      <section className="answer-section" aria-label="作答区">
        <label htmlFor="answer" className="answer-label">
          我的答案{student ? `（${student.name} · ${student.device}）` : "（本机平板模式 · 草稿只存本机）"}
        </label>
        <textarea
          id="answer"
          ref={textareaRef}
          className="answer-box"
          rows={5}
          value={draft}
          onChange={onChange}
          placeholder={placeholder}
          aria-label="我的答案"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <div className="answer-actions">
          <a
            id="analysis"
            className="btn btn-ghost analysis-entry"
            href={analysisHref(questionKey, caseNo)}
            data-analysis-entry={questionKey}
            onClick={onAnalysisClick}
          >
            查看完整解析
            <span className="analysis-entry-arrow" aria-hidden="true">↗</span>
          </a>
          <button
            id="submit"
            type="button"
            className="btn btn-primary"
            onClick={onSubmit}
            disabled={gateLocked}
            data-submit-locked={gateLocked ? "version" : undefined}
          >
            交答案
          </button>
          <output id="message" className="q-message" aria-live="polite">
            {status}
          </output>
        </div>
        {gateLocked && <p className="submit-lock-hint" id="submit-lock-hint">提交已锁定：请先在上方改版提示中确认已核对新版题图。</p>}
        {receipt && (
          <p className="receipt" data-receipt={questionKey}>
            <span className="receipt-label">最近回执</span>
            <code>
              {questionKey} | {receipt.text.slice(0, 80)}
              {receipt.text.length > 80 ? "…" : ""}
            </code>
          </p>
        )}
      </section>
    </article>
  );
}
