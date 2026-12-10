import { plotProblem } from "./plot";
import { showFormula } from "./math";

type Question = { title: string; prompt: string; image: string };

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const staticFile = (name: string) => "./lessons/" + name;
const draftKey = (key: string) => "practice-draft:" + key;
const revisionKey = (key: string) => "practice-revision:" + key;
const activeVersion = (key: string) => Number(localStorage.getItem(revisionKey(key)) ?? 1);
const keys = ["A7", "A19", "B19"];

export function openLesson(scenario: number, initial: string, analysis: boolean) {
  const start = keys.includes(initial) ? initial : "A7";
  if (analysis) {
    const view = byId<HTMLImageElement>("analysis-figure");
    view.onload = () => { byId("analysis-note").textContent = "解析图已打开 · " + start; };
    view.src = staticFile("analysis.svg");
    return;
  }

  let key = start;
  let generation = 0;
  let seenVersion = activeVersion(key);
  let composing = false;
  let needsReview = false;
  const answer = byId<HTMLTextAreaElement>("answer");
  const submit = byId<HTMLButtonElement>("submit");
  const diagram = byId("diagram");
  const loaded = new Map<string, Promise<Question>>();
  const images = new Map<string, Promise<Blob>>();
  const status = (message: string) => { byId("message").textContent = message; };

  function fetchDiagram(file: string) {
    if (!images.has(file)) {
      images.set(file, fetch(staticFile(file)).then(response => response.blob()));
    }
    return images.get(file)!;
  }

  async function open(next: string) {
    key = next;
    const own = ++generation;
    seenVersion = activeVersion(key);
    needsReview = false;
    byId<HTMLButtonElement>("confirm").hidden = true;
    answer.disabled = true;
    submit.disabled = true;
    byId("heading").textContent = next + " · 载入题目";
    diagram.hidden = true;
    status("等待题目");
    if (!loaded.has(next)) loaded.set(next, fetch(staticFile(next + ".json")).then(response => response.json()));
    const item = await loaded.get(next)!;
    if (generation !== own) return;
    byId("heading").textContent = item.title + " · 版 " + seenVersion;
    byId("prompt").textContent = item.prompt;
    const visual = await fetchDiagram("geometry.svg");
    if (item.image && visual) {
      const image = new Image();
      image.alt = "第 19 题的参考线和曲线图";
      image.src = URL.createObjectURL(visual);
      await image.decode();
      diagram.replaceChildren(image);
      diagram.hidden = false;
    }
    answer.value = localStorage.getItem(draftKey(next)) ?? "";
    answer.disabled = false;
    submit.disabled = false;
    status(answer.value ? "草稿已恢复" : "试着写下你的思路");
    previousSubmission();
    if (scenario === 2) byId<HTMLAnchorElement>("analysis").href = "?case=2&key=" + next + "&analysis=1";
  }

  for (const identity of keys) byId(identity).onclick = () => { void open(identity); };

  function save() {
    localStorage.setItem(draftKey(key), answer.value);
    localStorage.setItem("practice-draft-version:" + key, String(seenVersion));
    status("草稿已保存 · " + key);
  }

  function prepareHints(value: string) {
    if (scenario !== 1) return;
    const target = byId("hint-text");
    const note = key === "B19" ? "乙册符号说明：写出比值并说明单位。" : "甲册符号说明：相似图形对应边应同单位。";
    const hint = value.includes("∠") ? "角符号 ∠ 可保留。" : "可按题意输入角符号 ∠。";
    target.textContent = note + " " + hint;
    if (byId<HTMLDetailsElement>("hints").open) {
      const table = document.createElement("dl");
      target.append(table);
      for (let numerator = 1; numerator <= 24; numerator++) {
        for (let denominator = 25; denominator <= 52; denominator++) {
          const term = document.createElement("dt");
          term.textContent = numerator + " 比 " + denominator;
          const detail = document.createElement("dd");
          detail.textContent = "检查两项采用同一单位。";
          table.append(term, detail);
          if (term.offsetWidth < detail.offsetWidth) detail.style.paddingInlineStart = "12px";
        }
      }
    }
  }

  answer.addEventListener("compositionstart", () => { composing = true; });
  answer.addEventListener("compositionend", () => { composing = false; save(); prepareHints(answer.value); });
  answer.addEventListener("input", event => {
    save();
    prepareHints(answer.value);
  });

  let timerAllows = () => true;
  let record = (id: string) => {
    const receipt = id + " | " + answer.value;
    localStorage.setItem("practice-submitted:" + id, receipt);
    status("已交 · " + receipt);
  };
  const previousSubmission = () => {
    const receipt = localStorage.getItem("practice-submitted:" + key);
    if (receipt) status("已交 · " + receipt);
  };
  submit.onclick = () => {
    if (needsReview || !timerAllows()) return;
    record(key);
  };

  if (scenario === 2) {
    function refreshVersion() {
      return;
    }
    function stashPosition() {
      sessionStorage.setItem("practice-return:" + key, JSON.stringify({
        start:answer.selectionStart, end:answer.selectionEnd, scroll:window.scrollY,
      }));
    }
    window.addEventListener("pagehide", stashPosition);
    window.addEventListener("pageshow", event => {
      document.body.dataset.returned = String(event.persisted);
      refreshVersion();
    });
    byId("revise").onclick = () => {
      localStorage.setItem(revisionKey(key), String(activeVersion(key) + 1));
      status("当前题图已更正");
    };
    byId("confirm").onclick = async () => {
      const question = key;
      const correctedVersion = activeVersion(question);
      const revised = new Image();
      revised.alt = "更正后的第 19 题参考图";
      revised.src = staticFile(correctedVersion > 1 ? "geometry-v2.svg" : "geometry.svg");
      const item = await loaded.get(question)!;
      await revised.decode();
      if (key !== question || activeVersion(key) !== correctedVersion) return;
      diagram.replaceChildren(revised);
      diagram.hidden = false;
      seenVersion = correctedVersion;
      byId("heading").textContent = item.title + " · 版 " + seenVersion;
      needsReview = false;
      submit.disabled = false;
      byId<HTMLButtonElement>("confirm").hidden = true;
      localStorage.setItem("practice-draft-version:" + key, String(seenVersion));
      status("旧草稿已确认可用于版 " + seenVersion);
    };
  }

  if (scenario === 3) {
    plotProblem(byId("geometry"), answer, () => key, save);
  }
  if (scenario === 4) {
    showFormula(byId("formula"), byId("mathematics"));
  }
  if (scenario === 5) {
    let displaySeconds = 12;
    const limit = () => "practice-limit:" + key;
    const clock = byId("clock");
    const solveTime = () => Number(localStorage.getItem(limit()) ?? 0);
    function tick() {
      const last = solveTime();
      if (!last) { clock.textContent = "尚未开始"; submit.disabled = true; return; }
      displaySeconds -= 1;
      const left = Math.max(0, displaySeconds);
      clock.textContent = left ? "剩余 " + left + " 秒" : "本次已到时";
      submit.disabled = !left;
    }
    byId("start").onclick = () => {
      if (!solveTime()) localStorage.setItem(limit(), String(Date.now() + 12000));
      displaySeconds = 13;
      tick();
    };
    window.setInterval(tick, 1000);
    timerAllows = () => displaySeconds >= 1;
    const defaultRecord = record;
    record = id => {
      defaultRecord(id);
      localStorage.setItem("practice-count:" + id, String(Number(localStorage.getItem("practice-count:" + id) ?? 0) + 1));
    };
  }
  void open(start);
}
