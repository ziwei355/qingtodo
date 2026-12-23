import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { hashPassword, verifyPassword } from "./auth.mjs";
import { APP_VERSION, ROOT_DIR } from "./config.mjs";
import { createStore } from "./db.mjs";
import { CATEGORIES, parseQuickInput } from "./parser.mjs";

const MAX_BODY_BYTES = 64 * 1024;
const USERNAME_RE = /^[\u4e00-\u9fa5A-Za-z0-9_]{3,20}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUS_VALUES = ["all", "active", "done", "overdue"];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8"
};

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const pad = (n) => String(n).padStart(2, "0");
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function isValidDate(str) {
  if (!DATE_RE.test(str)) return false;
  const [y, m, d] = str.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function sendError(res, status, code, message) {
  sendJson(res, status, { error: { code, message } });
}

function sendNoContent(res) {
  res.writeHead(204);
  res.end();
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let rejected = false;
    req.on("data", (chunk) => {
      if (rejected) return; // 已超限：丢弃剩余数据，等响应写回，避免直接 destroy 导致客户端收不到 413
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        rejected = true;
        reject(new HttpError(413, "PAYLOAD_TOO_LARGE", "请求体过大（上限 64KB）"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (rejected) return;
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
          reject(new HttpError(400, "INVALID_INPUT", "请求体必须是 JSON 对象"));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new HttpError(400, "INVALID_INPUT", "请求体不是合法的 JSON"));
      }
    });
    req.on("error", () => reject(new HttpError(400, "INVALID_INPUT", "读取请求体失败")));
  });
}

/** 校验待办字段。partial=true 时只校验出现的字段（PATCH 用） */
function validateTodoFields(body, { partial = false } = {}) {
  const out = {};
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key);

  if (!partial || has("title")) {
    if (typeof body.title !== "string") {
      throw new HttpError(400, "INVALID_INPUT", "标题不能为空");
    }
    const title = body.title.trim();
    if (title.length < 1 || title.length > 100) {
      throw new HttpError(400, "INVALID_INPUT", "标题长度需为 1-100 个字符");
    }
    out.title = title;
  }

  if (has("notes")) {
    if (typeof body.notes !== "string") {
      throw new HttpError(400, "INVALID_INPUT", "备注必须是文本");
    }
    if (body.notes.length > 500) {
      throw new HttpError(400, "INVALID_INPUT", "备注不能超过 500 个字符");
    }
    out.notes = body.notes.trim();
  }

  if (has("category")) {
    if (typeof body.category !== "string" || !CATEGORIES.includes(body.category)) {
      throw new HttpError(400, "INVALID_INPUT", `分类只能是：${CATEGORIES.join(" / ")}`);
    }
    out.category = body.category;
  }

  if (has("priority")) {
    if (!Number.isInteger(body.priority) || body.priority < 1 || body.priority > 3) {
      throw new HttpError(400, "INVALID_INPUT", "优先级只能是 1（低）、2（中）、3（高）");
    }
    out.priority = body.priority;
  }

  if (has("dueDate")) {
    if (body.dueDate === null || body.dueDate === "") {
      out.dueDate = null;
    } else if (typeof body.dueDate !== "string" || !isValidDate(body.dueDate)) {
      throw new HttpError(400, "INVALID_INPUT", "截止日期格式应为 YYYY-MM-DD");
    } else {
      out.dueDate = body.dueDate;
    }
  }

  if (has("done")) {
    if (typeof body.done !== "boolean") {
      throw new HttpError(400, "INVALID_INPUT", "done 必须是布尔值");
    }
    out.done = body.done;
  }

  if (partial && Object.keys(out).length === 0) {
    throw new HttpError(400, "INVALID_INPUT", "没有可更新的字段");
  }
  return out;
}

function sortTodos(list) {
  return [...list].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    if (a.priority !== b.priority) return b.priority - a.priority;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function computeStats(list) {
  const today = todayStr();
  return list.reduce(
    (acc, t) => {
      acc.total += 1;
      if (t.done) {
        acc.done += 1;
      } else {
        acc.active += 1;
        if (t.dueDate && t.dueDate < today) acc.overdue += 1;
        if (t.dueDate === today) acc.dueToday += 1;
      }
      return acc;
    },
    { total: 0, active: 0, done: 0, overdue: 0, dueToday: 0 }
  );
}

/**
 * 创建应用（返回 Node HTTP handler，便于测试时直接注入临时数据文件）
 * @param {{ dataFile?: string, serveDir?: string, silent?: boolean, config?: object }} options
 */
export function createApp(options = {}) {
  const config = {
    sessionTtlDays: 7,
    version: APP_VERSION,
    ...(options.config || {})
  };
  const store = createStore({ dataFile: options.dataFile || config.dataFile });
  const silent = options.silent === true;
  const publicDir = options.serveDir || (fs.existsSync(path.join(ROOT_DIR, "dist", "index.html"))
    ? path.join(ROOT_DIR, "dist")
    : path.join(ROOT_DIR, "public"));

  function log(level, fields) {
    if (silent) return;
    const line = JSON.stringify({ time: new Date().toISOString(), level, ...fields });
    if (level === "error") process.stderr.write(`${line}\n`);
    else process.stdout.write(`${line}\n`);
  }

  function requireUser(req) {
    // 兼容两种携带方式：X-Auth-Token（部分托管网关会剥离 Authorization）与标准 Bearer
    const custom = typeof req.headers["x-auth-token"] === "string" ? req.headers["x-auth-token"].trim() : "";
    const header = req.headers.authorization || "";
    const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    const token = custom || bearer;
    const user = store.getSessionUser(token);
    if (!user) throw new HttpError(401, "UNAUTHORIZED", "请先登录");
    return { user, token };
  }

  async function handleApi(req, res, url) {
    const method = req.method;
    const pathname = url.pathname;

    // ---------- 健康检查 ----------
    if (pathname === "/health") {
      if (method !== "GET") throw new HttpError(405, "METHOD_NOT_ALLOWED", "方法不允许");
      const dbOk = store.checkHealth();
      sendJson(res, dbOk ? 200 : 503, {
        status: dbOk ? "ok" : "degraded",
        db: dbOk ? "ok" : "error",
        version: config.version,
        uptimeSec: Math.round(process.uptime()),
        timestamp: new Date().toISOString()
      });
      return true;
    }

    if (!pathname.startsWith("/api/")) return false;

    // ---------- 认证 ----------
    if (pathname === "/api/auth/register" && method === "POST") {
      const body = await readJsonBody(req);
      const { username, password } = body;
      if (typeof username !== "string" || !USERNAME_RE.test(username.trim())) {
        throw new HttpError(400, "INVALID_INPUT", "用户名需为 3-20 位汉字、字母、数字或下划线");
      }
      if (typeof password !== "string" || password.length < 6 || password.length > 72) {
        throw new HttpError(400, "INVALID_INPUT", "密码长度需为 6-72 位");
      }
      const name = username.trim();
      if (store.findUserByUsername(name)) {
        throw new HttpError(409, "USERNAME_TAKEN", "用户名已被注册");
      }
      const user = store.createUser({ username: name, passwordHash: hashPassword(password) });
      const token = store.createSession(user.id, config.sessionTtlDays);
      log("info", { event: "user.register", userId: user.id });
      sendJson(res, 201, { token, user: { id: user.id, username: user.username } });
      return true;
    }

    if (pathname === "/api/auth/login" && method === "POST") {
      const body = await readJsonBody(req);
      const { username, password } = body;
      if (typeof username !== "string" || typeof password !== "string" || !username.trim() || !password) {
        throw new HttpError(400, "INVALID_INPUT", "请输入用户名和密码");
      }
      const user = store.findUserByUsername(username.trim());
      if (!user || !verifyPassword(password, user.passwordHash)) {
        throw new HttpError(401, "INVALID_CREDENTIALS", "用户名或密码错误");
      }
      const token = store.createSession(user.id, config.sessionTtlDays);
      log("info", { event: "user.login", userId: user.id });
      sendJson(res, 200, { token, user: { id: user.id, username: user.username } });
      return true;
    }

    if (pathname === "/api/auth/logout" && method === "POST") {
      const { token } = requireUser(req);
      store.deleteSession(token);
      sendNoContent(res);
      return true;
    }

    if (pathname === "/api/auth/me" && method === "GET") {
      const { user } = requireUser(req);
      sendJson(res, 200, { user: { id: user.id, username: user.username } });
      return true;
    }

    // ---------- 一句话智能解析（亮点点）----------
    if (pathname === "/api/todos/parse" && method === "POST") {
      requireUser(req);
      const body = await readJsonBody(req);
      if (typeof body.text !== "string" || !body.text.trim() || body.text.trim().length > 200) {
        throw new HttpError(400, "INVALID_INPUT", "请输入 1-200 字的待办内容");
      }
      sendJson(res, 200, parseQuickInput(body.text));
      return true;
    }

    // ---------- 待办集合 ----------
    if (pathname === "/api/todos") {
      const { user } = requireUser(req);
      if (method === "GET") {
        const status = url.searchParams.get("status") || "all";
        const category = url.searchParams.get("category") || "";
        const q = (url.searchParams.get("q") || "").trim().toLowerCase();
        if (!STATUS_VALUES.includes(status)) {
          throw new HttpError(400, "INVALID_QUERY", "status 只能是 all / active / done / overdue");
        }
        if (category && !CATEGORIES.includes(category)) {
          throw new HttpError(400, "INVALID_QUERY", "category 参数不合法");
        }
        if (q.length > 100) {
          throw new HttpError(400, "INVALID_QUERY", "搜索关键词过长");
        }
        const all = store.listTodos(user.id);
        const today = todayStr();
        const items = all.filter((t) => {
          if (category && t.category !== category) return false;
          if (status === "active" && t.done) return false;
          if (status === "done" && !t.done) return false;
          if (status === "overdue" && (t.done || !t.dueDate || t.dueDate >= today)) return false;
          if (q) {
            const haystack = `${t.title} ${t.notes}`.toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        });
        sendJson(res, 200, { items: sortTodos(items), stats: computeStats(all) });
        return true;
      }
      if (method === "POST") {
        const body = await readJsonBody(req);
        const fields = validateTodoFields(body);
        const todo = store.createTodo(user.id, fields);
        sendJson(res, 201, { todo });
        return true;
      }
      throw new HttpError(405, "METHOD_NOT_ALLOWED", "方法不允许");
    }

    // ---------- 单个待办 ----------
    const todoMatch = pathname.match(/^\/api\/todos\/([A-Za-z0-9-]{1,64})$/);
    if (todoMatch) {
      const { user } = requireUser(req);
      const id = todoMatch[1];
      if (method === "GET") {
        const todo = store.getTodo(user.id, id);
        if (!todo) throw new HttpError(404, "TODO_NOT_FOUND", "待办不存在");
        sendJson(res, 200, { todo });
        return true;
      }
      if (method === "PATCH") {
        const existing = store.getTodo(user.id, id);
        if (!existing) throw new HttpError(404, "TODO_NOT_FOUND", "待办不存在");
        const body = await readJsonBody(req);
        const patch = validateTodoFields(body, { partial: true });
        if (Object.prototype.hasOwnProperty.call(patch, "done")) {
          if (patch.done) {
            patch.completedAt = existing.completedAt || new Date().toISOString();
          } else {
            patch.completedAt = null;
          }
        }
        const todo = store.updateTodo(user.id, id, patch);
        sendJson(res, 200, { todo });
        return true;
      }
      if (method === "DELETE") {
        const ok = store.deleteTodo(user.id, id);
        if (!ok) throw new HttpError(404, "TODO_NOT_FOUND", "待办不存在");
        sendNoContent(res);
        return true;
      }
      throw new HttpError(405, "METHOD_NOT_ALLOWED", "方法不允许");
    }

    throw new HttpError(404, "NOT_FOUND", "接口不存在");
  }

  function serveStatic(req, res, url) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      sendError(res, 405, "METHOD_NOT_ALLOWED", "方法不允许");
      return;
    }
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      pathname = "/";
    }
    if (pathname === "/") pathname = "/index.html";
    const filePath = path.resolve(publicDir, `.${pathname}`);
    const within = filePath === publicDir || filePath.startsWith(publicDir + path.sep);
    const notFound = () => {
      const page = path.join(publicDir, "404.html");
      if (fs.existsSync(page)) {
        const html = fs.readFileSync(page);
        res.writeHead(404, { "Content-Type": "text/html; charset=utf-8", "Content-Length": html.length });
        res.end(req.method === "HEAD" ? undefined : html);
      } else {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("404 Not Found");
      }
    };

    if (!within) {
      notFound();
      return;
    }
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      notFound();
      return;
    }
    if (stat.isDirectory()) {
      notFound();
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": stat.size,
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600"
    };
    res.writeHead(200, headers);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  }

  async function handler(req, res) {
    const started = process.hrtime.bigint();
    const requestId = crypto.randomUUID().slice(0, 8);
    res.setHeader("X-Request-Id", requestId);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "same-origin");

    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      sendError(res, 400, "BAD_REQUEST", "请求地址不合法");
      return;
    }

    res.on("finish", () => {
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      log("info", {
        event: "http.request",
        requestId,
        method: req.method,
        path: url.pathname,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10
      });
    });

    try {
      const routed = await handleApi(req, res, url);
      if (routed) return;
      serveStatic(req, res, url);
    } catch (err) {
      if (res.headersSent) {
        log("error", { event: "response.error", requestId, message: err.message });
        return;
      }
      if (err instanceof HttpError) {
        sendError(res, err.status, err.code, err.message);
        return;
      }
      log("error", {
        event: "unhandled.error",
        requestId,
        message: err && err.message,
        stack: err && err.stack
      });
      sendError(res, 500, "INTERNAL_ERROR", "服务器开小差了，请稍后重试");
    }
  }

  return { handler, store };
}
