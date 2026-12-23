# 轻待办 QingTodo

> Vibe Coding 大模型驱动开发【微】 · 综合实训（全栈上线与 CI/CD）
> 实训方向：**效率工具** · 一句话记待办，按截止日稳稳交付的轻量个人待办 Web 应用。

## 在线访问

| 项目 | 地址 / 说明 |
| --- | --- |
| 系统线上地址 | https://qingtodo-app.app.workbuddy.host/?sharecode=LYSTMESCYL |
| 健康检查 | https://qingtodo-app.app.workbuddy.host/health （首次访问请先打开上面的分享链接以通过访问校验） |
| 演示账号 | `demo` / `demo123`（首次启动自动写入演示账号与 7 条种子待办） |
| Git 仓库地址 | https://github.com/ziwei355/qingtodo |
| GitHub Actions | 已真实运行：`CI` 成功（lint + 21 条测试 + 构建并上传 `dist`）；`Deploy (main)` 门禁通过后在部署步骤按设计失败阻断（未配置 `DEPLOY_HOOK_URL`）并触发回滚任务，详见仓库 Actions 页 |

## 功能清单

| 类型 | 功能 | 说明 |
| --- | --- | --- |
| 核心功能 | 账号注册 / 登录 / 退出与数据隔离 | 用户名 + 密码注册登录，scrypt 加盐哈希；Bearer Token 会话（服务端仅存 SHA-256）；所有待办按 userId 隔离，访问他人数据返回 404 |
| 核心功能 | 待办增删改查与完成状态流转 | 新建、列表、编辑（标题 / 备注 / 分类 / 优先级 / 截止日）、勾选完成 / 恢复、删除；记录 completedAt |
| 核心功能 | 搜索、筛选与统计概览 | 关键词搜索（标题 + 备注）、按状态（全部 / 未完成 / 已完成 / 已逾期）与分类筛选、统计卡（全部 / 未完成 / 已完成 / 已逾期 / 今日到期） |
| 亮点功能 | 一句话智能新建 | 输入「明天 交高数作业 重要 #学习」，自动解析截止日期、优先级、分类并生成干净标题，解析结果可手动调整后再保存 |

## 技术栈

| 层次 | 选型 | 说明 |
| --- | --- | --- |
| 前端 | 原生 HTML + CSS + JavaScript（无框架、无构建依赖） | 单页应用，响应式布局，零运行时依赖，加载快 |
| 后端接口 | Node.js 20+ 原生 `node:http` | 无 Express 等第三方运行时依赖，接口路由与中间件自实现，便于理解与审计 |
| 持久化 | JSON 文件存储（`data/db.json`）+ 原子写入 | 单端口服务即可部署，无需外部数据库；重启数据不丢失 |
| 测试 | Node 内置 `node:test` + `fetch` | 21 条自动化测试，覆盖解析、存储、认证、待办、系统 |
| 代码规范 | ESLint 9（flat config） | `npm run lint` |
| CI/CD | GitHub Actions（`ci.yml`、`deploy.yml`） | push / PR 自动 lint + test + build；main 分支校验通过后触发部署钩子 + /health 探活，失败自动尝试回滚钩子 |
| AI 编程工具 | WorkBuddy（Vibe Coding） | 过程记录见 `AI_LOG.md` |
| 部署平台 | WorkBuddy 发布应用（Node HTTP 服务托管） | 单端口公网 HTTPS 访问 |

## 本地启动

要求：Node.js ≥ 20，npm ≥ 10。

```bash
# 1. 安装依赖（仅 ESLint 等开发依赖）
npm install

# 2. 启动服务（默认 http://localhost:3000）
npm start

# 3. 浏览器访问
# http://localhost:3000
```

首次启动会自动创建 `data/db.json`，并写入演示账号 `demo / demo123` 与 7 条种子待办。也可以在启动前手动初始化：

```bash
npm run seed
```

### 常用脚本

| 命令 | 作用 |
| --- | --- |
| `npm start` | 启动生产服务（读取 `PORT`、`HOST`、`DATA_FILE` 等环境变量） |
| `npm run dev` | 开发模式（`node --watch`，改代码自动重启） |
| `npm test` | 运行全部自动化测试（21 条） |
| `npm run lint` | ESLint 代码规范检查 |
| `npm run build` | 校验并生成 `dist/` 静态产物与 `version.json` |
| `npm run ci` | 本地一键等价 CI：lint → test → build |
| `npm run seed` | 手动写入演示账号与种子数据（已有用户时跳过） |

### 环境变量

复制 `.env.example` 为 `.env`（`.env` 已被 `.gitignore` 忽略，**严禁提交**）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 监听端口，部署平台会自动注入 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `DATA_FILE` | `./data/db.json` | 数据文件路径 |
| `SESSION_TTL_DAYS` | `7` | 登录会话有效天数 |
| `SEED_DEMO` | `true` | 首次启动是否自动写入演示数据 |
| `DEMO_USERNAME` / `DEMO_PASSWORD` | `demo` / `demo123` | 演示账号（生产环境建议通过平台环境变量覆盖） |
| `LOG_LEVEL` | `info` | 日志级别 |

## 接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/health` | 健康检查，返回 `{status:"ok", db:"ok", ...}` |
| POST | `/api/auth/register` | 注册并自动登录 |
| POST | `/api/auth/login` | 登录 |
| POST | `/api/auth/logout` | 退出（需 Token） |
| GET | `/api/auth/me` | 当前用户（需 Token） |
| POST | `/api/todos/parse` | 一句话智能解析（需 Token） |
| GET | `/api/todos` | 列表 + 统计，支持 `status`、`category`、`q` |
| POST | `/api/todos` | 新建待办 |
| GET / PATCH / DELETE | `/api/todos/:id` | 查看 / 修改（含 `done` 状态流转） / 删除 |

完整契约、数据模型与验收标准见 [`spec.md`](./spec.md)。

> 鉴权方式：除 `POST /api/auth/register`、`POST /api/auth/login`、`GET /health` 外，接口需在请求头携带 `Authorization: Bearer <token>` 或 `X-Auth-Token: <token>`（两者等价，后者用于兼容会剥离 `Authorization` 的托管网关）。

## 自动化测试

```bash
npm test
```

| 测试文件 | 条数 | 覆盖内容 |
| --- | --- | --- |
| `tests/parser.test.mjs` | 7 | 一句话解析：相对日期、N 天后、周X / 下周X、M月D日、优先级、分类、边界输入 |
| `tests/store.test.mjs` | 2 | 数据持久化（重启重载）、密码哈希加盐与校验 |
| `tests/auth.test.mjs` | 4 | 注册 / 登录 / 退出 / me、重复用户名、短密码、明文密码不落库、两种鉴权头兼容 |
| `tests/todos.test.mjs` | 5 | CRUD 与完成状态流转、输入校验、用户间数据隔离、筛选排序统计、解析接口 |
| `tests/system.test.mjs` | 3 | `/health`、静态页面与 404、路径穿越、404/400/413 错误处理 |

## 部署与 CI/CD

### 当前线上部署方式

通过 WorkBuddy「发布应用」将项目作为 Node.js 单端口 HTTP 服务托管：

- 服务监听 `0.0.0.0:$PORT`；
- 静态资源来自 `public/`（或构建产物 `dist/`）；
- 数据持久化到 `data/db.json`（项目目录内，随实例保留）；
- 首次启动自动写入演示账号与种子数据。

### GitHub Actions 流水线

工作流文件位于 `.github/workflows/`：

| 文件 | 触发条件 | 步骤 |
| --- | --- | --- |
| `ci.yml` | 任意分支 `push`、`pull_request` | checkout → setup-node 20（npm 缓存）→ `npm ci` → `npm run lint` → `npm test` → `npm run build` → 上传 `dist` 产物；任一步失败即失败 |
| `deploy.yml` | `push` 到 `main`、手动触发 | `verify`（lint + test + build）→ `deploy`（校验 `DEPLOY_HOOK_URL` 密钥，POST 部署钩子，并对 `APP_BASE_URL/health` 连续探活 12 次）→ 若部署失败，`rollback` 任务尝试调用 `ROLLBACK_HOOK_URL` 回滚 |

**仓库与真实运行情况：** 代码已推送到 `main`（14 次小步提交），push 后自动触发两条工作流并已实际运行：

- `CI`：成功——`npm ci → lint → 21 条测试通过 → build`，上传 `dist` 产物；
- `Deploy (main)`：`verify` 门禁成功 → `Deploy to production` 因未配置 `DEPLOY_HOOK_URL` 按设计失败并阻断发布 → `Rollback on failed deploy` 任务执行并提示手动回滚步骤。
- 线上当前由 WorkBuddy 发布应用托管，因此 `deploy.yml` 的部署钩子尚未接入；接入任意 Deploy Hook（Render Deploy Hook、云服务器 webhook 等）后即可实现主分支自动发布。

**启用自动部署所需配置（Settings → Secrets and variables → Actions）：**

- `DEPLOY_HOOK_URL`：部署平台提供的 Deploy Hook（如 Render Deploy Hook、云服务器 webhook）；**未配置时 `deploy` 步骤会直接失败并阻止发布**；
- `ROLLBACK_HOOK_URL`（可选）：回滚钩子；
- Variables：`APP_BASE_URL`（线上地址，用于部署后 `/health` 探活）。

**失败阻断记录复现方法**：新建分支，故意提交一处破坏测试的改动（例如修改 `tests/parser.test.mjs` 的期望值或让 `src/parser.mjs` 返回错误优先级）并推送，CI 会在 `Test` 步骤标红；修复后推送同一分支，流水线恢复绿色。

## 回滚与恢复

1. **应用版本回滚**：GitHub Actions 中 `deploy` 失败会自动尝试 `rollback` 钩子；若无自动钩子，在部署平台（WorkBuddy「设置—数据管理—应用」或云平台控制台）回退到上一个可用版本，或本地执行 `git revert <问题提交> && git push origin main` 触发重新部署。
2. **数据恢复**：每次写入采用「临时文件 + rename」原子替换，不会产生半截 JSON；部署前可备份 `data/db.json`，出现误删时用备份覆盖后重启服务。
3. **恢复确认**：访问 `/health` 返回 `{"status":"ok","db":"ok"}`，用演示账号登录并检查待办列表与统计数据正常。

## 目录结构

```
qingtodo/
├─ .github/workflows/        # ci.yml（CI）、deploy.yml（主分支部署与回滚）
├─ public/                   # 前端静态资源：index.html / styles.css / app.js / 404.html
├─ scripts/                  # build.mjs（构建）、seed.mjs（种子数据）
├─ src/
│  ├─ server.mjs             # 启动入口：.env 读取、建服务、优雅退出
│  ├─ app.mjs                # 路由、鉴权、校验、错误处理、静态资源、访问日志
│  ├─ db.mjs                 # JSON 存储（原子写入）与会话/待办/用户操作
│  ├─ auth.mjs               # scrypt 密码哈希与校验
│  ├─ parser.mjs             # 一句话智能解析规则
│  ├─ seed.mjs               # 演示账号与种子数据
│  └─ config.mjs             # 环境配置
├─ tests/                    # node:test 自动化测试（21 条）
├─ spec.md                   # 需求规格、数据模型、接口契约、验收标准、小任务
├─ AI_LOG.md                 # Vibe Coding 提示词与迭代记录
├─ .env.example              # 环境变量示例（不含任何真实密钥）
├─ eslint.config.mjs
└─ package.json
```

## 安全与运维说明

- 仓库内不含 `.env`、数据库口令、账号密码；`.env.example` 仅含示例键；
- 密码使用 scrypt + 随机盐哈希存储，数据文件不含明文密码；
- Token 32 字节随机，服务端仅存 SHA-256 摘要，7 天过期，退出即失效；
- 所有待办查询强制拼接 `userId`，实现用户间数据隔离；
- 输入校验覆盖用户名、密码长度、标题长度、备注长度、分类枚举、优先级 1–3、日期格式与有效性；请求体上限 64KB；
- 统一错误体 `{"error":{"code","message"}}`；未捕获异常返回 500 JSON 并写错误日志（含 requestId 与堆栈），不向客户端泄露堆栈；
- 每个请求输出一行 JSON 访问日志（method / path / status / durationMs / requestId）到 stdout；
- `/health` 检查数据目录可写性与运行时间，供平台与 `deploy.yml` 探活；
- 设置 `X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy` 安全响应头，静态资源做路径穿越防护。
