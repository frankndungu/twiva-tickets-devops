import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { InitialSchema1796646022572 } from '../../src/database/migrations/1796646022572-InitialSchema.js';

/** Throwaway databases, created fresh for each run and dropped afterwards. */
export const INTEGRATION_TEST_DB = 'twiva_tickets_integration_test';
export const E2E_TEST_DB = 'twiva_tickets_e2e_test';

type Settings = {
  host: string;
  port: number;
  username: string;
  password: string;
  devDatabase: string;
};

// Connection details come from the environment, falling back to .env, so the
// tests reach the same Postgres server as the app but never its database.
function settings(): Settings {
  const file = existsSync('.env') ? parse(readFileSync('.env')) : {};
  const get = (key: string) => process.env[key] ?? file[key];
  return {
    host: get('POSTGRES_HOST') ?? 'localhost',
    port: Number(get('POSTGRES_PORT') ?? 5433),
    username: get('POSTGRES_USER') ?? 'postgres',
    password: get('POSTGRES_PASSWORD') ?? '',
    devDatabase: get('POSTGRES_DB') ?? '',
  };
}

export function assertSafeTestDatabase(name: string): void {
  const { devDatabase } = settings();
  if (!/^[a-z0-9_]+_test$/.test(name) || name === devDatabase) {
    throw new Error(
      `Refusing to use "${name}" as a test database: it must end in "_test" and differ from POSTGRES_DB ("${devDatabase}").`,
    );
  }
}

export function testDataSourceOptions(database: string): DataSourceOptions {
  assertSafeTestDatabase(database);
  const { host, port, username, password } = settings();
  return {
    type: 'postgres',
    host,
    port,
    username,
    password,
    database,
    synchronize: false,
    logging: false,
  };
}

async function onMaintenanceDb(sql: string[]): Promise<void> {
  const { host, port, username, password } = settings();
  const admin = new DataSource({
    type: 'postgres',
    host,
    port,
    username,
    password,
    database: 'postgres',
  });
  await admin.initialize();
  try {
    for (const statement of sql) await admin.query(statement);
  } finally {
    await admin.destroy();
  }
}

/** Drops and recreates `name`, then applies the real migrations to it. */
export async function recreateTestDatabase(name: string): Promise<void> {
  assertSafeTestDatabase(name);
  await onMaintenanceDb([
    `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`,
    `CREATE DATABASE "${name}"`,
  ]);

  const db = new DataSource({
    ...testDataSourceOptions(name),
    migrations: [InitialSchema1796646022572],
    migrationsTableName: 'migrations',
  });
  await db.initialize();
  try {
    await db.runMigrations();
  } finally {
    await db.destroy();
  }
}

export async function dropTestDatabase(name: string): Promise<void> {
  assertSafeTestDatabase(name);
  await onMaintenanceDb([`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`]);
}
