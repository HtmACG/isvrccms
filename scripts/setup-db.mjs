// Empty-database bootstrap only. Never infer a migration from application data.
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';

const { DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, SEED_ADMIN_PASSWORD } = process.env;
if (!DB_HOST || !DB_USER || !DB_NAME || !DB_PASSWORD) throw Error('请显式配置数据库连接与目标库');
const ddl = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const expected = [...ddl.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map(m => m[1]);
const conn = await mysql.createConnection({
  host: DB_HOST, port: Number(DB_PORT || 3306), database: DB_NAME,
  user: DB_USER, password: DB_PASSWORD, charset: 'utf8mb4',
});
async function bootstrap() {
  const [tables] = await conn.query('SHOW TABLES');
  const names = new Set(tables.map(row => Object.values(row)[0]));
  if (names.size) {
    if (expected.every(name => names.has(name))) {
      const [[admin]] = await conn.query("SELECT 1 FROM users WHERE role='super' LIMIT 1");
      if (admin) return console.log('已有表和超级管理员，未做更改。');
    }
    throw Error('目标库非空且不完整，停止初始化。请检查备份或改用空库。');
  }
  const password = SEED_ADMIN_PASSWORD || '';
  if (password.length < 14 || Buffer.byteLength(password) > 72 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    throw Error('空库需要 SEED_ADMIN_PASSWORD，至少 14 个字符，包含字母及数字，不超过 72 字节');
  }
  const hash = await bcrypt.hash(password, 12);
  for (const statement of ddl.split(/;\s*(?:\r?\n|$)/)) {
    if (statement.trim()) await conn.query(statement.replace('CREATE TABLE IF NOT EXISTS ', 'CREATE TABLE '));
  }
  await conn.beginTransaction();
  try {
    const [role] = await conn.execute("INSERT INTO admin_roles(code,name,permissions,data_scope) VALUES ('super','超级管理员',?,'all')", [JSON.stringify(['*'])]);
    await conn.execute("INSERT INTO users(fur_id,username,nickname,password,role,admin_role_id) VALUES (20001,'admin','站点管理员',?,'super',?)", [hash, role.insertId]);
    await conn.execute("INSERT INTO settings(skey,svalue) VALUES ('site_name','IsvrcCMS'),('site_status','1'),('card_radius','12'),('custom_code_enable','0'),('api_enable','0'),('session_timeout','1440')");
    await conn.execute("INSERT INTO cert_templates(name,code) VALUES ('创作者','creator')");
    await conn.commit();
    console.log('初始化完成，共 %d 张表。请移除初始化密码并为 admin 绑定二步验证。', expected.length);
  } catch (error) { await conn.rollback(); throw error; }
}
try { await bootstrap(); }
catch (error) {
  console.error(error.code ? '建库失败 ' + error.code : error.message);
  process.exitCode = 1;
} finally { await conn.end(); }
