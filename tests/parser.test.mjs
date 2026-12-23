import assert from "node:assert/strict";
import test from "node:test";

import { parseQuickInput } from "../src/parser.mjs";

// 固定基准时间：2026-12-23（周三）10:00
const NOW = new Date(2026, 11, 23, 10, 0, 0);

test("一句话同时解析日期、优先级、分类并清理标题", () => {
  const r = parseQuickInput("明天 交高数作业 重要 #学习", NOW);
  assert.equal(r.dueDate, "2026-12-24");
  assert.equal(r.priority, 3);
  assert.equal(r.category, "学习");
  assert.equal(r.title, "交高数作业");
  assert.ok(r.matched.length >= 3);
});

test("N 天后与关键词归类", () => {
  const r = parseQuickInput("3天后 取快递", NOW);
  assert.equal(r.dueDate, "2026-12-26");
  assert.equal(r.priority, 2);
  assert.equal(r.category, "生活");
  assert.equal(r.title, "取快递");
});

test("下周三解析为下一自然周的周三", () => {
  const r = parseQuickInput("下周三 复习高数", NOW);
  assert.equal(r.dueDate, "2026-12-30");
  assert.equal(r.category, "学习");
  assert.equal(r.title, "复习高数");
});

test("显式 #标签 优先于关键词归类，普通周X 取最近将来", () => {
  const r = parseQuickInput("周五 交实验报告 #工作", NOW);
  assert.equal(r.dueDate, "2026-12-25");
  assert.equal(r.category, "工作");
  assert.equal(r.title, "交实验报告");
});

test("M月D日 已过则顺延到下一年", () => {
  const r = parseQuickInput("1月6日 交论文", NOW);
  assert.equal(r.dueDate, "2027-01-06");
  assert.equal(r.category, "学习");
  assert.equal(r.title, "交论文");
});

test("空输入与纯日期输入边界处理", () => {
  const empty = parseQuickInput("   ", NOW);
  assert.equal(empty.title, "");
  assert.equal(empty.dueDate, null);
  assert.equal(empty.priority, 2);
  assert.equal(empty.category, "其他");

  const onlyDate = parseQuickInput("明天", NOW);
  assert.equal(onlyDate.dueDate, "2026-12-24");
  assert.equal(onlyDate.title, "明天");
});

test("非法日期不导致崩溃，保留原文标题", () => {
  const r = parseQuickInput("2月30日 开会", NOW);
  assert.equal(r.dueDate, null);
  assert.equal(r.priority, 2);
  assert.ok(r.title.includes("开会"));
});
