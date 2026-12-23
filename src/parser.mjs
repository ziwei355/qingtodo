/**
 * 一句话智能解析（亮点功能 H1）
 * 将自然语言输入解析为结构化的待办字段：标题、分类、优先级、截止日期。
 * 纯本地规则实现，零外部依赖，便于单元测试与离线可用。
 */

export const CATEGORIES = ["学习", "工作", "生活", "其他"];

const pad = (n) => String(n).padStart(2, "0");
const formatDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (base, n) => {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + n);
  return d;
};
const isoWeekday = (d) => (d.getDay() === 0 ? 7 : d.getDay());

const WEEKDAY_MAP = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };

const PRIORITY_RULES = [
  { level: 3, words: ["非常紧急", "高优先级", "紧急", "重要", "加急", "很急", "急"] },
  { level: 2, words: ["一般", "普通"] }
];

const CATEGORY_KEYWORDS = [
  { category: "学习", re: /作业|考试|复习|预习|论文|实验|报告|课程|上课|背单词|听力|刷题/ },
  { category: "工作", re: /会议|周报|汇报|答辩|项目|组会|面试|简历/ },
  { category: "生活", re: /快递|缴费|超市|取件|还书|体检|跑步|运动|打扫|洗衣|聚餐|订票/ }
];

const TIME_WORDS = /(?:上午|下午|中午|晚上|早上|凌晨)?(?:\d{1,2}(?:点|时)(?:半)?|\d{1,2}:\d{2})|(?:上午|下午|中午|晚上|早上|凌晨)/g;

function removeSpan(text, start, end) {
  return `${text.slice(0, start)} ${text.slice(end)}`;
}

function parseDate(working, base) {
  // 1. 相对日
  const relative = working.match(/大后天|后天|明天|明日|今天|今日/);
  if (relative) {
    const map = { 今天: 0, 今日: 0, 明天: 1, 明日: 1, 后天: 2, 大后天: 3 };
    const offset = map[relative[0]];
    return {
      dueDate: formatDate(addDays(base, offset)),
      matched: relative[0],
      rest: removeSpan(working, relative.index, relative.index + relative[0].length)
    };
  }
  // 2. N 天后
  let m = working.match(/(\d+)\s*天后/);
  if (m) {
    const days = Number.parseInt(m[1], 10);
    if (days >= 0 && days <= 3650) {
      return {
        dueDate: formatDate(addDays(base, days)),
        matched: m[0],
        rest: removeSpan(working, m.index, m.index + m[0].length)
      };
    }
  }
  // 3. 下周X / 下星期X
  m = working.match(/下(?:周|星期|礼拜)([一二三四五六日天])/);
  if (m) {
    const target = WEEKDAY_MAP[m[1]];
    const nextMonday = addDays(base, 8 - isoWeekday(base));
    return {
      dueDate: formatDate(addDays(nextMonday, target - 1)),
      matched: m[0],
      rest: removeSpan(working, m.index, m.index + m[0].length)
    };
  }
  // 4. 周X / 星期X / 礼拜X（今天之后最近的那个）
  m = working.match(/(?:周|星期|礼拜)([一二三四五六日天])/);
  if (m) {
    const target = WEEKDAY_MAP[m[1]];
    let diff = target - isoWeekday(base);
    if (diff <= 0) diff += 7;
    return {
      dueDate: formatDate(addDays(base, diff)),
      matched: m[0],
      rest: removeSpan(working, m.index, m.index + m[0].length)
    };
  }
  // 5. M月D日 / M月D号
  m = working.match(/(\d{1,2})月(\d{1,2})[日号]/);
  if (m) {
    const month = Number.parseInt(m[1], 10);
    const day = Number.parseInt(m[2], 10);
    const today = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    let d = new Date(base.getFullYear(), month - 1, day);
    if (d.getMonth() !== month - 1 || d.getDate() !== day) return null;
    if (d < today) d = new Date(base.getFullYear() + 1, month - 1, day);
    return {
      dueDate: formatDate(d),
      matched: m[0],
      rest: removeSpan(working, m.index, m.index + m[0].length)
    };
  }
  // 6. M/D
  m = working.match(/(\d{1,2})\/(\d{1,2})/);
  if (m) {
    const month = Number.parseInt(m[1], 10);
    const day = Number.parseInt(m[2], 10);
    const today = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    let d = new Date(base.getFullYear(), month - 1, day);
    if (d.getMonth() !== month - 1 || d.getDate() !== day) return null;
    if (d < today) d = new Date(base.getFullYear() + 1, month - 1, day);
    return {
      dueDate: formatDate(d),
      matched: m[0],
      rest: removeSpan(working, m.index, m.index + m[0].length)
    };
  }
  return null;
}

/**
 * @param {string} text 用户输入的一句话
 * @param {Date} [now] 基准时间（便于测试注入）
 */
export function parseQuickInput(text, now = new Date()) {
  const raw = String(text ?? "").trim();
  const result = {
    title: raw,
    category: "其他",
    priority: 2,
    dueDate: null,
    matched: []
  };
  if (!raw) return result;

  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let working = raw;
  let explicitCategory = null;

  // 1. 显式分类标签 #学习 等（无论是否识别为分类，都从标题中移除）
  working = working.replace(/#\s*([^\s#]{1,8})/g, (whole, name) => {
    const clean = name.replace(/[，,。.、;；:：]+$/, "");
    if (CATEGORIES.includes(clean)) {
      explicitCategory = clean;
      result.matched.push(`分类：${whole}`);
      return " ";
    }
    return whole;
  });

  // 2. 优先级关键词
  for (const rule of PRIORITY_RULES) {
    const hit = rule.words.find((word) => working.includes(word));
    if (hit) {
      result.priority = rule.level;
      result.matched.push(`优先级：${hit}`);
      working = working.replace(hit, " ");
      break;
    }
  }

  // 3. 日期
  const dateHit = parseDate(working, base);
  if (dateHit) {
    result.dueDate = dateHit.dueDate;
    result.matched.push(`日期：${dateHit.matched}`);
    working = dateHit.rest;
  }

  // 4. 时间词（不参与日期计算，只清理标题）
  working = working.replace(TIME_WORDS, " ");

  // 5. 分类：显式标签优先，否则按关键词归类
  if (explicitCategory) {
    result.category = explicitCategory;
  } else {
    const kw = CATEGORY_KEYWORDS.find((item) => item.re.test(raw));
    if (kw) result.category = kw.category;
  }

  // 6. 清理标题
  const cleaned = working
    .replace(/\s+/g, " ")
    .replace(/^[\s，,。.、;；:：、-]+|[\s，,。.、;；:：、-]+$/g, "")
    .trim();
  result.title = cleaned || raw;

  return result;
}
