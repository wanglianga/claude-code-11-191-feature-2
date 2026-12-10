import { useCallback, useEffect, useState } from "react";
import { QUESTION_ORDER, type QuestionKey } from "../data/lessons";
import { wbMetrics } from "./metrics";

export type RouteView = "home" | "answer" | "analysis";

export interface RouteState {
  /** 题目上下文（答题页或解析页都带 key；首页为 null） */
  key: QuestionKey | null;
  view: RouteView;
  /** URL 是否显式要求完整解析（?analysis=1，兼容附件 ?case=2&...&analysis=1） */
  analysis: boolean;
  /** 附件样本扩展入口编号 ?case=1..5（本题解析/改版流程使用 case=2 的契约） */
  caseNo: number | null;
  measure: boolean;
}

function parseKey(value: string | null): QuestionKey | null {
  if (value && (QUESTION_ORDER as readonly string[]).includes(value)) return value as QuestionKey;
  return null;
}

export function parseRoute(search: string): RouteState {
  const params = new URLSearchParams(search);
  const key = parseKey(params.get("key"));
  const analysis = params.get("analysis") === "1" || params.get("view") === "analysis";
  const caseRaw = params.get("case");
  const caseNo = caseRaw != null && /^\d+$/.test(caseRaw) ? Number.parseInt(caseRaw, 10) : null;
  return {
    key,
    analysis,
    caseNo,
    view: analysis ? "analysis" : key ? "answer" : "home",
    measure: params.has("measure"),
  };
}

/**
 * 轻量 query 路由：?key=A19|B19|A7 与 ?key=...&analysis=1。
 * 目录/题号入口为同页 pushState（不重载）；「查看完整解析」与「回到练习」是真实
 * <a> 导航（整页文档 + 真实历史条目），这样浏览器后退/书签/最近关闭恢复都走真实
 * 浏览器历史，答题视图再用本地快照恢复光标与草稿。
 */
export function useRoute(): { route: RouteState; go: (key: QuestionKey | null) => void } {
  const [route, setRoute] = useState<RouteState>(() => parseRoute(window.location.search));

  useEffect(() => {
    const onPop = () => {
      const next = parseRoute(window.location.search);
      setRoute(next);
      wbMetrics.event("route:popstate", { key: next.key, view: next.view });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = useCallback((key: QuestionKey | null) => {
    const url = new URL(window.location.href);
    if (key) url.searchParams.set("key", key);
    else url.searchParams.delete("key");
    // 目录导航始终回到答题视图，清掉解析标记与 case 扩展参数。
    url.searchParams.delete("analysis");
    url.searchParams.delete("case");
    window.history.pushState({}, "", url);
    wbMetrics.mark("nav:go:" + (key ?? "home"));
    setRoute(parseRoute(url.search));
  }, []);

  return { route, go };
}
