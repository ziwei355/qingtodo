import { hashPassword } from "./auth.mjs";

const pad = (n) => String(n).padStart(2, "0");
const dayOffset = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * 初始化演示账号与种子数据；仅在没有任何用户时生效（幂等）。
 * @returns {boolean} 是否执行了初始化
 */
export function seedDemo(store, { username = "demo", password = "demo123" } = {}) {
  if (store.countUsers() > 0) return false;

  const user = store.createUser({ username, passwordHash: hashPassword(password) });
  const seeds = [
    { title: "交高数作业（第三章习题）", notes: "习题 3.1–3.5，拍照上传学习通", category: "学习", priority: 3, dueDate: dayOffset(0) },
    { title: "准备英语四级听力练习", notes: "每天 30 分钟，真题 Section B", category: "学习", priority: 2, dueDate: dayOffset(1) },
    { title: "整理社团招新面试名单", notes: "组会前发群里确认", category: "工作", priority: 2, dueDate: dayOffset(2) },
    { title: "取快递并归还图书馆的书", notes: "驿站 18:00 前取件", category: "生活", priority: 1, dueDate: dayOffset(-1) },
    { title: "复习数据结构——树与图", notes: "先过一遍错题本", category: "学习", priority: 2, dueDate: dayOffset(5) },
    { title: "购买下周实验课耗材", notes: "", category: "生活", priority: 1, dueDate: null }
  ];
  for (const item of seeds) store.createTodo(user.id, item);

  // 一条已完成的记录，便于展示「已完成」筛选与统计
  const doneItem = store.createTodo(user.id, {
    title: "提交上周实验报告",
    notes: "已上传压缩包",
    category: "学习",
    priority: 2,
    dueDate: dayOffset(-3)
  });
  store.updateTodo(user.id, doneItem.id, { done: true, completedAt: new Date().toISOString() });
  return true;
}
