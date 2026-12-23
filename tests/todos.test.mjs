import assert from "node:assert/strict";
import test from "node:test";

import { dateOffset, registerUser, request, startTestServer } from "./helpers.mjs";

test("待办 CRUD 与完成状态流转", async () => {
  const srv = await startTestServer();
  try {
    const token = await registerUser(srv.base, "owner01");
    const created = await request(srv.base, "POST", "/api/todos", {
      token,
      body: { title: "  写实验报告  ", notes: "第三章", category: "学习", priority: 3, dueDate: dateOffset(1) }
    });
    assert.equal(created.status, 201);
    const todo = created.json.todo;
    assert.equal(todo.title, "写实验报告");
    assert.equal(todo.done, false);
    assert.equal(todo.completedAt, null);

    // 勾选完成 → completedAt 写入
    const done = await request(srv.base, "PATCH", `/api/todos/${todo.id}`, { token, body: { done: true } });
    assert.equal(done.status, 200);
    assert.equal(done.json.todo.done, true);
    assert.ok(done.json.todo.completedAt);

    // 恢复未完成 → completedAt 清空
    const undone = await request(srv.base, "PATCH", `/api/todos/${todo.id}`, { token, body: { done: false } });
    assert.equal(undone.status, 200);
    assert.equal(undone.json.todo.done, false);
    assert.equal(undone.json.todo.completedAt, null);

    // 修改字段
    const edited = await request(srv.base, "PATCH", `/api/todos/${todo.id}`, {
      token,
      body: { title: "写实验报告（终稿）", priority: 2, dueDate: null }
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.json.todo.title, "写实验报告（终稿）");
    assert.equal(edited.json.todo.dueDate, null);

    // 删除后再查 404
    const del = await request(srv.base, "DELETE", `/api/todos/${todo.id}`, { token });
    assert.equal(del.status, 204);
    const gone = await request(srv.base, "GET", `/api/todos/${todo.id}`, { token });
    assert.equal(gone.status, 404);
    assert.equal(gone.json.error.code, "TODO_NOT_FOUND");
  } finally {
    await srv.close();
  }
});

test("输入校验：非法字段返回 400", async () => {
  const srv = await startTestServer();
  try {
    const token = await registerUser(srv.base, "owner02");
    const cases = [
      { body: { title: "" } },
      { body: { title: "x".repeat(101) } },
      { body: { title: "合法标题", priority: 5 } },
      { body: { title: "合法标题", priority: "3" } },
      { body: { title: "合法标题", dueDate: "2026-02-30" } },
      { body: { title: "合法标题", category: "不存在" } },
      { body: { title: "合法标题", notes: "n".repeat(501) } }
    ];
    for (const item of cases) {
      const res = await request(srv.base, "POST", "/api/todos", { token, body: item.body });
      assert.equal(res.status, 400, `应拒绝：${JSON.stringify(item.body).slice(0, 60)}`);
      assert.equal(res.json.error.code, "INVALID_INPUT");
    }
    const emptyPatch = await request(srv.base, "POST", "/api/todos", { token, body: { title: "待更新" } });
    const patch = await request(srv.base, "PATCH", `/api/todos/${emptyPatch.json.todo.id}`, { token, body: {} });
    assert.equal(patch.status, 400);
  } finally {
    await srv.close();
  }
});

test("数据隔离：用户之间不能读取、修改、删除对方的待办", async () => {
  const srv = await startTestServer();
  try {
    const tokenA = await registerUser(srv.base, "alice");
    const tokenB = await registerUser(srv.base, "bob");
    const created = await request(srv.base, "POST", "/api/todos", {
      token: tokenA,
      body: { title: "Alice 的作业" }
    });
    const id = created.json.todo.id;

    const listB = await request(srv.base, "GET", "/api/todos", { token: tokenB });
    assert.equal(listB.status, 200);
    assert.equal(listB.json.items.length, 0);
    assert.equal(listB.json.stats.total, 0);

    for (const [method, body] of [["GET", undefined], ["PATCH", { title: "篡改" }], ["DELETE", undefined]]) {
      const res = await request(srv.base, method, `/api/todos/${id}`, { token: tokenB, body });
      assert.equal(res.status, 404, `${method} 应返回 404`);
      assert.equal(res.json.error.code, "TODO_NOT_FOUND");
    }

    // 未登录访问 401
    const anon = await request(srv.base, "GET", "/api/todos");
    assert.equal(anon.status, 401);

    // Alice 的数据未被影响
    const mine = await request(srv.base, "GET", `/api/todos/${id}`, { token: tokenA });
    assert.equal(mine.status, 200);
    assert.equal(mine.json.todo.title, "Alice 的作业");
  } finally {
    await srv.close();
  }
});

test("筛选、搜索、排序与统计概览", async () => {
  const srv = await startTestServer();
  try {
    const token = await registerUser(srv.base, "filter01");
    const create = async (body) => (await request(srv.base, "POST", "/api/todos", { token, body })).json.todo;
    const overdue = await create({ title: "补交上周实验报告", category: "学习", priority: 3, dueDate: dateOffset(-2) });
    const today = await create({ title: "交高数作业", category: "学习", priority: 2, dueDate: dateOffset(0) });
    const future = await create({ title: "取快递", notes: "驿站取件", category: "生活", priority: 1, dueDate: dateOffset(3) });
    const noDate = await create({ title: "整理书桌", category: "生活", priority: 1, dueDate: null });
    const done = await create({ title: "已完成的英语听力", category: "学习", priority: 2, dueDate: dateOffset(-1) });
    await request(srv.base, "PATCH", `/api/todos/${done.id}`, { token, body: { done: true } });

    // 统计
    const all = await request(srv.base, "GET", "/api/todos", { token });
    assert.deepEqual(all.json.stats, { total: 5, active: 4, done: 1, overdue: 1, dueToday: 1 });

    // 排序：未完成在前；有日期按日期升序（无日期靠后）；再按优先级降序
    assert.deepEqual(
      all.json.items.map((t) => t.id),
      [overdue.id, today.id, future.id, noDate.id, done.id]
    );

    // 状态筛选
    const overdueList = await request(srv.base, "GET", "/api/todos?status=overdue", { token });
    assert.deepEqual(overdueList.json.items.map((t) => t.id), [overdue.id]);
    const doneList = await request(srv.base, "GET", "/api/todos?status=done", { token });
    assert.deepEqual(doneList.json.items.map((t) => t.id), [done.id]);
    const activeList = await request(srv.base, "GET", "/api/todos?status=active", { token });
    assert.equal(activeList.json.items.length, 4);

    // 分类筛选 + 关键词搜索（标题与备注）
    const study = await request(srv.base, "GET", "/api/todos?status=active&category=%E5%AD%A6%E4%B9%A0", { token });
    assert.deepEqual(study.json.items.map((t) => t.id), [overdue.id, today.id]);
    const searchNotes = await request(srv.base, "GET", "/api/todos?q=%E9%A9%BF%E7%AB%99", { token });
    assert.deepEqual(searchNotes.json.items.map((t) => t.id), [future.id]);
    const searchTitle = await request(srv.base, "GET", `/api/todos?q=${encodeURIComponent("高数")}`, { token });
    assert.deepEqual(searchTitle.json.items.map((t) => t.id), [today.id]);

    // 非法查询参数
    const badQuery = await request(srv.base, "GET", "/api/todos?status=unknown", { token });
    assert.equal(badQuery.status, 400);
    assert.equal(badQuery.json.error.code, "INVALID_QUERY");
  } finally {
    await srv.close();
  }
});

test("智能解析接口：需登录，返回结构化结果", async () => {
  const srv = await startTestServer();
  try {
    const anon = await request(srv.base, "POST", "/api/todos/parse", { body: { text: "明天交作业" } });
    assert.equal(anon.status, 401);

    const token = await registerUser(srv.base, "parse01");
    const res = await request(srv.base, "POST", "/api/todos/parse", {
      token,
      body: { text: "明天 交高数作业 重要 #学习" }
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.title, "交高数作业");
    assert.equal(res.json.category, "学习");
    assert.equal(res.json.priority, 3);
    assert.equal(res.json.dueDate, dateOffset(1));

    const empty = await request(srv.base, "POST", "/api/todos/parse", { token, body: { text: "  " } });
    assert.equal(empty.status, 400);
  } finally {
    await srv.close();
  }
});
