import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { registerUser, request, startTestServer } from "./helpers.mjs";

test("认证流程：注册 → 获取当前用户 → 退出后令牌失效", async () => {
  const srv = await startTestServer();
  try {
    const reg = await request(srv.base, "POST", "/api/auth/register", {
      body: { username: "student01", password: "secret123" }
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.json.token.length >= 32);
    assert.equal(reg.json.user.username, "student01");
    assert.equal(reg.json.user.passwordHash, undefined);

    const me = await request(srv.base, "GET", "/api/auth/me", { token: reg.json.token });
    assert.equal(me.status, 200);
    assert.equal(me.json.user.username, "student01");

    const logout = await request(srv.base, "POST", "/api/auth/logout", { token: reg.json.token });
    assert.equal(logout.status, 204);

    const afterLogout = await request(srv.base, "GET", "/api/auth/me", { token: reg.json.token });
    assert.equal(afterLogout.status, 401);
    assert.equal(afterLogout.json.error.code, "UNAUTHORIZED");
  } finally {
    await srv.close();
  }
});

test("注册校验：重复用户名 409，短密码/非法用户名 400", async () => {
  const srv = await startTestServer();
  try {
    await registerUser(srv.base, "student02");
    const dup = await request(srv.base, "POST", "/api/auth/register", {
      body: { username: "student02", password: "another123" }
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.json.error.code, "USERNAME_TAKEN");

    const shortPwd = await request(srv.base, "POST", "/api/auth/register", {
      body: { username: "student03", password: "123" }
    });
    assert.equal(shortPwd.status, 400);
    assert.equal(shortPwd.json.error.code, "INVALID_INPUT");

    const badName = await request(srv.base, "POST", "/api/auth/register", {
      body: { username: "a b", password: "secret123" }
    });
    assert.equal(badName.status, 400);
  } finally {
    await srv.close();
  }
});

test("鉴权头兼容：仅 Authorization Bearer 或仅 X-Auth-Token 均可访问", async () => {
  const srv = await startTestServer();
  try {
    const token = await registerUser(srv.base, "student05");
    const viaBearer = await fetch(`${srv.base}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(viaBearer.status, 200);

    const viaCustom = await fetch(`${srv.base}/api/auth/me`, {
      headers: { "X-Auth-Token": token }
    });
    assert.equal(viaCustom.status, 200);
    assert.equal((await viaCustom.json()).user.username, "student05");
  } finally {
    await srv.close();
  }
});

test("登录：正确凭证 200，错误密码 401；密码不以明文入库", async () => {
  const srv = await startTestServer();
  try {
    await registerUser(srv.base, "student04", "secret123");
    const ok = await request(srv.base, "POST", "/api/auth/login", {
      body: { username: "student04", password: "secret123" }
    });
    assert.equal(ok.status, 200);
    assert.ok(ok.json.token);

    const wrong = await request(srv.base, "POST", "/api/auth/login", {
      body: { username: "student04", password: "wrong-password" }
    });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.json.error.code, "INVALID_CREDENTIALS");

    const raw = fs.readFileSync(srv.dataFile, "utf8");
    assert.ok(!raw.includes("secret123"), "数据文件中不应出现明文密码");
    const data = JSON.parse(raw);
    assert.match(data.users[0].passwordHash, /^[0-9a-f]{32}:[0-9a-f]{128}$/);
  } finally {
    await srv.close();
  }
});
