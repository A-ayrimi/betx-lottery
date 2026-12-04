import { createHash } from "node:crypto";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getBetxMode } from "@/lib/config";
import { assertDatabaseTarget } from "@/lib/dbSafety";
import { buildPostgresConfig } from "@/lib/postgresConfig";

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __arenaNextJsPostgresqlPoolConfigKey?: string;
  __arenaNextJsDrizzleDb?: NodePgDatabase;
  __arenaNextJsDrizzleDbPool?: Pool;
};

function getPoolInstance(): Pool {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }

  const mode = getBetxMode();
  assertDatabaseTarget(mode, databaseUrl, process.env.NODE_ENV);

  const postgresConfig = buildPostgresConfig(databaseUrl);
  const configKey = createHash("sha256").update(JSON.stringify(postgresConfig)).digest("hex");

  const cachedPool = globalForDb.__arenaNextJsPostgresqlPool;
  const configChanged = globalForDb.__arenaNextJsPostgresqlPoolConfigKey !== configKey;

  if (cachedPool && !configChanged) {
    return cachedPool;
  }

  const nextPool = new Pool(postgresConfig);
  nextPool.on("error", (error) => {
    if (process.env.NODE_ENV === "production") console.error("PostgreSQL idle client error", error);
  });

  globalForDb.__arenaNextJsPostgresqlPool = nextPool;
  globalForDb.__arenaNextJsPostgresqlPoolConfigKey = configKey;
  return nextPool;
}

function getDbInstance(): NodePgDatabase {
  const activePool = getPoolInstance();
  if (globalForDb.__arenaNextJsDrizzleDb && globalForDb.__arenaNextJsDrizzleDbPool === activePool) {
    return globalForDb.__arenaNextJsDrizzleDb;
  }
  const instance = drizzle(activePool);
  globalForDb.__arenaNextJsDrizzleDb = instance;
  globalForDb.__arenaNextJsDrizzleDbPool = activePool;
  return instance;
}

function createLazyProxy<T extends object>(getter: () => T): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      const instance = getter();
      const value = Reflect.get(instance, prop, instance);
      return typeof value === "function" ? value.bind(instance) : value;
    },
    set(_target, prop, value) {
      const instance = getter();
      return Reflect.set(instance, prop, value, instance);
    },
    has(_target, prop) {
      return Reflect.has(getter(), prop);
    },
    ownKeys() {
      return Reflect.ownKeys(getter());
    },
    getOwnPropertyDescriptor(_target, prop) {
      return Reflect.getOwnPropertyDescriptor(getter(), prop);
    },
  });
}

export const pool: Pool = createLazyProxy(getPoolInstance);
export const db: NodePgDatabase = createLazyProxy(getDbInstance);
