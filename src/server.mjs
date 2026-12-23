import fs from "node:fs";
import path from "node:path";

import { createApp } from "./app.mjs";
import { loadConfig, ROOT_DIR } from "./config.mjs";
import { seedDemo } from "./seed.mjs";

/** 读取项目根目录 .env（若存在），不覆盖已注入的环境变量 */
function loadDotEnv() {
  const file = path.join(ROOT_DIR, ".env");
  if (!fs.existsSync(file)) return;
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

loadDotEnv();
const config = loadConfig(process.env);
const { handler, store } = createApp({ dataFile: config.dataFile, config });

if (config.seedDemo && seedDemo(store, { username: config.demoUsername, password: config.demoPassword })) {
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level: "info", event: "seed.demo", msg: "已初始化演示账号与种子数据" })}\n`);
}

const { createServer } = await import("node:http");
const server = createServer(handler);

server.listen(config.port, config.host, () => {
  process.stdout.write(
    `${JSON.stringify({
      time: new Date().toISOString(),
      level: "info",
      event: "server.listen",
      msg: `QingTodo v${config.version} listening on http://${config.host}:${config.port}`
    })}\n`
  );
});

function shutdown(signal) {
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level: "info", event: "server.shutdown", signal })}\n`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
