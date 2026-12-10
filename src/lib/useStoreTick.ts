import { useSyncExternalStore } from "react";
import { subscribeStore } from "./storage";

/** 存储变化（草稿保存 / 提交 / 切换学生）后触发重渲染。 */
export function useStoreTick(): number {
  return useSyncExternalStore(
    subscribeStore,
    () => storeVersion,
    () => 0,
  );
}

let storeVersion = 0;
// storage.ts 的事件在窗口上派发；这里用一个轻量桥接递增版本号。
window.addEventListener("wb-store-change", () => {
  storeVersion += 1;
});
window.addEventListener("storage", () => {
  storeVersion += 1;
});
