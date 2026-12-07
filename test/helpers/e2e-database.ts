import { DataSource, DataSourceOptions } from 'typeorm';
import appDataSource from '../../src/data-source';

const options = appDataSource.options;
const dbName = String(options.database);

// Creates the test database if missing, migrates it, and wipes all rows.
export async function prepareE2eDatabase(): Promise<void> {
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to reset non-test database "${dbName}"`);
  }

  // Connect to the default "postgres" DB to create the test DB if needed.
  const admin = await new DataSource({
    ...options,
    database: 'postgres',
  } as DataSourceOptions).initialize();
  try {
    const rows: unknown[] = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [dbName],
    );
    if (rows.length === 0) await admin.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await admin.destroy();
  }

  const testDb = await new DataSource({
    ...options,
    migrations: ['src/migrations/*.ts'],
  }).initialize();
  try {
    await testDb.runMigrations();
    const tables = testDb.entityMetadatas
      .map((meta) => `"${meta.tableName}"`)
      .join(', ');
    await testDb.query(`TRUNCATE ${tables} CASCADE`);
  } finally {
    await testDb.destroy();
  }
}
