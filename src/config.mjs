import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const APP_VERSION = "1.0.0";

export function loadConfig(env = process.env) {
  return {
    port: Number.parseInt(env.PORT || "3000", 10) || 3000,
    host: env.HOST || "0.0.0.0",
    dataFile: path.resolve(ROOT_DIR, env.DATA_FILE || "./data/db.json"),
    sessionTtlDays: Number.parseInt(env.SESSION_TTL_DAYS || "7", 10) || 7,
    seedDemo: env.SEED_DEMO !== "false",
    demoUsername: env.DEMO_USERNAME || "demo",
    demoPassword: env.DEMO_PASSWORD || "demo123",
    logLevel: env.LOG_LEVEL || "info",
    version: APP_VERSION
  };
}
