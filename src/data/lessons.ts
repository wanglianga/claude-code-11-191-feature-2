/** 题库元数据：与 public/lessons/*.json（公开样本）内容保持一致。 */

export type QuestionKey = "A7" | "A19" | "B19";

export interface LessonJson {
  title: string;
  prompt: string;
  image: string;
}

export interface QuestionMeta {
  key: QuestionKey;
  /** 册别：甲 / 乙 */
  book: "甲" | "乙";
  /** 题号 */
  no: number;
  /** 目录按钮完整文案 */
  label: string;
  title: string;
  prompt: string;
  /** 是否携带分层几何题图 */
  hasFigure: boolean;
  /** 直达 URL 上的 key */
  urlKey: QuestionKey;
}

export const QUESTION_ORDER: readonly QuestionKey[] = ["A7", "A19", "B19"];

export const QUESTIONS: Record<QuestionKey, QuestionMeta> = {
  A7: {
    key: "A7",
    book: "甲",
    no: 7,
    label: "甲册第 7 题",
    title: "甲册第 7 题",
    prompt: "用自己的话说明相同的比可以怎样化简。",
    hasFigure: false,
    urlKey: "A7",
  },
  A19: {
    key: "A19",
    book: "甲",
    no: 19,
    label: "甲册第 19 题",
    title: "甲册第 19 题",
    prompt: "想一想，点 P 在哪处能同时落在两条参考线上？",
    hasFigure: true,
    urlKey: "A19",
  },
  B19: {
    key: "B19",
    book: "乙",
    no: 19,
    label: "乙册第 19 题",
    title: "乙册第 19 题",
    prompt: "写出一个与给定条件相符的比例，并解释理由。",
    hasFigure: false,
    urlKey: "B19",
  },
};

/** 题号直达解析：支持 A19 / 甲19 / 甲册19 / 乙册第19题 等写法；裸 19 因两册同号需配合册别。 */
export function resolveQuestionInput(rawBook: string, rawNo: string): QuestionKey | null {
  const no = Number.parseInt(rawNo.trim(), 10);
  if (!Number.isFinite(no)) return null;
  const book = rawBook.trim();
  if (book.includes("甲") || /^a$/i.test(book)) {
    if (no === 7) return "A7";
    if (no === 19) return "A19";
  }
  if (book.includes("乙") || /^b$/i.test(book)) {
    if (no === 19) return "B19";
  }
  return null;
}

/** 可选的本机演示学生账号（纯前端演示，无后端；验收脚本使用空缓存匿名会话）。 */
export interface DemoAccount {
  id: string;
  password: string;
  name: string;
  device: string;
}

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { id: "student01", password: "workbook123", name: "林小甲", device: "平板 01" },
  { id: "student02", password: "workbook123", name: "林小乙", device: "平板 02" },
];
