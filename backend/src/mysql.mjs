import mysql from 'mysql2/promise';
import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'node:url';

export function localDatabase() {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
  const { MYSQL_HOST, MYSQL_PORT, MYSQL_DATABASE, MYSQL_USER, MYSQL_PASSWORD } = process.env;
  if (!MYSQL_DATABASE || !MYSQL_USER) throw new Error('Set MYSQL_DATABASE and MYSQL_USER in backend/.env before starting.');
  const pool = mysql.createPool({
    host: MYSQL_HOST || '127.0.0.1', port: Number(MYSQL_PORT || 3306),
    user: MYSQL_USER, password: MYSQL_PASSWORD || '', database: MYSQL_DATABASE,
    charset: 'UTF8_GENERAL_CI', connectionLimit: 8
  });
  const transaction = new AsyncLocalStorage();
  async function query(sql, args) {
    const connection = transaction.getStore() || pool;
    const [result] = await connection.execute(sql, args);
    return result;
  }
  return {
    all: (sql,...args) => query(sql,args),
    one: async (sql,...args) => (await query(sql,args))[0],
    run: async (sql,...args) => ({lastInsertRowid:(await query(sql,args)).insertId}),
    async tx(work) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const result = await transaction.run(connection, work);
        await connection.commit();
        return result;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
  };
}
