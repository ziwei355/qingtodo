import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const emptyData = () => ({
  meta: { version: 1, createdAt: new Date().toISOString() },
  users: [],
  sessions: [],
  todos: []
});

function loadData(dataFile) {
  if (!fs.existsSync(dataFile)) {
    const data = emptyData();
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    fs.writeFileSync(dataFile, JSON.stringify(data, null, 2), "utf8");
    return data;
  }
  const parsed = JSON.parse(fs.readFileSync(dataFile, "utf8"));
  return {
    meta: parsed.meta || { version: 1 },
    users: Array.isArray(parsed.users) ? parsed.users : [],
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    todos: Array.isArray(parsed.todos) ? parsed.todos : []
  };
}

export function createStore({ dataFile }) {
  const data = loadData(dataFile);

  function save() {
    const dir = path.dirname(dataFile);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${dataFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, dataFile);
  }

  function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
  }

  return {
    findUserByUsername(username) {
      return data.users.find((u) => u.username === username) || null;
    },
    findUserById(id) {
      return data.users.find((u) => u.id === id) || null;
    },
    createUser({ username, passwordHash }) {
      const user = {
        id: crypto.randomUUID(),
        username,
        passwordHash,
        createdAt: new Date().toISOString()
      };
      data.users.push(user);
      save();
      return user;
    },

    createSession(userId, ttlDays) {
      const token = crypto.randomBytes(32).toString("hex");
      const now = Date.now();
      const session = {
        tokenHash: hashToken(token),
        userId,
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + ttlDays * 24 * 3600 * 1000).toISOString()
      };
      data.sessions = data.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
      data.sessions.push(session);
      save();
      return token;
    },
    getSessionUser(token) {
      if (!token) return null;
      const tokenHash = hashToken(token);
      const now = Date.now();
      const session = data.sessions.find(
        (s) => s.tokenHash === tokenHash && new Date(s.expiresAt).getTime() > now
      );
      if (!session) return null;
      return this.findUserById(session.userId);
    },
    deleteSession(token) {
      if (!token) return;
      const tokenHash = hashToken(token);
      const before = data.sessions.length;
      data.sessions = data.sessions.filter((s) => s.tokenHash !== tokenHash);
      if (data.sessions.length !== before) save();
    },

    listTodos(userId) {
      return data.todos.filter((t) => t.userId === userId);
    },
    getTodo(userId, id) {
      return data.todos.find((t) => t.userId === userId && t.id === id) || null;
    },
    createTodo(userId, fields) {
      const now = new Date().toISOString();
      const todo = {
        id: crypto.randomUUID(),
        userId,
        title: fields.title,
        notes: fields.notes || "",
        category: fields.category || "其他",
        priority: fields.priority || 2,
        dueDate: fields.dueDate || null,
        done: false,
        createdAt: now,
        updatedAt: now,
        completedAt: null
      };
      data.todos.push(todo);
      save();
      return todo;
    },
    updateTodo(userId, id, patch) {
      const todo = data.todos.find((t) => t.userId === userId && t.id === id);
      if (!todo) return null;
      Object.assign(todo, patch, { updatedAt: new Date().toISOString() });
      save();
      return todo;
    },
    deleteTodo(userId, id) {
      const index = data.todos.findIndex((t) => t.userId === userId && t.id === id);
      if (index === -1) return false;
      data.todos.splice(index, 1);
      save();
      return true;
    },
    countTodos() {
      return data.todos.length;
    },
    countUsers() {
      return data.users.length;
    },

    checkHealth() {
      try {
        fs.accessSync(path.dirname(dataFile), fs.constants.W_OK);
        return true;
      } catch {
        return false;
      }
    }
  };
}
