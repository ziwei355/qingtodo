import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { hashPassword, verifyPassword } from "../src/auth.mjs";
import { createStore } from "../src/db.mjs";

test("数据层：写入后可重新加载（持久化）且健康检查通过", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qingtodo-store-"));
  const dataFile = path.join(dir, "db.json");
  try {
    const store = createStore({ dataFile });
    const user = store.createUser({ username: "alice", passwordHash: hashPassword("secret123") });
    const todo = store.createTodo(user.id, { title: "复习高数", dueDate: "2026-12-30", priority: 3 });
    assert.ok(fs.existsSync(dataFile));
    assert.equal(store.checkHealth(), true);

    // 模拟服务重启：用同一数据文件新建 store
    const reloaded = createStore({ dataFile });
    const again = reloaded.getTodo(user.id, todo.id);
    assert.ok(again);
    assert.equal(again.title, "复习高数");
    assert.equal(reloaded.findUserByUsername("alice").id, user.id);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("密码哈希：加盐不同、可验证、原文不落库", () => {
  const a = hashPassword("secret123");
  const b = hashPassword("secret123");
  assert.notEqual(a, b);
  assert.ok(!a.includes("secret123"));
  assert.match(a, /^[0-9a-f]{32}:[0-9a-f]{128}$/);
  assert.equal(verifyPassword("secret123", a), true);
  assert.equal(verifyPassword("wrong-pass", a), false);
});
