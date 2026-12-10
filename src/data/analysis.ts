/**
 * 各题「完整解析」内容。解析图资产来自题目公开附件：
 * - A19：`lessons/analysis.svg`（附件原样解析图，SHA-256 86b144a5…c77），
 *   含两条 #16516c 参考线与波线族；
 * - B19：`figure/b19-analysis.svg`（本交付按题意绘制的比例分格解析图，约 2.5 KB）。
 */
import type { QuestionKey } from "./lessons";

export interface AnalysisStep {
  heading: string;
  body: string;
  formula?: string;
}

export interface AnalysisContent {
  key: QuestionKey;
  title: string;
  lead: string;
  /** 解析图 URL（相对站点根，与题库 fetch 同约定） */
  figureSrc: string;
  figureAlt: string;
  figureBytes: number;
  figureSha256?: string;
  steps: AnalysisStep[];
  conclusion: string;
}

export const ANALYSIS_CONTENT: Record<QuestionKey, AnalysisContent> = {
  A19: {
    key: "A19",
    title: "甲册第 19 题 · 完整解析",
    lead: "点 P 要同时落在两条参考线上，因此 P 就是两条直线的交点。先用两端点写出两条参考线的方程，再联立求解。",
    figureSrc: "lessons/analysis.svg",
    figureAlt: "甲册第 19 题完整解析图：浅色波线族上叠加两条深青色参考线，标题 analysis · A19",
    figureBytes: 1_084_163,
    figureSha256: "86b144a54206af60d0cce37a78dc424327b79d8bc3e553376b7dc442783b14c77",
    steps: [
      {
        heading: "① 读准两条参考线的端点与线型",
        body: "两条参考线均为 #16516c 深青实线、stroke-width=4：线①（上升／）端点为 (32,380) 与 (520,58)；线②（下降＼）端点为 (32,58) 与 (520,380)。纵轴向下为正，所以“上升／”在画布坐标里斜率为负。",
      },
      {
        heading: "② 写出线①的方程",
        body: "斜率 k₁ = (58 − 380) / (520 − 32) = −322 / 488 ≈ −0.660。代入端点 (32,380)：y − 380 = −0.660(x − 32)，整理得 y ≈ −0.660x + 401.1。",
        formula: "L1: y = −(322/488)x + 19572/488 ≈ −0.660x + 401.1",
      },
      {
        heading: "③ 写出线②的方程",
        body: "斜率 k₂ = (380 − 58) / (520 − 32) = 322 / 488 ≈ +0.660。代入端点 (32,58)：y − 58 = 0.660(x − 32)，整理得 y ≈ 0.660x + 36.9。",
        formula: "L2: y = (322/488)x + 1804/488 ≈ 0.660x + 36.9",
      },
      {
        heading: "④ 联立求交点 P",
        body: "令两式相等：−0.660x + 401.1 = 0.660x + 36.9，得 1.320x ≈ 364.2，x ≈ 276；代回得 y ≈ 219。与分层图交点窗口 [176,129,200,180] 的中心 (276,219) 一致。",
        formula: "P ≈ (276, 219)（画布坐标，单位与题图一致）",
      },
      {
        heading: "⑤ 作答要点",
        body: "说明 P 是两条参考线的公共点；写出两条线走向相反、斜率互为相反数；给出交点坐标并说明可在「交点 P」放大层中核对。若题图被出题人更正为 v2，波线族数据变化但两条参考线端点不变时结论仍需以新版图重新核对。",
      },
    ],
    conclusion: "点 P 约在图中中央 (276,219) 处，即两条 #16516c 参考线的交点；这也是本练习册分层查看器「交点 P」窗口对准的位置。",
  },
  B19: {
    key: "B19",
    title: "乙册第 19 题 · 完整解析",
    lead: "题目要求写出一个与给定条件相符的比例并解释理由。关键是比值相等、前后项单位一致，并用交叉相乘检验。",
    figureSrc: "figure/b19-analysis.svg",
    figureAlt: "乙册第 19 题比例解析图：3 比 5 的五格条与 6 比 10 的十格条涂色份数对应，交叉相乘 3×10=5×6=30",
    figureBytes: 2497,
    steps: [
      {
        heading: "① 确定一个简单比",
        body: "取 3∶5（前项 3 份、后项 5 份），比值为 3/5 = 0.6。两项都表示同类量（如厘米或格数），单位一致。",
        formula: "3 ∶ 5 = 3/5",
      },
      {
        heading: "② 用比的基本性质等价放大",
        body: "比的前项和后项同时乘同一个非零数，比值不变。同时乘 2 得到 6∶10：3×2=6，5×2=10。",
        formula: "3 ∶ 5 = (3×2) ∶ (5×2) = 6 ∶ 10",
      },
      {
        heading: "③ 交叉相乘检验",
        body: "对 a∶b = c∶d，若 ad = bc 则两比相等。这里 3×10 = 30，5×6 = 30，交叉积相等。",
        formula: "3 × 10 = 5 × 6 = 30",
      },
      {
        heading: "④ 解释理由与单位",
        body: "两个比的比值都是 3/5；每一格代表相同单位，涂色份数 3 对 5、6 对 10 只是把每一份再平分，总量关系不变。作答时写明比值、等价变形和单位一致即可。",
      },
    ],
    conclusion: "可写 3∶5 = 6∶10，两个比的比值都是 3/5，且前后项单位一致、交叉相乘相等。",
  },
  A7: {
    key: "A7",
    title: "甲册第 7 题 · 完整解析",
    lead: "化简相同的比，就是把前项和后项同时除以它们的最大公因数，使两项成为互质整数。",
    figureSrc: "",
    figureAlt: "",
    figureBytes: 0,
    steps: [
      {
        heading: "① 找最大公因数",
        body: "例如 12∶18，12 与 18 的公因数有 1、2、3、6，最大公因数是 6。",
        formula: "gcd(12, 18) = 6",
      },
      {
        heading: "② 同时除以最大公因数",
        body: "12÷6=2，18÷6=3，得到最简比 2∶3；比值 2/3 与原比 12/18 相等。",
        formula: "12 ∶ 18 = (12÷6) ∶ (18÷6) = 2 ∶ 3",
      },
      {
        heading: "③ 检查与说明",
        body: "化简后前项后项互质（最大公因数为 1）；若比中含小数或分数，先同乘 10 的幂或分母的最小公倍数化为整数比，再化简。",
      },
    ],
    conclusion: "化简相同的比 = 前后项同除以最大公因数，直到两项互质；化简前后比值不变。",
  },
};

export function analysisHref(key: QuestionKey, caseNo?: number | null): string {
  const url = new URL(window.location.href);
  url.searchParams.set("key", key);
  url.searchParams.set("analysis", "1");
  if (caseNo) url.searchParams.set("case", String(caseNo));
  return url.pathname + url.search;
}

export function answerHref(key: QuestionKey, caseNo?: number | null): string {
  const url = new URL(window.location.href);
  url.searchParams.set("key", key);
  url.searchParams.delete("analysis");
  if (caseNo) url.searchParams.set("case", String(caseNo));
  else url.searchParams.delete("case");
  return url.pathname + url.search;
}
