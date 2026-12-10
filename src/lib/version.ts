/**
 * 题图版本与改版核对（本题核心）。
 *
 * 版本通道与公开附件样本 case=2 的约定保持一致：
 * - `practice-revision:<KEY>`：出题人侧当前题图版本号（缺省 1）。另一标签页点
 *   「更正本题题图」或外部脚本写入该键 +1，同源标签页通过 `storage` 事件 /
 *   BroadcastChannel 即时收到；返回答题页时再做一次同步读取 + 服务端清单核对。
 * - `practice-draft-version:<KEY>`：草稿文本所基于的题图版本。学生在旧版上书写时
 *   不推进该版本；只有显式「确认已核对新版」后才写到当前版本。
 * - `wb:version-ack:<KEY>`：学生已确认核对过的版本（本机），用于关闭标签后恢复时
 *   仍能判断“是否已对新版核实”。
 *
 * 改版判定：草稿基准版本 < 当前版本（本机修订与服务端清单取大）且尚未确认当前版
 * 时，答题页锁定提交并保留旧草稿供查看。版本检查绝不阻塞答案框首帧与光标恢复。
 */
import type { QuestionKey } from "../data/lessons";
import { wbMetrics } from "./metrics";

export const REVISION_PREFIX = "practice-revision:";
export const DRAFT_VERSION_PREFIX = "practice-draft-version:";
export const ACK_PREFIX = "wb:version-ack:";
export const VERSION_CHANNEL = "wb-figure-version";
export const REVISION_CHANGED_EVENT = "wb-revision-changed";
export const VERSION_MANIFEST_URL = "lessons/figure-versions.json";

export interface VersionManifestQuestion {
  key: QuestionKey;
  revision: number;
  hasFigure: boolean;
  currentFigure: string | null;
  canonicalFigure?: string;
  correctedFigureV2?: string;
  analysisFigure?: string | null;
  canonicalSha256?: string;
  correctedSha256?: string;
  analysisSha256?: string;
  analysisBytes?: number;
}

export interface VersionManifest {
  schema: string;
  updatedAt?: string;
  questions: Partial<Record<QuestionKey, VersionManifestQuestion>>;
}

export interface VersionVerdict {
  key: QuestionKey;
  /** 本机出题人修订号（同步可读，跨标签即时） */
  localRevision: number;
  /** 服务端清单基线版本（核对失败为 null） */
  serverRevision: number | null;
  /** 判定使用的当前版本 = max(local, server) */
  current: number;
  /** 草稿所基于的版本 */
  draftBase: number;
  /** 学生已确认核对的版本 */
  acknowledged: number;
  /** 是否处于“旧草稿未对新版核实”的锁定态 */
  stale: boolean;
  /** 本次判定的数据来源 */
  source: "local" | "manifest" | "combined";
  /** 服务端版本核对耗时（毫秒，仅清单往返；本地读取为 0） */
  manifestMs: number | null;
  checkedAt: number;
}

function readInt(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw == null || raw === "") return fallback;
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) && n >= 1 ? n : fallback;
  } catch {
    return fallback;
  }
}

function writeInt(key: string, value: number): void {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    /* 隐私模式等场景下版本信号失败不应阻断答题 */
  }
}

export function revisionKey(key: QuestionKey): string {
  return REVISION_PREFIX + key;
}

export function getLocalRevision(key: QuestionKey): number {
  return readInt(revisionKey(key), 1);
}

export function getDraftBaseVersion(key: QuestionKey): number {
  return readInt(DRAFT_VERSION_PREFIX + key, 1);
}

export function setDraftBaseVersion(key: QuestionKey, version: number): void {
  writeInt(DRAFT_VERSION_PREFIX + key, version);
}

export function getAcknowledgedVersion(key: QuestionKey): number {
  return readInt(ACK_PREFIX + key, 0);
}

export function setAcknowledgedVersion(key: QuestionKey, version: number): void {
  writeInt(ACK_PREFIX + key, version);
}

/** 出题人在任意标签页更正题图：版本 +1，写 localStorage 并广播给同源其他文档。 */
export function bumpRevision(key: QuestionKey): number {
  const next = getLocalRevision(key) + 1;
  writeInt(revisionKey(key), next);
  try {
    const channel = new BroadcastChannel(VERSION_CHANNEL);
    channel.postMessage({ type: "revision", key, revision: next, at: Date.now() });
    channel.close();
  } catch {
    /* BroadcastChannel 不可用时仍有 storage 事件与本页自定义事件 */
  }
  window.dispatchEvent(new CustomEvent(REVISION_CHANGED_EVENT, { detail: { key, revision: next } }));
  wbMetrics.event("version:revise", { key, revision: next });
  return next;
}

let manifestPromise: Promise<VersionManifest | null> | null = null;

/** 拉取服务端版本清单（会话内去重；失败返回 null，本地修订仍是权威信号）。 */
export function fetchVersionManifest(): Promise<VersionManifest | null> {
  if (!manifestPromise) {
    const started = performance.now();
    manifestPromise = fetch(VERSION_MANIFEST_URL, { headers: { Accept: "application/json" }, cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<VersionManifest>;
      })
      .then((manifest) => {
        wbMetrics.mark("version:manifest:ok", { ms: Math.round(performance.now() - started) });
        return manifest;
      })
      .catch((err) => {
        wbMetrics.event("version:manifest:error", { message: err instanceof Error ? err.message : String(err) });
        manifestPromise = null; // 允许后续重试
        return null;
      });
  }
  return manifestPromise;
}

export function computeVerdict(
  key: QuestionKey,
  opts: { serverRevision?: number | null; manifestMs?: number | null } = {},
): VersionVerdict {
  const localRevision = getLocalRevision(key);
  const serverRevision = opts.serverRevision ?? null;
  const current = Math.max(localRevision, serverRevision ?? 1);
  const draftBase = getDraftBaseVersion(key);
  const acknowledged = getAcknowledgedVersion(key);
  const stale = draftBase < current && acknowledged < current;
  const source: VersionVerdict["source"] =
    serverRevision == null ? "local" : localRevision >= serverRevision ? "combined" : "manifest";
  return {
    key,
    localRevision,
    serverRevision,
    current,
    draftBase,
    acknowledged,
    stale,
    source,
    manifestMs: opts.manifestMs ?? null,
    checkedAt: Date.now(),
  };
}

/**
 * 版本核对：先同步给出本地判定（答题页首帧/光标恢复不等待网络），
 * 再异步拉清单合并服务端基线；两次结果都通过回调上报。返回取消函数。
 */
export function checkQuestionVersion(
  key: QuestionKey,
  onVerdict: (v: VersionVerdict) => void,
): () => void {
  let cancelled = false;
  wbMetrics.mark(`version:check:start:${key}`);
  const t0 = performance.now();
  const local = computeVerdict(key);
  wbMetrics.event("version:verdict", { key, phase: "local", stale: local.stale, current: local.current });
  onVerdict(local);

  void fetchVersionManifest().then((manifest) => {
    if (cancelled) return;
    const ms = Math.round(performance.now() - t0);
    const serverRevision = manifest?.questions?.[key]?.revision ?? null;
    const verdict = computeVerdict(key, { serverRevision, manifestMs: ms });
    wbMetrics.mark(`version:check:done:${key}`, { ms });
    wbMetrics.event("version:verdict", {
      key,
      phase: "manifest",
      stale: verdict.stale,
      current: verdict.current,
      checkMs: ms,
      source: verdict.source,
    });
    onVerdict(verdict);
  });

  return () => {
    cancelled = true;
  };
}

/** 订阅本题版本变化：跨标签 storage 事件、BroadcastChannel、本页更正事件。 */
export function subscribeRevision(key: QuestionKey, listener: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === revisionKey(key)) listener();
  };
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(VERSION_CHANNEL);
    channel.onmessage = (e: MessageEvent) => {
      if (e.data?.type === "revision" && e.data?.key === key) listener();
    };
  } catch {
    channel = null;
  }
  const onLocal = (e: Event) => {
    const detail = (e as CustomEvent<{ key?: QuestionKey }>).detail;
    if (!detail?.key || detail.key === key) listener();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(REVISION_CHANGED_EVENT, onLocal);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(REVISION_CHANGED_EVENT, onLocal);
    channel?.close();
  };
}

/** 学生确认已核对新版：记录确认版本、把草稿基准推进到当前版本。 */
export function acknowledgeCurrentVersion(key: QuestionKey): VersionVerdict {
  const verdict = computeVerdict(key);
  setAcknowledgedVersion(key, verdict.current);
  setDraftBaseVersion(key, verdict.current);
  wbMetrics.event("version:acknowledge", { key, version: verdict.current });
  return computeVerdict(key);
}

export interface WbVersionApi {
  getRevision: typeof getLocalRevision;
  bumpRevision: typeof bumpRevision;
  verdict: (key: QuestionKey) => VersionVerdict;
  manifest: typeof fetchVersionManifest;
}

declare global {
  interface Window {
    __WB_VER__?: WbVersionApi;
  }
}

export function installVersionApi(): void {
  window.__WB_VER__ = {
    getRevision: getLocalRevision,
    bumpRevision,
    verdict: (key) => computeVerdict(key),
    manifest: fetchVersionManifest,
  };
}
