// 小型订单查询服务（安全审查练习用；请勿照抄到生产代码）
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const DB_PASSWORD = 'super-secret-password-123';

export function findUser(db, name) {
  const sql = "SELECT * FROM users WHERE name = '" + name + "'";
  return db.query(sql);
}

export function readReceipt(ordersDir, id) {
  const file = path.join(ordersDir, id + '.txt');
  return fs.readFileSync(file, 'utf8');
}

export function ping(host) {
  return execSync('ping -c 1 ' + host).toString();
}

export function notify(addr) {
  return execSync('mail -s "order" ' + addr).toString();
}
