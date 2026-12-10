import { listSubmissions } from "../lib/storage";
import { useStoreTick } from "../lib/useStoreTick";

/** 已交答案核对：按时间倒序展示本机全部提交，跨题（A7/A19/B19）可查。 */
export default function ReviewPanel() {
  useStoreTick();
  const records = listSubmissions();

  return (
    <section className="review-panel" aria-label="已交答案核对" data-review-panel>
      <header className="review-header">
        <h2>已交答案核对</h2>
        <span className="review-count">{records.length} 条提交记录（仅保存在本机浏览器）</span>
      </header>
      {records.length === 0 ? (
        <p className="review-empty" data-review-empty>
          还没有交过答案。在任意题目写好后点「交答案」，这里会按题列出可核对的内容与时间。
        </p>
      ) : (
        <ol className="review-list" data-review-list>
          {records.map((r) => (
            <li className="review-item" key={`${r.key}-${r.at}`} data-review-item={r.key}>
              <header className="review-item-head">
                <strong className="review-item-title">{r.title}</strong>
                <time dateTime={new Date(r.at).toISOString()}>
                  {new Date(r.at).toLocaleString("zh-CN", { hour12: false })}
                </time>
                {r.studentName && <span className="tag tag-student">{r.studentName}</span>}
              </header>
              <p className="review-text">{r.text}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
