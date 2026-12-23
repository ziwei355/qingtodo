# AI_LOG · Vibe Coding 提示词与迭代记录

> 工具：WorkBuddy（大模型驱动开发） · 项目：轻待办 QingTodo
> 说明：按时间顺序记录关键提示词（摘要）、AI 输出、我的处理与原因，以及被测试捕获的「AI 翻车」事件。

## 第 1 轮：依据 spec 生成项目骨架与核心模块

**提示词（摘要）**
> 按 `spec.md` 生成 Node.js 20 项目：`src/config.mjs`、`src/db.mjs`（JSON 原子写入）、`src/auth.mjs`（scrypt 哈希）、`src/parser.mjs`（一句话解析）；不要引入运行时第三方依赖，所有写接口做输入校验，错误统一为 `{"error":{"code","message"}}`。

**AI 输出**
- 生成配置、存储、认证、解析、路由、前端页面与测试文件；路由用 `node:http` 手写分发。

**我的处理**
- 采纳：整体结构、scrypt 参数（16 字节盐 + 64 字节密钥）、Token 仅存 SHA-256、待办查询强制携带 `userId`；
- 修改：把 `app.js` 中多余的优先级映射常量删除；把 `package.json` 的 `test` 脚本由 `node --test tests/` 改为 `node --test`（Windows 下前者被当作模块路径导致找不到测试）；
- 原因：保证零运行时依赖、结构可测、命令跨平台可用。

## 第 2 轮：实现「一句话智能新建」解析器

**提示词（摘要）**
> 实现 `parseQuickInput(text, now)`：识别 今天/明天/后天/大后天、N 天后、周X、下周X、M月D日、M/D 等日期；识别 紧急/重要/高/一般 等优先级；识别 `#学习` 等显式分类与关键词归类；返回清洗后的标题与命中说明，非法日期不能抛异常。

**AI 初版问题（设计阶段复盘）**
- AI 初版把日期规则写成一条超长正则，导致「下周三」会被「周三」分支抢先匹配、「3天后」被「后天」分支误命中，且无法从标题中精确移除命中的片段；
- 修正方式：拆分为「相对日 → N 天后 → 下周X → 周X → M月D日 → M/D」六段顺序匹配，每段抽离命中区间后再在剩余文本上继续解析；非法日期（如 2 月 30 日）返回 `null` 不抛错；
- 补充 7 条单元测试覆盖上述边界（含固定基准时间 2026-12-23 周三）。

**我的处理**
- 采纳分步匹配方案；保留「显式 `#分类` 优先于关键词归类」规则；
- 测试全部通过。

## 第 3 轮：请求体超限保护（⚠️ AI 翻车：被测试捕获）

**提示词（摘要）**
> 所有写接口读取 JSON 请求体，限制 64KB，超限返回 413，非法 JSON 返回 400，不能让异常进程崩溃。

**AI 初版输出（有缺陷）**
```js
req.on("data", (chunk) => {
  size += chunk.length;
  if (size > MAX_BODY_BYTES) {
    reject(new HttpError(413, "PAYLOAD_TOO_LARGE", "请求体过大（上限 64KB）"));
    req.destroy();   // ← 问题所在
    return;
  }
  chunks.push(chunk);
});
```

**如何被发现**
- 运行 `npm test`，`tests/system.test.mjs` 中「超大请求体 413」用例失败：
  ```
  not ok 15 - 错误处理：未知接口 404 JSON，非法 JSON 400，超大请求体 413
  error: 'fetch failed'
  code: 'ERR_TEST_FAILURE'
  ```
- 排查：`req.destroy()` 在写出 413 响应之前直接销毁连接，客户端收到的是连接重置（`fetch failed` / ECONNRESET），而不是 413 状态码；虽然服务端「拒绝」了请求，但调用方无法得到明确错误。

**修正**
```js
let rejected = false;
req.on("data", (chunk) => {
  if (rejected) return;              // 丢弃后续数据，等响应写回
  size += chunk.length;
  if (size > MAX_BODY_BYTES) {
    rejected = true;
    reject(new HttpError(413, "PAYLOAD_TOO_LARGE", "请求体过大（上限 64KB）"));
    return;
  }
  chunks.push(chunk);
});
```
- 同时给 `end` 回调加 `if (rejected) return;` 避免重复 resolve。
- 重新运行 `npm test`：20 条测试全部通过。

**结论**
- 「保护进程」与「给调用方正确反馈」要同时满足；后续所有错误分支都遵循「先写响应、不提前毁连接」的原则。

## 第 4 轮：前端单页与 ESLint 规范收敛

**提示词（摘要）**
> 写 `public/index.html`、`styles.css`、`app.js`：登录/注册切换、统计卡、一句话快速录入（实时调用 `/api/todos/parse` 预览可调整）、状态/分类/搜索筛选、编辑弹窗、删除确认、响应式布局；注意 XSS 转义与 401 自动回登录页。

**AI 初版问题**
- 前端脚本全部使用 `var`，与 ESLint `no-var` 规则冲突，`npm run lint` 报 63 个错误（可自动修复）；
- 一处未使用常量 `PRIORITY_TEXT` 触发 `no-unused-vars`。

**我的处理**
- 执行 `npx eslint . --fix` 批量改为 `const/let`；
- 手动删除未使用常量；
- 增加 `globals` 依赖区分 Node / 浏览器全局，`eslint.config.mjs` 改为 flat config；`npm run lint` 通过（0 error / 0 warning）；
- 所有用户输入经 `escapeHtml` 转义后插入 DOM，避免 XSS。

## 第 5 轮：CI/CD 工作流与部署配置

**提示词（摘要）**
> 生成 `.github/workflows/ci.yml`（push + PR：npm ci → lint → test → build → 上传产物）与 `deploy.yml`（main 分支：verify 门禁 → 部署钩子 → /health 探活 → 失败回滚钩子），未配置密钥时必须失败阻断。

**AI 输出与我的处理**
- 采纳工作流结构；把部署步骤改为读取 `secrets.DEPLOY_HOOK_URL`，为空时 `echo "::error::..." && exit 1`，确保未配置即阻断；
- 补充 `concurrency` 防止并发部署；增加 `rollback` job（`if: failure()`）；
- **部署排查（另一处真实问题）**：首次发布到 WorkBuddy 托管失败，报错 `SITES_INSTALL_FAILED / EALLOWREMOTE`，原因是 `package-lock.json` 由本机镜像生成，`resolved` 指向 `registry.npmmirror.com` 被托管沙箱判定为 remote 包拒绝安装。处理：将 lockfile 的 resolved 全部改写为 `https://registry.npmjs.org/` 并新增 `.npmrc` 固定官方源，重新发布成功，`/health` 返回 `{"status":"ok","db":"ok"}`。

## 第 6 轮：线上部署联调（⚠️ 线上翻车：鉴权头被托管网关剥离）

**现象**
- 线上首次发布成功后，登录接口 `POST /api/auth/login` 返回 200 并带回 token，但随即 `/api/todos` 返回 401，前端被 `handleUnauthorized()` 踢回登录页；
- 本地与自动化测试全部正常，curl 用 `Authorization: Bearer <token>` 访问线上 `/api/auth/me` 也是 401，而登录成功那一刻的 token 是刚签发的。

**排查过程**
1. 用 `curl` 对比：`/health` 连续两次 `uptimeSec` 由 319 → 322 单调递增，排除多实例/多副本导致会话落在别的进程；
2. 临时在浏览器内注入探针脚本：`fetch('/api/auth/login') → 200`、`fetch('/health') → 200`，说明网络与网关可达、body 正常；
3. 注册新用户后用刚返回的 token 立刻请求 `/api/auth/me` 仍为 401 → 判断托管网关在转发时剥离了 `Authorization` 请求头；
4. 侧证：`POST /api/auth/login` 本身不需要 Authorization，因此能成功；所有需要鉴权的接口全部失败。

**修正**
- 后端 `requireUser` 同时支持 `X-Auth-Token` 自定义头与 `Authorization: Bearer`（自定义头优先）；
- 前端 `api()` 同时发送两个头；
- 新增测试「鉴权头兼容：仅 Authorization Bearer 或仅 X-Auth-Token 均可访问」，本地 21 条测试全部通过；
- 重新发布后线上验证：浏览器登录 → 待办列表加载 7 条种子数据 → 输入「明天 交高数作业 重要 #学习」实时解析出「交高数作业 / 高 / 学习 / 明天」。

**结论**
本地测试通过不等于线上可用；跨网关部署时应先用 curl 对关键路径做端到端冒烟验证，并对鉴权头这类易被代理改写的字段准备兼容方案。

---

## 迭代小结

| 轮次 | 主题 | 是否出现 AI 翻车 | 如何验证 / 修正 |
| --- | --- | --- | --- |
| 1 | 骨架与核心模块 | 否（有小调整） | 单元测试 + 跨平台命令修正 |
| 2 | 一句话解析 | 是（初版正则顺序缺陷，设计复核发现） | 拆分规则 + 7 条边界测试 |
| 3 | 请求体超限保护 | **是（被测试捕获：413 变连接重置）** | 改为丢弃剩余数据并正常写回 413，20 条测试全绿 |
| 4 | 前端与 ESLint 规范 | 是（63 处 lint 错误） | `eslint --fix` + 手动清理，lint 0 错误 |
| 5 | CI/CD 与部署 | 是（lockfile 镜像源导致托管安装失败） | 改写 lockfile 为官方源 + `.npmrc`，发布成功 |
| 6 | 线上部署联调 | **是（托管网关剥离 Authorization 导致线上 401）** | 增加 `X-Auth-Token` 兼容并补测试，重新发布验证通过（21 条测试全绿） |

---

## 补充：GitHub 推送与 Actions 真实运行记录

- 仓库：`https://github.com/ziwei355/qingtodo`（Public），本地 `main` 全部提交推送成功（本机 HTTPS 直连被网络拦截，改用 SSH 443 + 仓库 Deploy Key 完成推送）。
- **CI 工作流（`ci.yml`）真实运行成功**：push `main` 触发 → Checkout → Setup Node 20 → `npm ci` → Lint → 21 条测试 → Build → 上传 `dist` 产物，耗时约 21 秒，结论 Success。
- **Deploy 工作流（`deploy.yml`）真实触发了失败阻断**：`Verify before deploy` 通过（36 秒）→ `Deploy to production` 因未配置 `DEPLOY_HOOK_URL` 按设计 `exit 1` 阻断发布（3 秒，注释提示「未配置 DEPLOY_HOOK_URL…已阻止发布」）→ `Rollback on failed deploy` 任务执行（3 秒，提示未配置 `ROLLBACK_HOOK_URL` 需按 README 手动回滚）。整条流水线结论为 Failure，验证了「门禁通过才发布、发布失败阻断并进入回滚流程」的设计。
- 结论：CI 已完全在 GitHub 云端运行；CD 的部署钩子取决于目标平台，线上当前由 WorkBuddy 发布应用托管，接入任意 Deploy Hook 后 `deploy.yml` 即可完成自动发布与 `/health` 探活。
