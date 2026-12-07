import { AppConfig } from "../config";
import { logger } from "../logger";
import { StorageAdapter } from "./interface";
import { MemoryStorage } from "./memory";
import { PostgresStorage } from "./postgres";

export function createStorage(config: AppConfig): StorageAdapter {
  if (config.databaseUrl) {
    return new PostgresStorage(config.databaseUrl);
  }
  logger.warn("DATABASE_URL absent — stockage mémoire local activé (non persistant au redémarrage)");
  return new MemoryStorage();
}

export type { StorageAdapter } from "./interface";
export { MemoryStorage } from "./memory";
export { PostgresStorage } from "./postgres";
