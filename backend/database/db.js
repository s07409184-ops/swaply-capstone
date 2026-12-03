const path = require('path');
const fs = require('fs');

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
const isPostgres = DATABASE_URL.startsWith('postgres://') || DATABASE_URL.startsWith('postgresql://');

let pgPool = null;
let sqliteDb = null;

if (isPostgres) {
  const { Pool } = require('pg');
  pgPool = new Pool({
    connectionString: DATABASE_URL,
    ssl: process.env.PG_SSL === 'false' ? false : { rejectUnauthorized: false }
  });
} else {
  const { DatabaseSync } = require('node:sqlite');
  const dir = __dirname;
  fs.mkdirSync(dir, { recursive: true });
  sqliteDb = new DatabaseSync(path.join(dir, 'swaply.sqlite'));
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  sqliteDb.exec('PRAGMA busy_timeout = 5000;');
}

function toSqliteSql(sql, params = []) {
  // Convert PostgreSQL $1, $2 positional params to SQLite ? in order of appearance
  const mappedParams = [];
  const convertedSql = sql.replace(/\$(\d+)/g, (_, idx) => {
    mappedParams.push(params[Number(idx) - 1] ?? null);
    return '?';
  });
  return { sql: convertedSql.replace(/\bILIKE\b/gi, 'LIKE'), params: mappedParams };
}

function sanitizeArgs(args) {
  return args.map((v) => (v === undefined ? null : v));
}

function createClientAdapter(pgClient = null) {
  return {
    async query(sql, params = []) {
      const cleanParams = sanitizeArgs(params);
      if (isPostgres) {
        const res = await (pgClient || pgPool).query(sql, cleanParams);
        return res.rows;
      }
      const { sql: sSql, params: sParams } = toSqliteSql(sql, cleanParams);
      return sqliteDb.prepare(sSql).all(...sParams).map((r) => ({ ...r }));
    },

    async queryOne(sql, params = []) {
      const rows = await this.query(sql, params);
      return rows[0] || null;
    },

    async execute(sql, params = []) {
      const cleanParams = sanitizeArgs(params);
      if (isPostgres) {
        const isInsert = /^\s*INSERT\b/i.test(sql) && !/\bRETURNING\b/i.test(sql);
        const pgSql = isInsert && !/\bON\s+CONFLICT\b/i.test(sql) ? `${sql} RETURNING id` : sql;
        const res = await (pgClient || pgPool).query(pgSql, cleanParams);
        return {
          changes: res.rowCount || 0,
          lastInsertRowid: res.rows?.[0]?.id ? Number(res.rows[0].id) : null
        };
      }
      const { sql: sSql, params: sParams } = toSqliteSql(sql, cleanParams);
      const res = sqliteDb.prepare(sSql).run(...sParams);
      return {
        changes: Number(res.changes),
        lastInsertRowid: Number(res.lastInsertRowid)
      };
    }
  };
}

const defaultAdapter = createClientAdapter();

async function runMigrations() {
  const migrationFile = path.join(__dirname, 'migrations', '001_init.sql');
  let sql = fs.readFileSync(migrationFile, 'utf8');
  if (isPostgres) {
    await pgPool.query(sql);
  } else {
    // Convert PostgreSQL SERIAL PRIMARY KEY -> SQLite INTEGER PRIMARY KEY AUTOINCREMENT
    sql = sql
      .replace(/\bSERIAL PRIMARY KEY\b/gi, 'INTEGER PRIMARY KEY AUTOINCREMENT')
      .replace(/\bBIGINT\b/gi, 'INTEGER')
      .replace(/\bTIMESTAMP\b/gi, 'TEXT');
    sqliteDb.exec(sql);
  }
}

async function withTransaction(fn) {
  if (isPostgres) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(createClientAdapter(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
  sqliteDb.exec('BEGIN IMMEDIATE;');
  try {
    const result = await fn(defaultAdapter);
    sqliteDb.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      sqliteDb.exec('ROLLBACK;');
    } catch {}
    throw err;
  }
}

module.exports = {
  isPostgres,
  query: (...args) => defaultAdapter.query(...args),
  queryOne: (...args) => defaultAdapter.queryOne(...args),
  execute: (...args) => defaultAdapter.execute(...args),
  withTransaction,
  runMigrations,
  async close() {
    if (pgPool) await pgPool.end();
    if (sqliteDb) sqliteDb.close();
  }
};
