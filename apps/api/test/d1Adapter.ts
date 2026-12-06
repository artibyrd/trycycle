import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type {
  D1Database,
  D1ExecResult,
  D1Meta,
  D1PreparedStatement,
  D1Result,
} from '@cloudflare/workers-types';

function normalizeParam(value: unknown): SQLInputValue {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') {
    return value;
  }
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return String(value);
}

function makeMeta(
  changes: number | bigint,
  lastRowId: number | bigint,
  rowsRead: number,
): D1Meta & Record<string, unknown> {
  const numChanges = Number(changes);
  return {
    duration: 0,
    size_after: 0,
    rows_read: rowsRead,
    rows_written: numChanges,
    last_row_id: Number(lastRowId),
    changed_db: numChanges > 0,
    changes: numChanges,
  };
}

function toPlainObject(row: Record<string, unknown>): Record<string, unknown> {
  return { ...row };
}

class SqliteD1PreparedStatement implements D1PreparedStatement {
  private readonly db: DatabaseSync;
  private readonly query: string;
  private readonly params: SQLInputValue[];

  constructor(db: DatabaseSync, query: string, params: SQLInputValue[] = []) {
    this.db = db;
    this.query = query;
    this.params = params;
  }

  bind(...values: unknown[]): D1PreparedStatement {
    return new SqliteD1PreparedStatement(this.db, this.query, values.map(normalizeParam));
  }

  executeSync<T = Record<string, unknown>>(): D1Result<T> {
    const stmt = this.db.prepare(this.query);
    if (stmt.columns().length > 0) {
      const results = stmt.all(...this.params).map((row) => toPlainObject(row)) as T[];
      return {
        results,
        success: true,
        meta: makeMeta(0, 0, results.length),
      };
    }
    const info = stmt.run(...this.params);
    return {
      results: [] as T[],
      success: true,
      meta: makeMeta(info.changes, info.lastInsertRowid, 0),
    };
  }

  async first<T = unknown>(colName: string): Promise<T | null>;
  async first<T = Record<string, unknown>>(): Promise<T | null>;
  async first<T = unknown>(colName?: string): Promise<T | null> {
    const stmt = this.db.prepare(this.query);
    if (stmt.columns().length === 0) {
      stmt.run(...this.params);
      return null;
    }
    const row = stmt.get(...this.params) as Record<string, unknown> | undefined;
    if (!row) {
      return null;
    }
    const plain = toPlainObject(row);
    if (colName !== undefined) {
      return (plain[colName] as T | undefined) ?? null;
    }
    return plain as T;
  }

  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.executeSync<T>();
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.executeSync<T>();
  }

  async raw<T = unknown[]>(options: { columnNames: true }): Promise<[string[], ...T[]]>;
  async raw<T = unknown[]>(options?: { columnNames?: false }): Promise<T[]>;
  async raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[] | [string[], ...T[]]> {
    const stmt = this.db.prepare(this.query);
    if (stmt.columns().length === 0) {
      stmt.run(...this.params);
      return [];
    }
    stmt.setReturnArrays(true);
    const rows = stmt.all(...this.params) as unknown as T[];
    if (options?.columnNames) {
      const columns = stmt.columns().map((col) => col.name);
      return [columns, ...rows];
    }
    return rows;
  }
}

export class SqliteD1Database implements D1Database {
  readonly sqlite: DatabaseSync;

  constructor(sqlite = new DatabaseSync(':memory:')) {
    this.sqlite = sqlite;
    this.sqlite.exec('PRAGMA foreign_keys = ON;');
  }

  prepare(query: string): D1PreparedStatement {
    return new SqliteD1PreparedStatement(this.sqlite, query);
  }

  async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    this.sqlite.exec('BEGIN;');
    try {
      const results = statements.map((stmt) => {
        if (!(stmt instanceof SqliteD1PreparedStatement)) {
          throw new Error('Expected SqliteD1PreparedStatement in batch()');
        }
        return stmt.executeSync<T>();
      });
      this.sqlite.exec('COMMIT;');
      return results;
    } catch (error) {
      this.sqlite.exec('ROLLBACK;');
      throw error;
    }
  }

  async exec(query: string): Promise<D1ExecResult> {
    this.sqlite.exec(query);
    return {
      count: 1,
      duration: 0,
    };
  }

  async dump(): Promise<ArrayBuffer> {
    throw new Error('D1 dump() is not implemented in local test adapter');
  }

  withSession(): never {
    throw new Error('D1 Sessions API is not implemented in local test adapter');
  }
}

export function createMigratedTestDb(): SqliteD1Database {
  const db = new SqliteD1Database();
  const here = path.dirname(fileURLToPath(import.meta.url));
  const migrationsDir = path.resolve(here, '../migrations');
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of migrationFiles) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    db.sqlite.exec(sql);
  }

  return db;
}
