/**
 * 后退继续答题的位置恢复。
 *
 * 三层资料，按“浏览器还保留了什么”分工：
 * 1. 草稿正文：每次输入即时写入 `practice-draft:<KEY>`（localStorage），任何恢复路径
 *    都能拿到最新文本 —— 这是应用重建的部分。
 * 2. 精确光标/滚动快照：点「查看完整解析」（真实导航离开答题页）前写入
 *    sessionStorage `wb:return-snapshot:<KEY>`，同一标签页沿历史后退（含 bfcache 与
 *    整页重载）时优先使用，精确到 selectionStart/End 与 window.scrollY。
 * 3. 跨关闭的视图状态：光标/滚动在书写与滚动时节流写入 localStorage
 *    `wb:view-state:<KEY>`，并在 pagehide / 隐藏时 flush；标签关闭后从「最近关闭」
 *    恢复或重新打开时，sessionStorage 已随标签销毁，由这份 localStorage 重建。
 *
 * 恢复动作在答题视图首帧提交后的 layout effect 中同步完成：文本框首帧即带草稿值且
 * 从无 disabled，光标与滚动在任何版本核对网络等待之前恢复，保证 350ms 内可继续输入。
 */
import type { QuestionKey } from "../data/lessons";
import { wbMetrics } from "./metrics";

const VIEW_STATE_PREFIX = "wb:view-state:";
const RETURN_SNAPSHOT_PREFIX = "wb:return-snapshot:";

export interface ViewState {
  key: QuestionKey;
  selStart: number;
  selEnd: number;
  scrollX: number;
  scrollY: number;
  /** 记录时刻（Date.now，仅用于报告） */
  at: number;
  draftChars: number;
  /** 快照所依据的题图版本（便于报告核对） */
  figureRevision?: number;
}

function storageGet(kind: "local" | "session", key: string): string | null {
  try {
    return kind === "local" ? window.localStorage.getItem(key) : window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(kind: "local" | "session", key: string, value: string): void {
  try {
    if (kind === "local") window.localStorage.setItem(key, value);
    else window.sessionStorage.setItem(key, value);
  } catch {
    /* 存储不可用时恢复降级为草稿文本恢复 */
  }
}

function parseState(raw: string | null, key: QuestionKey): ViewState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ViewState;
    if (!parsed || parsed.key !== key) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function readViewState(key: QuestionKey): ViewState | null {
  return parseState(storageGet("local", VIEW_STATE_PREFIX + key), key);
}

export function readReturnSnapshot(key: QuestionKey): ViewState | null {
  // 同标签历史后退优先用离开解析前的精确快照；没有再退回跨关闭的视图状态。
  return (
    parseState(storageGet("session", RETURN_SNAPSHOT_PREFIX + key), key) ?? readViewState(key)
  );
}

function snapshotFromElement(key: QuestionKey, el: HTMLTextAreaElement, figureRevision?: number): ViewState {
  return {
    key,
    selStart: el.selectionStart ?? el.value.length,
    selEnd: el.selectionEnd ?? el.value.length,
    scrollX: window.scrollX || window.pageXOffset || 0,
    scrollY: window.scrollY || window.pageYOffset || 0,
    at: Date.now(),
    draftChars: el.value.length,
    figureRevision,
  };
}

/** 持续跟踪用：合并写入 localStorage 视图状态（节流由调用方或本函数处理）。 */
export function writeViewState(key: QuestionKey, state: ViewState): void {
  storageSet("local", VIEW_STATE_PREFIX + key, JSON.stringify(state));
}

/** 离开答题页去解析前调用：同时写 session 精确快照与 localStorage 视图状态。 */
export function stashReturnSnapshot(
  key: QuestionKey,
  el: HTMLTextAreaElement | null,
  figureRevision?: number,
): ViewState | null {
  if (!el) return null;
  const state = snapshotFromElement(key, el, figureRevision);
  storageSet("session", RETURN_SNAPSHOT_PREFIX + key, JSON.stringify(state));
  writeViewState(key, state);
  wbMetrics.event("return:stash", {
    key,
    selStart: state.selStart,
    selEnd: state.selEnd,
    scrollY: Math.round(state.scrollY),
  });
  return state;
}

export interface RestoreResult {
  via: "session-snapshot" | "local-view-state" | "none";
  selStart: number;
  selEnd: number;
  scrollY: number;
  /** 从该文档导航起点到“可继续输入”（聚焦+光标恢复完成）的毫秒数 */
  inputReadyMs: number;
  /** Navigation Timing 的导航类型（navigate / reload / back_forward） */
  navigationType: string;
}

declare global {
  interface Window {
    __WB_RETURN__?: { last: RestoreResult & { key: QuestionKey }; historyLength: number };
  }
}

/**
 * 把快照中的光标/滚动应用到文本框。可在挂载 layout effect 与 bfcache pageshow 时重复调用。
 * 不等待任何网络；返回实际应用结果并写入 window.__WB_RETURN__ 供验收脚本读取。
 */
export function applyViewRestoration(key: QuestionKey, el: HTMLTextAreaElement): RestoreResult {
  const sessionRaw = storageGet("session", RETURN_SNAPSHOT_PREFIX + key);
  const sessionState = parseState(sessionRaw, key);
  const localState = readViewState(key);
  const state = sessionState ?? localState;
  const via: RestoreResult["via"] = sessionState ? "session-snapshot" : localState ? "local-view-state" : "none";
  const inputReadyMs = Math.round(performance.now());

  let selStart = el.value.length;
  let selEnd = el.value.length;
  let scrollY = window.scrollY || 0;

  if (state && el.isConnected) {
    const len = el.value.length;
    selStart = Math.max(0, Math.min(state.selStart ?? len, len));
    selEnd = Math.max(selStart, Math.min(state.selEnd ?? selStart, len));
    scrollY = Math.max(0, state.scrollY || 0);
    // preventScroll：聚焦本身不得把页面滚回文本框，滚动位置以快照为准。
    try {
      el.focus({ preventScroll: true });
    } catch {
      el.focus();
    }
    try {
      el.setSelectionRange(selStart, selEnd);
    } catch {
      /* 个别浏览器对未挂载文本框抛错，忽略 */
    }
    window.scrollTo(0, scrollY);
    // 图片/字体可能在首帧后改变布局高度，下一帧与短延时再校准一次滚动。
    requestAnimationFrame(() => {
      if (el.isConnected) window.scrollTo(0, scrollY);
    });
    window.setTimeout(() => {
      if (el.isConnected) window.scrollTo(0, scrollY);
    }, 240);
  }

  const navEntry =
    typeof performance.getEntriesByType === "function"
      ? (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)
      : undefined;
  const result: RestoreResult = {
    via,
    selStart,
    selEnd,
    scrollY: Math.round(scrollY),
    inputReadyMs,
    navigationType: navEntry?.type ?? "navigate",
  };
  window.__WB_RETURN__ = { last: { key, ...result }, historyLength: window.history.length };
  if (via !== "none") {
    wbMetrics.mark(`return:input-ready:${key}`, { ...result });
    wbMetrics.event("return:applied", { key, ...result });
  }
  return result;
}

/** 在 effect 中绑定持续跟踪监听，返回清理函数。 */
export function bindReturnTracking(
  key: QuestionKey,
  getEl: () => HTMLTextAreaElement | null,
  getFigureRevision?: () => number | undefined,
): () => void {
  let saveTimer: number | null = null;
  let rafId: number | null = null;

  const flush = () => {
    const el = getEl();
    if (el) writeViewState(key, snapshotFromElement(key, el, getFigureRevision?.()));
  };
  const scheduleSave = () => {
    if (saveTimer !== null) return;
    saveTimer = window.setTimeout(() => {
      saveTimer = null;
      flush();
    }, 180);
  };
  const onSelection = () => scheduleSave();
  const onScroll = () => {
    if (rafId !== null) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      scheduleSave();
    });
  };
  const onPageHide = () => {
    // 任何离开方式（解析入口点击、书签/地址栏直达、关闭标签）都把最后光标/滚动
    // 同时写入 session 精确快照与 localStorage 视图状态。
    stashReturnSnapshot(key, el, getFigureRevision?.());
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") flush();
  };

  const el = getEl();
  el?.addEventListener("select", onSelection);
  el?.addEventListener("keyup", onSelection);
  el?.addEventListener("click", onSelection);
  el?.addEventListener("focus", onSelection);
  document.addEventListener("selectionchange", onSelection);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("pagehide", onPageHide);
  document.addEventListener("visibilitychange", onVisibility);

  return () => {
    el?.removeEventListener("select", onSelection);
    el?.removeEventListener("keyup", onSelection);
    el?.removeEventListener("click", onSelection);
    el?.removeEventListener("focus", onSelection);
    document.removeEventListener("selectionchange", onSelection);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("pagehide", onPageHide);
    document.removeEventListener("visibilitychange", onVisibility);
    if (saveTimer !== null) window.clearTimeout(saveTimer);
    if (rafId !== null) window.cancelAnimationFrame(rafId);
  };
}
