import assert from "node:assert/strict";
import test from "node:test";

import { request, startTestServer } from "./helpers.mjs";

test("健康检查 /health 返回 ok 且包含版本与运行时间", async () => {
  const srv = await startTestServer();
  try {
    const res = await request(srv.base, "GET", "/health");
    assert.equal(res.status, 200);
    assert.equal(res.json.status, "ok");
    assert.equal(res.json.db, "ok");
    assert.equal(res.json.version, "1.0.0");
    assert.equal(typeof res.json.uptimeSec, "number");
  } finally {
    await srv.close();
  }
});

test("静态页面：首页 200，未知页面返回 404 HTML", async () => {
  const srv = await startTestServer();
  try {
    const home = await request(srv.base, "GET", "/");
    assert.equal(home.status, 200);
    assert.match(home.headers.get("content-type"), /text\/html/);
    assert.ok(home.text.includes("轻待办"));

    const notFound = await request(srv.base, "GET", "/no-such-page");
    assert.equal(notFound.status, 404);
    assert.match(notFound.headers.get("content-type"), /text\/html/);
    assert.ok(notFound.text.includes("404"));

    // 路径穿越防护
    const traversal = await request(srv.base, "GET", "/..%2f..%2fpackage.json");
    assert.equal(traversal.status, 404);
  } finally {
    await srv.close();
  }
});

test("错误处理：未知接口 404 JSON，非法 JSON 400，超大请求体 413", async () => {
  const srv = await startTestServer();
  try {
    const unknown = await request(srv.base, "GET", "/api/not-exist");
    assert.equal(unknown.status, 404);
    assert.equal(unknown.json.error.code, "NOT_FOUND");

    const badJson = await request(srv.base, "POST", "/api/auth/login", { rawBody: "{not-json" });
    assert.equal(badJson.status, 400);
    assert.equal(badJson.json.error.code, "INVALID_INPUT");

    const huge = await request(srv.base, "POST", "/api/auth/login", {
      rawBody: JSON.stringify({ username: "x", password: "y".repeat(70 * 1024) })
    });
    assert.equal(huge.status, 413);
    assert.equal(huge.json.error.code, "PAYLOAD_TOO_LARGE");

    // 方法不允许
    const wrongMethod = await request(srv.base, "DELETE", "/api/auth/login");
    assert.equal(wrongMethod.status, 404);
  } finally {
    await srv.close();
  }
});
