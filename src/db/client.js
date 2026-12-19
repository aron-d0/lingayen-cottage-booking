import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { migrate } from './schema.js';

// SQLite through @libsql/client (async).

/** Open the database, enable foreign keys and create tables. */
export async function openDatabase(url) {
  if (url.startsWith('file:')) {
    await mkdir(path.dirname(url.slice('file:'.length)), { recursive: true });
  }
  const db = createClient({ url });
  // Foreign keys are off by default in SQLite.
  await db.execute('PRAGMA foreign_keys = ON');
  await migrate(db);
  return db;
}

/** libsql rows are array-like objects; turn them into plain { column: value } objects. */
const toPlainRows = (result) => result.rows.map((row) => Object.fromEntries(result.columns.map((column, i) => [column, row[i]])));

export async function all(db, sql, args = []) {
  return toPlainRows(await db.execute({ sql, args }));
}

export async function get(db, sql, args = []) {
  const [first] = await all(db, sql, args);
  return first ?? null;
}

/** For INSERT/UPDATE/DELETE: how many rows changed, and the new row's id. */
export async function run(db, sql, args = []) {
  const result = await db.execute({ sql, args });
  return {
    changes: result.rowsAffected,
    lastId: result.lastInsertRowid === undefined ? null : Number(result.lastInsertRowid),
  };
}

export const nowIso = () => new Date().toISOString();
