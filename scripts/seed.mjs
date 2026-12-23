import { loadConfig } from "../src/config.mjs";
import { createStore } from "../src/db.mjs";
import { seedDemo } from "../src/seed.mjs";

const config = loadConfig(process.env);
const store = createStore({ dataFile: config.dataFile });
const seeded = seedDemo(store, { username: config.demoUsername, password: config.demoPassword });
process.stdout.write(
  seeded
    ? `种子数据已写入 ${config.dataFile}（演示账号：${config.demoUsername}）\n`
    : `数据文件 ${config.dataFile} 已有用户，跳过种子初始化\n`
);
