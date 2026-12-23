(function () {
  "use strict";

  const TOKEN_KEY = "qingtodo_token";
  const state = {
    token: localStorage.getItem(TOKEN_KEY) || "",
    user: null,
    todos: [],
    stats: { total: 0, active: 0, done: 0, overdue: 0, dueToday: 0 },
    filters: { status: "all", category: "", q: "" },
    onlyToday: false,
    parsed: null,
    parsedFor: "",
    editingId: null,
    authMode: "login"
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function todayStr() {
    const d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function addDaysStr(offset) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  let toastTimer = null;
  function toast(message, isError) {
    const el = $("toast");
    el.textContent = message;
    el.classList.toggle("error", !!isError);
    el.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove("show");
    }, 2400);
  }

  function handleUnauthorized() {
    state.token = "";
    state.user = null;
    state.todos = [];
    localStorage.removeItem(TOKEN_KEY);
    showAuth();
  }

  function api(path, options) {
    const opts = options || {};
    const headers = {};
    if (state.token) {
      headers.Authorization = "Bearer " + state.token;
      headers["X-Auth-Token"] = state.token;
    }
    const init = { method: opts.method || "GET", headers: headers };
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    return fetch(path, init)
      .catch(function () {
        throw { status: 0, code: "NETWORK_ERROR", message: "网络异常，请检查网络后重试" };
      })
      .then(function (res) {
        if (res.status === 204) return null;
        return res
          .json()
          .catch(function () {
            return null;
          })
          .then(function (data) {
            if (!res.ok) {
              const isAuthPath = path.indexOf("/api/auth/login") === 0 || path.indexOf("/api/auth/register") === 0;
              if (res.status === 401 && !isAuthPath) handleUnauthorized();
              const err = (data && data.error) || {};
              throw {
                status: res.status,
                code: err.code || "ERROR",
                message: err.message || "请求失败（" + res.status + "）"
              };
            }
            return data;
          });
      });
  }

  /* ---------------- 认证视图 ---------------- */
  function showAuth() {
    $("app-view").classList.add("hidden");
    $("auth-view").classList.remove("hidden");
    $("auth-error").hidden = true;
    setAuthMode(state.authMode || "login");
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    const isLogin = mode === "login";
    $("tab-login").classList.toggle("active", isLogin);
    $("tab-login").setAttribute("aria-selected", String(isLogin));
    $("tab-register").classList.toggle("active", !isLogin);
    $("tab-register").setAttribute("aria-selected", String(!isLogin));
    $("auth-submit").textContent = isLogin ? "登录" : "注册并登录";
    $("auth-password").setAttribute("autocomplete", isLogin ? "current-password" : "new-password");
    $("auth-error").hidden = true;
  }

  function showAuthError(message) {
    const el = $("auth-error");
    el.textContent = message;
    el.hidden = false;
  }

  function onAuthSubmit(event) {
    event.preventDefault();
    const username = $("auth-username").value.trim();
    const password = $("auth-password").value;
    if (!username || !password) {
      showAuthError("请输入用户名和密码");
      return;
    }
    const isLogin = state.authMode === "login";
    if (!isLogin && password.length < 6) {
      showAuthError("密码至少 6 位");
      return;
    }
    const btn = $("auth-submit");
    btn.disabled = true;
    api(isLogin ? "/api/auth/login" : "/api/auth/register", {
      method: "POST",
      body: { username: username, password: password }
    })
      .then(function (data) {
        state.token = data.token;
        state.user = data.user;
        localStorage.setItem(TOKEN_KEY, data.token);
        $("auth-password").value = "";
        toast(isLogin ? "欢迎回来，" + data.user.username : "注册成功，已自动登录");
        enterApp();
      })
      .catch(function (err) {
        showAuthError(err.message || "操作失败，请重试");
      })
      .then(function () {
        btn.disabled = false;
      });
  }

  /* ---------------- 主界面 ---------------- */
  function enterApp() {
    $("auth-view").classList.add("hidden");
    $("app-view").classList.remove("hidden");
    $("username-display").textContent = state.user ? state.user.username : "";
    updateHero();
    loadTodos();
  }

  function updateHero() {
    const now = new Date();
    const hour = now.getHours();
    let greet = "你好";
    if (hour < 6) greet = "夜深了";
    else if (hour < 11) greet = "早上好";
    else if (hour < 14) greet = "中午好";
    else if (hour < 18) greet = "下午好";
    else greet = "晚上好";
    $("greeting").textContent = greet + "，今天要交什么？";
    const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    let line = (now.getMonth() + 1) + "月" + now.getDate() + "日 " + weekdays[now.getDay()];
    if (state.user) line = state.user.username + " · " + line;
    $("today-line").textContent = line + " · 把要做的事写下来，一件一件完成。";
  }

  function buildQuery() {
    const params = new URLSearchParams();
    params.set("status", state.filters.status);
    if (state.filters.category) params.set("category", state.filters.category);
    if (state.filters.q) params.set("q", state.filters.q);
    return params.toString();
  }

  function loadTodos() {
    return api("/api/todos?" + buildQuery())
      .then(function (data) {
        state.todos = data.items || [];
        state.stats = data.stats || state.stats;
        renderStats();
        renderList();
      })
      .catch(function (err) {
        if (err.status !== 401) toast(err.message || "加载失败", true);
      });
  }

  function renderStats() {
    const s = state.stats;
    $("stat-total").textContent = String(s.total);
    $("stat-active").textContent = String(s.active);
    $("stat-done").textContent = String(s.done);
    $("stat-overdue").textContent = String(s.overdue);
    $("stat-dueToday").textContent = String(s.dueToday);
    document.querySelectorAll(".stat-card").forEach(function (card) {
      const key = card.getAttribute("data-stat");
      const hasValue = key === "overdue" || key === "dueToday";
      card.classList.toggle("has-value", hasValue && Number(s[key]) > 0);
      let active = false;
      if (key === "total") active = state.filters.status === "all" && !state.onlyToday;
      else if (key === "dueToday") active = state.onlyToday;
      else active = state.filters.status === key && !state.onlyToday;
      card.classList.toggle("active", active);
    });
    document.querySelectorAll("#status-filter .seg").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-status") === state.filters.status && !state.onlyToday);
    });
  }

  function formatDue(todo) {
    if (!todo.dueDate) return null;
    const today = todayStr();
    let text = "";
    let cls = "";
    const parts = todo.dueDate.split("-");
    const label = Number(parts[1]) + "月" + Number(parts[2]) + "日";
    if (todo.done) {
      text = label;
    } else if (todo.dueDate < today) {
      text = "已逾期 · " + label;
      cls = "due-overdue";
    } else if (todo.dueDate === today) {
      text = "今天到期";
      cls = "due-today";
    } else if (todo.dueDate === addDaysStr(1)) {
      text = "明天到期";
      cls = "due-today";
    } else {
      text = label;
    }
    return { text: text, cls: cls, overdue: !todo.done && todo.dueDate < today };
  }

  function iconEdit() {
    return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>';
  }

  function iconTrash() {
    return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>';
  }

  function renderItem(todo) {
    const due = formatDue(todo);
    const visibleOverdue = due && due.overdue;
    const chips = [];
    chips.push('<span class="chip cat-' + escapeHtml(todo.category) + '">' + escapeHtml(todo.category) + "</span>");
    if (todo.priority === 3) chips.push('<span class="chip prio-3">高优先级</span>');
    if (todo.priority === 1) chips.push('<span class="chip prio-1">低优先级</span>');
    if (due) chips.push('<span class="chip ' + due.cls + '">' + escapeHtml(due.text) + "</span>");
    if (todo.done) chips.push('<span class="chip done-chip">已完成</span>');
    const notes = todo.notes ? '<div class="todo-notes">' + escapeHtml(todo.notes) + "</div>" : "";
    return (
      '<li class="todo-item' + (todo.done ? " done" : "") + (visibleOverdue ? " overdue" : "") + '" data-id="' + escapeHtml(todo.id) + '">' +
      '<input class="checkbox" type="checkbox" data-action="toggle" aria-label="标记完成" ' + (todo.done ? "checked" : "") + ">" +
      '<div class="todo-body">' +
      '<div class="todo-title">' + escapeHtml(todo.title) + "</div>" +
      notes +
      '<div class="todo-meta">' + chips.join("") + "</div>" +
      "</div>" +
      '<div class="todo-actions">' +
      '<button type="button" class="icon-btn" data-action="edit" aria-label="编辑待办" title="编辑">' + iconEdit() + "</button>" +
      '<button type="button" class="icon-btn danger" data-action="delete" aria-label="删除待办" title="删除">' + iconTrash() + "</button>" +
      "</div>" +
      "</li>"
    );
  }

  function renderList() {
    let items = state.todos;
    if (state.onlyToday) {
      const today = todayStr();
      items = items.filter(function (t) {
        return !t.done && t.dueDate === today;
      });
    }
    const list = $("todo-list");
    list.innerHTML = items.map(renderItem).join("");
    const filtered = state.filters.status !== "all" || state.filters.category || state.filters.q || state.onlyToday;
    $("list-count").textContent = "当前显示 " + items.length + " 条 / 共 " + state.stats.total + " 条待办";
    $("empty-state").classList.toggle("hidden", items.length > 0);
    if (items.length === 0) {
      $("empty-title").textContent = filtered ? "没有符合条件的待办" : "还没有待办";
      $("empty-sub").textContent = filtered
        ? "换个筛选条件或清空搜索关键词试试。"
        : "在上方输入一句话开始记录，例如「明天 交高数作业 重要 #学习」。";
    }
  }

  function findTodo(id) {
    for (let i = 0; i < state.todos.length; i += 1) {
      if (state.todos[i].id === id) return state.todos[i];
    }
    return null;
  }

  function onListClick(event) {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const li = target.closest(".todo-item");
    if (!li) return;
    const todo = findTodo(li.getAttribute("data-id"));
    if (!todo) return;
    const action = target.getAttribute("data-action");
    if (action === "edit") openEdit(todo);
    else if (action === "delete") removeTodo(todo);
  }

  function onListChange(event) {
    const target = event.target;
    if (target.getAttribute("data-action") !== "toggle") return;
    const li = target.closest(".todo-item");
    const todo = li ? findTodo(li.getAttribute("data-id")) : null;
    if (!todo) return;
    api("/api/todos/" + encodeURIComponent(todo.id), {
      method: "PATCH",
      body: { done: target.checked }
    })
      .then(function () {
        toast(target.checked ? "已完成，干得漂亮！" : "已恢复为未完成");
        return loadTodos();
      })
      .catch(function (err) {
        toast(err.message || "更新失败", true);
        loadTodos();
      });
  }

  function removeTodo(todo) {
    if (!window.confirm("确定删除「" + todo.title + "」吗？删除后不可恢复。")) return;
    api("/api/todos/" + encodeURIComponent(todo.id), { method: "DELETE" })
      .then(function () {
        toast("已删除");
        return loadTodos();
      })
      .catch(function (err) {
        toast(err.message || "删除失败", true);
      });
  }

  /* ---------------- 一句话智能录入 ---------------- */
  let parseTimer = null;
  function scheduleParse() {
    if (parseTimer) clearTimeout(parseTimer);
    const text = $("quick-input").value.trim();
    if (state.parsedFor !== text) {
      state.parsed = null;
      $("parse-preview").hidden = true;
    }
    if (text.length < 2) return;
    parseTimer = setTimeout(function () {
      api("/api/todos/parse", { method: "POST", body: { text: text } })
        .then(function (data) {
          if ($("quick-input").value.trim() !== text) return;
          state.parsed = data;
          state.parsedFor = text;
          showPreview(data);
        })
        .catch(function () {
          /* 解析失败不打断输入，提交时会再次解析或按原文创建 */
        });
    }, 260);
  }

  function showPreview(data) {
    $("parse-title").textContent = data.title || "（无标题）";
    $("parse-date").value = data.dueDate || "";
    $("parse-priority").value = String(data.priority);
    $("parse-category").value = data.category;
    const matched = data.matched || [];
    $("parse-hint").textContent = matched.length
      ? "已识别：" + matched.join(" · ") + "（可手动调整后点击「添加」）"
      : "未识别到日期/优先级，已按默认值填充（可手动调整后点击「添加」）";
    $("parse-preview").hidden = false;
  }

  function onQuickSubmit(event) {
    event.preventDefault();
    const text = $("quick-input").value.trim();
    if (!text) {
      toast("请先输入待办内容", true);
      return;
    }
    const btn = event.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    let parsedPromise;
    if (state.parsed && state.parsedFor === text) {
      parsedPromise = Promise.resolve(state.parsed);
    } else {
      parsedPromise = api("/api/todos/parse", { method: "POST", body: { text: text } });
    }
    parsedPromise
      .then(function (parsed) {
        const payload = {
          title: parsed.title || text,
          category: state.parsedFor === text ? $("parse-category").value : parsed.category,
          priority: state.parsedFor === text ? Number($("parse-priority").value) : parsed.priority,
          dueDate: state.parsedFor === text ? $("parse-date").value || null : parsed.dueDate
        };
        return api("/api/todos", { method: "POST", body: payload });
      })
      .then(function () {
        $("quick-input").value = "";
        $("parse-preview").hidden = true;
        state.parsed = null;
        state.parsedFor = "";
        toast("已添加待办");
        return loadTodos();
      })
      .catch(function (err) {
        if (err.status !== 401) toast(err.message || "添加失败", true);
      })
      .then(function () {
        btn.disabled = false;
      });
  }

  /* ---------------- 编辑弹窗 ---------------- */
  function openEdit(todo) {
    state.editingId = todo.id;
    $("edit-title").value = todo.title;
    $("edit-notes").value = todo.notes || "";
    $("edit-category").value = todo.category;
    $("edit-priority").value = String(todo.priority);
    $("edit-duedate").value = todo.dueDate || "";
    $("edit-error").hidden = true;
    $("edit-modal").classList.remove("hidden");
    $("edit-title").focus();
  }

  function closeEdit() {
    state.editingId = null;
    $("edit-modal").classList.add("hidden");
  }

  function onEditSubmit(event) {
    event.preventDefault();
    const id = state.editingId;
    if (!id) return;
    const title = $("edit-title").value.trim();
    if (!title) {
      $("edit-error").textContent = "标题不能为空";
      $("edit-error").hidden = false;
      return;
    }
    const payload = {
      title: title,
      notes: $("edit-notes").value.trim(),
      category: $("edit-category").value,
      priority: Number($("edit-priority").value),
      dueDate: $("edit-duedate").value || null
    };
    $("edit-save").disabled = true;
    api("/api/todos/" + encodeURIComponent(id), { method: "PATCH", body: payload })
      .then(function () {
        closeEdit();
        toast("已保存修改");
        return loadTodos();
      })
      .catch(function (err) {
        $("edit-error").textContent = err.message || "保存失败";
        $("edit-error").hidden = false;
      })
      .then(function () {
        $("edit-save").disabled = false;
      });
  }

  /* ---------------- 筛选、搜索、统计卡 ---------------- */
  function setStatus(status) {
    state.filters.status = status;
    state.onlyToday = false;
    renderStats();
    loadTodos();
  }

  let searchTimer = null;
  function onSearchInput() {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      state.filters.q = $("search-input").value.trim();
      loadTodos();
    }, 240);
  }

  function onStatsClick(event) {
    const card = event.target.closest(".stat-card");
    if (!card) return;
    const key = card.getAttribute("data-stat");
    if (key === "total") setStatus("all");
    else if (key === "active" || key === "done" || key === "overdue") setStatus(key);
    else if (key === "dueToday") {
      state.filters.status = "all";
      state.filters.category = "";
      state.filters.q = "";
      $("category-filter").value = "";
      $("search-input").value = "";
      state.onlyToday = true;
      renderStats();
      loadTodos();
    }
  }

  /* ---------------- 启动 ---------------- */
  function bindEvents() {
    $("tab-login").addEventListener("click", function () {
      setAuthMode("login");
    });
    $("tab-register").addEventListener("click", function () {
      setAuthMode("register");
    });
    $("auth-form").addEventListener("submit", onAuthSubmit);
    $("logout-btn").addEventListener("click", function () {
      api("/api/auth/logout", { method: "POST" })
        .catch(function () {
          return null;
        })
        .then(function () {
          handleUnauthorized();
          toast("已退出登录");
        });
    });
    $("quick-input").addEventListener("input", scheduleParse);
    $("quick-form").addEventListener("submit", onQuickSubmit);
    $("todo-list").addEventListener("click", onListClick);
    $("todo-list").addEventListener("change", onListChange);
    $("edit-form").addEventListener("submit", onEditSubmit);
    $("edit-cancel").addEventListener("click", closeEdit);
    $("edit-modal").addEventListener("click", function (event) {
      if (event.target === $("edit-modal")) closeEdit();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !$("edit-modal").classList.contains("hidden")) closeEdit();
    });
    document.querySelectorAll("#status-filter .seg").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setStatus(btn.getAttribute("data-status"));
      });
    });
    $("category-filter").addEventListener("change", function () {
      state.filters.category = $("category-filter").value;
      loadTodos();
    });
    $("search-input").addEventListener("input", onSearchInput);
    $("refresh-btn").addEventListener("click", function () {
      loadTodos().then(function () {
        toast("已刷新");
      });
    });
    $("stats").addEventListener("click", onStatsClick);
  }

  function init() {
    bindEvents();
    if (!state.token) {
      showAuth();
      return;
    }
    api("/api/auth/me")
      .then(function (data) {
        state.user = data.user;
        enterApp();
      })
      .catch(function () {
        handleUnauthorized();
      });
  }

  init();
})();
