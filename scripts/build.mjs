import fs from "node:fs";
import path from "node:path";

import { APP_VERSION, ROOT_DIR } from "../src/config.mjs";

/**
 * 构建脚本：校验必填产物 → 清理并生成 dist/ → 写入版本信息。
 * 部署时服务端优先读取 dist/（存在时），因此 CI 中的 build 阶段即为产物打包。
 */
const required = ["index.html", "styles.css", "app.js", "404.html"];
const publicDir = path.join(ROOT_DIR, "public");
const distDir = path.join(ROOT_DIR, "dist");

const missing = required.filter((file) => !fs.existsSync(path.join(publicDir, file)));
if (missing.length) {
  process.stderr.write(`构建失败：public/ 缺少 ${missing.join(", ")}\n`);
  process.exit(1);
}

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

let totalBytes = 0;
for (const file of fs.readdirSync(publicDir)) {
  const src = path.join(publicDir, file);
  if (!fs.statSync(src).isFile()) continue;
  fs.copyFileSync(src, path.join(distDir, file));
  totalBytes += fs.statSync(src).size;
}

const manifest = {
  name: "qingtodo",
  version: APP_VERSION,
  builtAt: new Date().toISOString(),
  files: required
};
fs.writeFileSync(path.join(distDir, "version.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

process.stdout.write(`构建完成：dist/ 共 ${required.length} 个静态文件，${(totalBytes / 1024).toFixed(1)} KB，版本 v${APP_VERSION}\n`);
