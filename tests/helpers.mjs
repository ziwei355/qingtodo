import fs from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";

import { createApp } from "../src/app.mjs";

/** 启动一个使用临时数据文件的测试服务器 */
export async function startTestServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qingtodo-test-"));
  const dataFile = path.join(dir, "db.json");
  const { handler } = createApp({ dataFile, silent: true });
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    dataFile,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

/** 发送 JSON 请求并解析响应 */
export async function request(base, method, pathname, { token, body, rawBody } = {}) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    headers["X-Auth-Token"] = token;
  }
  let payload;
  if (rawBody !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = rawBody;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${base}${pathname}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text, headers: res.headers };
}

/** 注册一个测试用户并返回 token */
export async function registerUser(base, username, password = "secret123") {
  const res = await request(base, "POST", "/api/auth/register", { body: { username, password } });
  if (res.status !== 201) throw new Error(`注册失败：${res.status} ${res.text}`);
  return res.json.token;
}

/** 生成相对今天的 YYYY-MM-DD */
export function dateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
