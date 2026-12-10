import { useEffect, useRef, useState } from "react";
import { DEMO_ACCOUNTS } from "../data/lessons";
import { getStudent, setStudent, type Student } from "../lib/storage";

/**
 * 可选的本机演示学生切换（纯前端 mock，无后端）。
 * 不登录也能以“本机平板”模式完成全部答题与验收；测试账号见 README。
 */
export default function StudentMenu({ student, onChange }: { student: Student | null; onChange: (s: Student | null) => void }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function login(id: string) {
    const account = DEMO_ACCOUNTS.find((a) => a.id === id);
    if (!account) return;
    if (password !== account.password) {
      setError(`口令不正确：演示账号口令为 ${account.password}（也可直接点账号卡片登录）。`);
      return;
    }
    const s: Student = { id: account.id, name: account.name, device: account.device };
    setStudent(s);
    onChange(s);
    setError(null);
    setOpen(false);
  }

  function quickLogin(id: string) {
    const account = DEMO_ACCOUNTS.find((a) => a.id === id);
    if (!account) return;
    const s: Student = { id: account.id, name: account.name, device: account.device };
    setStudent(s);
    onChange(s);
    setError(null);
    setOpen(false);
  }

  function logout() {
    setStudent(null);
    onChange(null);
    setPassword("");
  }

  return (
    <div className="student-menu" ref={panelRef}>
      <button
        type="button"
        className="student-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        data-student-trigger
      >
        <span className="student-avatar" aria-hidden="true">
          {student ? student.name.slice(0, 1) : "机"}
        </span>
        <span className="student-label">
          {student ? `${student.name} · ${student.device}` : "本机平板（免登录）"}
        </span>
        <span className="student-caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="student-panel" role="dialog" aria-label="选择演示学生账号" data-student-panel>
          <p className="student-panel-note">本机演示账号（仅用于提交署名与 README 测试账号核对，草稿仍按题号存在本机）：</p>
          <div className="student-accounts">
            {DEMO_ACCOUNTS.map((a) => (
              <div className="student-account" key={a.id}>
                <div>
                  <strong>{a.name}</strong>
                  <code>{a.id}</code>
                  <span className="student-device">{a.device}</span>
                </div>
                <button type="button" className="btn btn-small" data-student-login={a.id} onClick={() => quickLogin(a.id)}>
                  以该账号进入
                </button>
              </div>
            ))}
          </div>
          <form
            className="student-password"
            onSubmit={(e) => {
              e.preventDefault();
              const first = DEMO_ACCOUNTS[0];
              login(first.id);
            }}
          >
            <label htmlFor="student-pwd">口令登录（student01）</label>
            <div className="student-pwd-row">
              <input
                id="student-pwd"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="workbook123"
                autoComplete="off"
              />
              <button type="submit" className="btn btn-small">
                登录
              </button>
            </div>
            {error && <p className="jump-error" role="alert">{error}</p>}
          </form>
          {student && (
            <button type="button" className="btn btn-ghost btn-small" onClick={logout} data-student-logout>
              退出，回到本机平板模式
            </button>
          )}
          <p className="student-panel-hint">验证脚本使用空缓存匿名会话，不依赖登录。</p>
        </div>
      )}
    </div>
  );
}

export function currentStudent(): Student | null {
  return getStudent();
}
