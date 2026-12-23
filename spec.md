# 轻待办 QingTodo · 需求规格说明书（spec.md）

> 课程：Vibe Coding 大模型驱动开发【微】 · 综合实训（全栈上线与 CI/CD）
> 方向：效率工具
> 版本：v1.0（2026-12）
> 说明：本文件先于代码编写，是后续 AI 编程迭代与验收的唯一依据。

---

## 1. 产品定位

**一句话定位**：为在校大学生提供「一句话记待办、按状态跟踪、按截止日提醒」的轻量个人待办 Web 应用。

**目标用户**：课程作业多、社团与个人事务交织的在校大学生（1–3 人小团队自用与推广）。

**核心痛点**：
- 作业、实验报告、社团任务散落在聊天记录、备忘录、纸质便签中，容易遗漏；
- 现有待办 App 录入字段多（标题、分类、优先级、日期逐个点选），随手记一条要 20–30 秒，坚持不下去；
- 没有截止日提醒与完成统计，无法快速看出「今天要交什么、还有多少没做」。

**现有做法为什么不好用**：备忘录只有纯文本、没有状态与截止日；大型协作工具太重，个人场景配置成本高。

**解决思路**：只保留个人最需要的「记录 → 跟踪 → 完成」闭环；把录入成本压到一句话——输入「明天 交高数作业 重要 #学习」，系统自动解析出截止日期、优先级与分类。

---

## 2. 功能范围

### 2.1 核心功能（3 个，形成业务闭环）

| 序号 | 功能 | 说明 | 闭环环节 |
| --- | --- | --- | --- |
| F1 | 账号注册 / 登录 / 退出与数据隔离 | 用户名 + 密码注册登录，密码 scrypt 加盐哈希；登录颁发随机 Token（服务端只存其 SHA-256）；所有待办接口按 userId 隔离，访问他人数据返回 404 | 身份与数据边界 |
| F2 | 待办增删改查与完成状态流转 | 新建、列表、编辑（标题/备注/分类/优先级/截止日）、勾选完成/恢复未完成、删除；完成时记录 completedAt | 核心业务闭环 |
| F3 | 搜索、筛选与统计概览 | 关键词搜索（标题/备注）、按状态（全部/未完成/已完成/已逾期）与分类筛选、排序；概览统计总数/未完成/已完成/已逾期/今日到期 | 信息检索与反馈 |

### 2.2 亮点功能（1 个）

| 序号 | 功能 | 说明 |
| --- | --- | --- |
| H1 | 一句话智能新建（自然语言解析） | 输入一句话，自动识别：相对/绝对日期（今天、明天、后天、N 天后、周X、下周X、M月D日、M/D）、优先级（紧急/重要/高 → 高；一般 → 中；默认低）、分类（#学习/#工作/#生活/#其他 或关键词归类），并生成干净的标题；解析结果以标签形式实时预览，可手动调整后保存。纯本地规则实现，不依赖外部 API，零延迟、零费用、可测试 |

### 2.3 非功能需求

- **性能**：单接口 P95 响应 < 200ms（本地 JSON 存储，数据量 < 1 万条待办）。
- **安全**：
  - 密码只存 scrypt 哈希（salt:hash），不存明文；
  - Token 服务端只存 SHA-256 摘要，有效期 7 天，退出即失效；
  - 前端不出现任何密钥、口令；仓库不含 `.env`、`data/`；
  - 所有写接口做输入类型与长度校验，非法输入返回 400。
- **可用性**：`/health` 返回 `{status:"ok", db:"ok"}`；服务重启后数据仍在（JSON 文件原子写入）。
- **错误处理**：API 统一错误体 `{"error":{"code":"...","message":"..."}}`；未知 API 返回 404 JSON；非 API 未知路径返回 404 页面；未捕获异常返回 500 JSON 并记录日志。
- **日志**：访问日志（JSON 行：requestId、method、path、status、durationMs）输出到 stdout；错误日志含堆栈。
- **兼容性**：Node.js ≥ 20，无原生依赖，单端口 HTTP 服务，监听 `0.0.0.0:$PORT`，可直接托管。

---

## 3. 数据模型

存储：单个 JSON 文件（默认 `./data/db.json`，可通过环境变量 `DATA_FILE` 指定），原子写入（先写 `.tmp` 再 rename）。

### 3.1 users

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | string(uuid) | 主键 |
| username | string | 唯一，3–20 位，字母/数字/下划线/中文 |
| passwordHash | string | `salt:hash`，scrypt 派生 64 字节 |
| createdAt | string(ISO8601) | 创建时间 |

### 3.2 sessions

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| tokenHash | string | Token 的 SHA-256，主键 |
| userId | string | 归属用户 |
| createdAt | string(ISO8601) | 创建时间 |
| expiresAt | string(ISO8601) | 过期时间（默认 7 天） |

### 3.3 todos

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | string(uuid) | 主键 |
| userId | string | 归属用户（数据隔离键） |
| title | string | 必填，1–100 字符 |
| notes | string | 可选，≤ 500 字符，默认 "" |
| category | string | 学习 / 工作 / 生活 / 其他，默认 "其他" |
| priority | number | 1 低 / 2 中 / 3 高，默认 2 |
| dueDate | string \| null | `YYYY-MM-DD` 或 null |
| done | boolean | 是否完成，默认 false |
| createdAt / updatedAt | string(ISO8601) | 创建 / 更新时间 |
| completedAt | string \| null | 完成时间，取消完成时置 null |

---

## 4. 接口契约

统一前缀 `/api`，请求/响应均为 `application/json; charset=utf-8`。鉴权头：`Authorization: Bearer <token>`。

### 4.1 认证

| 方法 | 路径 | 请求体 | 成功响应 | 失败 |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/register` | `{username, password}` | 201 `{token, user:{id,username}}` | 400 `INVALID_INPUT`；409 `USERNAME_TAKEN` |
| POST | `/api/auth/login` | `{username, password}` | 200 `{token, user:{id,username}}` | 400 `INVALID_INPUT`；401 `INVALID_CREDENTIALS` |
| POST | `/api/auth/logout` | 无（需鉴权） | 204 无内容 | 401 `UNAUTHORIZED` |
| GET | `/api/auth/me` | 无（需鉴权） | 200 `{user:{id,username}}` | 401 `UNAUTHORIZED` |

### 4.2 待办（全部需鉴权）

| 方法 | 路径 | 请求体 / 查询 | 成功响应 | 失败 |
| --- | --- | --- | --- | --- |
| GET | `/api/todos` | `?status=all\|active\|done\|overdue&category=&q=` | 200 `{items:[Todo], stats:{total,active,done,overdue,dueToday}}` | 400 `INVALID_QUERY` |
| POST | `/api/todos` | `{title, notes?, category?, priority?, dueDate?}` | 201 `{todo}` | 400 `INVALID_INPUT` |
| GET | `/api/todos/:id` | — | 200 `{todo}` | 404 `TODO_NOT_FOUND` |
| PATCH | `/api/todos/:id` | 任意可改字段（含 `done`） | 200 `{todo}` | 400 `INVALID_INPUT`；404 `TODO_NOT_FOUND` |
| DELETE | `/api/todos/:id` | — | 204 无内容 | 404 `TODO_NOT_FOUND` |

**列表排序规则**：未完成在前 → 有截止日期的按日期升序（无日期靠后）→ 优先级降序 → 创建时间降序。
**逾期定义**：`done=false` 且 `dueDate < 本地今天`。
**错误体**：`{"error":{"code":"INVALID_INPUT","message":"标题不能为空"}}`。

### 4.3 智能解析

| 方法 | 路径 | 请求体 | 响应 |
| --- | --- | --- | --- |
| POST | `/api/todos/parse` | `{text}`（需鉴权，1–200 字） | 200 `{title, category, priority, dueDate, matched:[...]}` |

解析规则优先级：显式 `#分类` > 关键词归类；显式「紧急/重要/高」= 3、「一般」= 2，默认 2；日期同时出现取最先匹配项；解析后从标题中移除命中的标记词与多余空格，标题为空时回退为原文。

### 4.4 系统

| 方法 | 路径 | 响应 |
| --- | --- | --- |
| GET | `/health` | 200 `{status:"ok", db:"ok", version, uptimeSec, timestamp}`；数据文件不可写时 503 `{status:"degraded", db:"error"}` |

---

## 5. 验收标准

1. 新用户注册后自动登录，刷新页面登录态保持；错误密码返回 401；重复用户名返回 409。
2. 用户 A 无法读取/修改/删除用户 B 的待办（返回 404），列表只含本人数据。
3. 创建 → 编辑 → 勾选完成 → 恢复 → 删除，全流程可用，统计数字随之变化。
4. 搜索「高数」、筛选「未完成 + 学习」、筛选「已逾期」结果正确；排序符合第 4.2 节。
5. 输入「明天 交高数作业 重要 #学习」解析为：dueDate=明天、priority=3、category=学习、title="交高数作业"。
6. `/health` 返回 200 且 `status=ok`；重启服务后数据不丢失。
7. 未知 API 返回 404 JSON；异常路径返回 500 JSON 且不泄露堆栈；未知页面返回 404 页面。
8. `npm run lint`、`npm test`、`npm run build` 在本地与 CI 中全部通过。

---

## 6. 可验证小任务（≥ 6 个）

| 序号 | 小任务 | 验收标准 | 对应测试 |
| --- | --- | --- | --- |
| T1 | 项目骨架、配置与数据层 | `createStore` 支持读写、原子落盘、重启后数据保留；`.env.example` 完整 | `store.test.mjs` |
| T2 | 认证接口与密码安全 | 注册/登录/退出/me 可用；密码不落明文；非法输入 400；重复用户名 409 | `auth.test.mjs` |
| T3 | 待办 CRUD 与数据隔离 | 增删改查全通；用户间隔离返回 404；非法字段 400 | `todos.test.mjs` |
| T4 | 搜索、筛选、排序与统计 | 关键词/状态/分类组合筛选正确；stats 计算正确；排序符合规则 | `todos.test.mjs` |
| T5 | 一句话智能解析 | 日期/优先级/分类/标题解析正确；边界输入不崩溃 | `parser.test.mjs` |
| T6 | 健康检查、错误处理与静态资源 | `/health` 200；未知 API 404 JSON；异常 500 JSON；首页可访问 | `system.test.mjs` |
| T7 | 前端页面与交互 | 登录注册、快速录入预览、筛选搜索、编辑弹窗、完成/删除、响应式布局 | 手工验收清单 |
| T8 | CI/CD 与部署 | `ci.yml` 在 push/PR 跑 lint+test+build；`deploy.yml` 主分支通过后部署；失败阻断 | GitHub Actions 运行记录 |

---

## 7. 安全与运维设计

- **密钥管理**：仓库只含 `.env.example`；运行时通过环境变量注入（本地 `.env` 由 `src/server.mjs` 读取，已被 `.gitignore` 忽略）；部署平台在控制台配置环境变量。
- **输入校验**：所有写接口校验类型、长度、枚举、日期格式（`^\d{4}-\d{2}-\d{2}$` 且为合法日期）；请求体上限 64KB，超限 413。
- **鉴权**：Bearer Token 随机 32 字节；过期自动清理；退出删除会话。
- **错误处理**：统一 `sendError`；未捕获异常捕获后返回 500 并记录 requestId 便于排查；不向客户端返回堆栈。
- **日志**：每请求一行 JSON 访问日志；错误日志含 requestId 与 stack。
- **健康检查**：`/health` 检查数据文件可写状态与进程运行时间，供部署平台与监控探活。
- **恢复与回滚**：数据文件写入采用「临时文件 + rename」原子替换；每日/每次部署前备份 `db.json`；回滚方案见 README。

## 8. CI/CD 设计

- **CI（ci.yml）**：`push`（任意分支）与 `pull_request` 触发；矩阵 Node 20；步骤：checkout → setup-node(cache npm) → `npm ci` → `npm run lint` → `npm test` → `npm run build`；任一阶段失败即失败。
- **CD（deploy.yml）**：`push` 到 `main` 或 `workflow_run`（CI 成功后）触发；重新执行 lint/test/build 作为门禁，再调用部署（支持 `DEPLOY_HOOK_URL` 部署钩子）；失败则部署步骤不执行且工作流标红；保留上一版本回滚说明。
- **分支保护建议**：main 分支要求 CI 通过才可合并。

## 9. 里程碑

1. 骨架 + 数据层 + spec（T1）
2. 认证（T2）→ 待办 CRUD/隔离（T3）→ 筛选统计（T4）→ 智能解析（T5）
3. 前端联调与样式（T7）
4. 健康检查/错误处理/日志（T6）
5. CI/CD 工作流与部署（T8）
