import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database as SqlJsDatabase, type SqlJsStatic } from 'sql.js';

/**
 * Pure-JS Cloudflare D1-compatible adapter backed by sql.js (WASM SQLite).
 * Allows Drizzle ORM (`drizzle-orm/d1`) and identical SQL migrations to run locally
 * on Node 18+ without native C++ build tools, while Cloudflare Workers uses real D1.
 */

export interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta: {
    duration: number;
    changes: number;
    last_row_id: number;
  };
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = unknown>(colName?: string): Promise<T | null>;
  run<T = unknown>(): Promise<D1Result<T>>;
  all<T = unknown>(): Promise<D1Result<T>>;
  raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[]>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = unknown>(statements: D1PreparedStatementLike[]): Promise<D1Result<T>[]>;
  exec(query: string): Promise<{ count: number; duration: number }>;
}

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = initSqlJs();
  }
  return sqlJsPromise;
}

class LocalD1PreparedStatement implements D1PreparedStatementLike {
  private params: unknown[] = [];

  constructor(
    private readonly db: SqlJsDatabase,
    private readonly query: string,
    private readonly onMutate: () => void
  ) {}

  bind(...values: unknown[]): D1PreparedStatementLike {
    this.params = values.map((v) => (v === undefined ? null : v));
    return this;
  }

  private isWriteQuery(): boolean {
    return /^\s*(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)/i.test(this.query);
  }

  async first<T = unknown>(colName?: string): Promise<T | null> {
    const res = await this.all<Record<string, unknown>>();
    if (!res.results.length) return null;
    if (colName) {
      return (res.results[0][colName] as T) ?? null;
    }
    return res.results[0] as unknown as T;
  }

  async run<T = unknown>(): Promise<D1Result<T>> {
    const start = Date.now();
    const stmt = this.db.prepare(this.query);
    try {
      stmt.bind(this.params as (string | number | Uint8Array | null)[]);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
      const changes = this.db.getRowsModified();
      if (this.isWriteQuery()) {
        this.onMutate();
      }
      return {
        results: rows,
        success: true,
        meta: {
          duration: Date.now() - start,
          changes,
          last_row_id: 0,
        },
      };
    } finally {
      stmt.free();
    }
  }

  async all<T = unknown>(): Promise<D1Result<T>> {
    return this.run<T>();
  }

  async raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[]> {
    const stmt = this.db.prepare(this.query);
    try {
      stmt.bind(this.params as (string | number | Uint8Array | null)[]);
      const out: unknown[][] = [];
      if (options?.columnNames) {
        out.push(stmt.getColumnNames());
      }
      while (stmt.step()) {
        out.push(stmt.get());
      }
      if (this.isWriteQuery()) {
        this.onMutate();
      }
      return out as T[];
    } finally {
      stmt.free();
    }
  }
}

export class LocalD1Database implements D1DatabaseLike {
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly db: SqlJsDatabase,
    private readonly filePath: string | null
  ) {}

  private schedulePersist(): void {
    if (!this.filePath) return;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistNow();
    }, 80);
  }

  persistNow(): void {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const data = this.db.export();
    fs.writeFileSync(this.filePath, Buffer.from(data));
  }

  prepare(query: string): D1PreparedStatementLike {
    return new LocalD1PreparedStatement(this.db, query, () => this.schedulePersist());
  }

  async batch<T = unknown>(statements: D1PreparedStatementLike[]): Promise<D1Result<T>[]> {
    const results: D1Result<T>[] = [];
    this.db.run('BEGIN TRANSACTION');
    try {
      for (const stmt of statements) {
        results.push(await stmt.run<T>());
      }
      this.db.run('COMMIT');
      this.schedulePersist();
      return results;
    } catch (err) {
      this.db.run('ROLLBACK');
      throw err;
    }
  }

  async exec(query: string): Promise<{ count: number; duration: number }> {
    const start = Date.now();
    this.db.exec(query);
    this.schedulePersist();
    return { count: 1, duration: Date.now() - start };
  }

  close(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.persistNow();
    this.db.close();
  }
}

export async function createLocalD1(filePath: string | null = null): Promise<LocalD1Database> {
  const SQL = await getSqlJs();
  let db: SqlJsDatabase;

  if (filePath && fs.existsSync(filePath)) {
    const bytes = fs.readFileSync(filePath);
    db = new SQL.Database(new Uint8Array(bytes));
  } else {
    db = new SQL.Database();
  }

  const localD1 = new LocalD1Database(db, filePath);

  // Apply all SQL migrations in sorted order idempotently
  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  if (fs.existsSync(migrationsDir)) {
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const statements = sql
        .split(';')
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !s.split('\n').every((l) => l.trim().startsWith('--') || l.trim() === ''));
      for (const stmt of statements) {
        try {
          await localD1.exec(`${stmt};`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (!/duplicate column name/i.test(msg)) {
            throw err;
          }
        }
      }
    }
  }
  localD1.persistNow();
  return localD1;
}
