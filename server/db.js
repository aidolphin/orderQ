import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { now, uid, hashPassword } from './lib/util.js';

export function openDb(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    throw error;
  }
}

export function initDb(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS branches (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS menu (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      price REAL NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      customer_id TEXT,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      branch_id TEXT NOT NULL REFERENCES branches(id),
      status TEXT NOT NULL,
      payment TEXT NOT NULL,
      paid INTEGER NOT NULL DEFAULT 0,
      subtotal REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0,
      payment_received REAL,
      change_amount REAL,
      order_type TEXT NOT NULL DEFAULT 'Dine-in',
      table_no TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'Normal',
      source TEXT NOT NULL DEFAULT 'Front Desk',
      note TEXT NOT NULL DEFAULT '',
      cancel_reason TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL,
      name TEXT NOT NULL,
      qty INTEGER NOT NULL,
      price REAL NOT NULL,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      amount REAL NOT NULL,
      branch_id TEXT NOT NULL REFERENCES branches(id),
      created_by TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_orders_branch_created ON orders(branch_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
  `);

  const hasMeta = db.prepare('SELECT value FROM app_meta WHERE key = ?').get('revision');
  if (!hasMeta) {
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run('revision', '1');
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run('updated_at', now());
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run('last_event', 'Initialized');
  }
}

export function seed(db) {
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  if (userCount > 0) return;
  const ts = now();
  const insertUser = db.prepare('INSERT INTO users (id, username, password_hash, role, name, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)');
  insertUser.run('u-frontdesk', 'frontdesk', hashPassword('1234'), 'Front Desk', 'Front Desk', ts);
  insertUser.run('u-kitchen', 'kitchen', hashPassword('1234'), 'Kitchen', 'Kitchen', ts);
  insertUser.run('u-owner', 'owner', hashPassword('1234'), 'Owner', 'Owner', ts);
  insertUser.run('u-accountant', 'accountant', hashPassword('1234'), 'Accountant', 'Accountant', ts);

  const insertBranch = db.prepare('INSERT INTO branches (id, name) VALUES (?, ?)');
  insertBranch.run('b1', 'Main Branch');
  insertBranch.run('b2', 'Lakeside Branch');
  insertBranch.run('b3', 'Airport Branch');

  const insertMenu = db.prepare('INSERT INTO menu (id, name, category, price, active) VALUES (?, ?, ?, ?, 1)');
  for (const item of [
    ['m1','Chicken Momo','Momo',180],['m2','Buff Momo','Momo',160],['m3','Veg Chowmein','Noodles',150],
    ['m4','Chicken Chowmein','Noodles',190],['m5','Americano','Coffee',120],['m6','Cappuccino','Coffee',180],
    ['m7','Fried Rice','Rice',220],['m8','Club Sandwich','Snacks',260],
  ]) insertMenu.run(...item);

  const insertCustomer = db.prepare('INSERT INTO customers (id, name, phone, address, created_at) VALUES (?, ?, ?, ?, ?)');
  for (const c of [
    ['c1','Aarav Sharma','9800000001','Pokhara',ts],
    ['c2','Sita Gurung','9800000002','Lakeside',ts],
    ['c3','Ramesh Karki','9800000003','Kathmandu',ts],
  ]) insertCustomer.run(...c);

  const insertOrder = db.prepare(`INSERT INTO orders (id, customer_id, customer_name, phone, branch_id, status, payment, paid, subtotal, discount, amount, payment_received, change_amount, order_type, table_no, priority, source, note, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertItem = db.prepare('INSERT INTO order_items (order_id, item_id, name, qty, price, note) VALUES (?, ?, ?, ?, ?, ?)');
  insertOrder.run('1001','c1','Aarav Sharma','9800000001','b1','New','Cash',1,540,0,540,600,60,'Dine-in','T-2','Normal','Front Desk','[Dine-in] [Table/Ref T-2]','u-frontdesk',ts,ts);
  insertItem.run('1001','m1','Chicken Momo',2,180,''); insertItem.run('1001','m5','Americano',1,120,''); insertItem.run('1001','m6','Cappuccino',1,60,'Less sugar');
  insertOrder.run('1002','c2','Sita Gurung','9800000002','b2','Preparing','Online',1,150,0,150,150,0,'Takeaway','Pickup','Normal','Front Desk','[Takeaway] [Table/Ref Pickup]','u-frontdesk',ts,ts);
  insertItem.run('1002','m3','Veg Chowmein',1,150,'');
  insertOrder.run('1003','c3','Ramesh Karki','9800000003','b1','Ready','Cash',0,260,0,260,null,null,'Dine-in','T-5','Rush','Front Desk','[Dine-in] [Table/Ref T-5] [RUSH] Extra spicy','u-frontdesk',ts,ts);
  insertItem.run('1003','m8','Club Sandwich',1,260,'');

  const insertExpense = db.prepare('INSERT INTO expenses (id, title, amount, branch_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  insertExpense.run('e1','Vegetables',2500,'b1','u-accountant',ts);
  insertExpense.run('e2','Gas Cylinder',1800,'b2','u-accountant',ts);
  insertExpense.run('e3','Coffee Beans',3200,'b1','u-accountant',ts);
}

export function cleanSessions(db) {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now());
}
