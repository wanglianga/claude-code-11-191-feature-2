import { useState } from "react";
import { QUESTION_ORDER, QUESTIONS, resolveQuestionInput, type QuestionKey } from "../data/lessons";
import { loadDraft, latestSubmission } from "../lib/storage";
import { useStoreTick } from "../lib/useStoreTick";
import { wbMetrics } from "../lib/metrics";

/** 常驻目录导航：三个题号入口，按钮 id 与公开样本约定一致（A7/A19/B19）。 */
export function TopNav({ active, go }: { active: QuestionKey | null; go: (key: QuestionKey) => void }) {
  useStoreTick();
  return (
    <nav className="top-nav" aria-label="题目目录">
      <span className="top-nav-title">练习册目录</span>
      <div className="top-nav-buttons">
        {QUESTION_ORDER.map((key) => {
          const meta = QUESTIONS[key];
          const hasDraft = loadDraft(key).length > 0;
          const submitted = latestSubmission(key);
          return (
            <button
              key={key}
              id={key}
              type="button"
              className={["nav-q-btn", active === key ? "is-current" : ""].join(" ")}
              aria-current={active === key ? "page" : undefined}
              onClick={() => {
                wbMetrics.mark(`nav:click:${key}`);
                go(key);
              }}
            >
              <span className="nav-q-label">{meta.label}</span>
              <span className="nav-q-status" aria-hidden="true">
                {submitted ? <span className="dot dot-done" title="已交答案" /> : hasDraft ? <span className="dot dot-draft" title="有草稿" /> : <span className="dot dot-empty" />}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/** 首页目录：大卡片入口 + 题号直达（册别 + 题号）。 */
export function CatalogHome({ go }: { go: (key: QuestionKey) => void }) {
  useStoreTick();
  const [book, setBook] = useState<"甲" | "乙">("乙");
  const [no, setNo] = useState("19");
  const [jumpError, setJumpError] = useState<string | null>(null);

  function jump(event: React.FormEvent) {
    event.preventDefault();
    const resolved = resolveQuestionInput(book, no);
    if (!resolved) {
      setJumpError(`题库当前提供：甲册第 7、19 题，乙册第 19 题。请检查册别与题号（输入：${book}册 ${no || "?"}）。`);
      wbMetrics.event("jump:invalid", { book, no });
      return;
    }
    setJumpError(null);
    wbMetrics.mark(`nav:jump:${resolved}`);
    go(resolved);
  }

  return (
    <section className="catalog-home" aria-label="目录与题号入口">
      <div className="catalog-intro">
        <h2>从目录或题号直接进入答题</h2>
        <p>
          平板上点题号即可作答；草稿按「册别 + 题号」分别保存在本机，切换题目再回来不会串题。
          甲册第 19 题含分层几何题图，乙册第 19 题为文字题，两题同号但草稿各自独立。
        </p>
      </div>

      <form className="jump-entry" onSubmit={jump} role="search" aria-label="按册别和题号直达">
        <label htmlFor="jump-book">册别</label>
        <select id="jump-book" value={book} onChange={(e) => setBook(e.target.value as "甲" | "乙")}>
          <option value="甲">甲册</option>
          <option value="乙">乙册</option>
        </select>
        <label htmlFor="jump-no">题号</label>
        <input
          id="jump-no"
          inputMode="numeric"
          pattern="[0-9]*"
          value={no}
          onChange={(e) => setNo(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
          placeholder="如 19"
          aria-describedby={jumpError ? "jump-error" : undefined}
        />
        <button type="submit" className="btn btn-primary">
          进入该题
        </button>
        {jumpError && (
          <p id="jump-error" className="jump-error" role="alert">
            {jumpError}
          </p>
        )}
      </form>

      <div className="catalog-cards">
        {QUESTION_ORDER.map((key) => {
          const meta = QUESTIONS[key];
          const draft = loadDraft(key);
          const submitted = latestSubmission(key);
          return (
            <button
              key={key}
              type="button"
              className="catalog-card"
              data-entry={key}
              onClick={() => {
                wbMetrics.mark(`nav:card:${key}`);
                go(key);
              }}
            >
              <span className="catalog-card-book">{meta.book}册 · 第 {meta.no} 题</span>
              <span className="catalog-card-title">{meta.title}</span>
              <span className="catalog-card-prompt">{meta.prompt}</span>
              <span className="catalog-card-tags">
                {meta.hasFigure ? <span className="tag tag-figure">几何题图 · 两条参考线</span> : <span className="tag tag-text">文字题</span>}
                {submitted ? (
                  <span className="tag tag-done">已交答案</span>
                ) : draft ? (
                  <span className="tag tag-draft">草稿 {draft.length} 字</span>
                ) : (
                  <span className="tag tag-empty">未作答</span>
                )}
              </span>
              <span className="catalog-card-cta">进入答题 →</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
