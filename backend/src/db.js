import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = process.env.TEM_DB_PATH || path.join(DATA_DIR, 'tem.sqlite');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'employee')),
    department TEXT DEFAULT 'General',
    phone TEXT DEFAULT '',
    monthly_budget REAL DEFAULT 2500,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    entry_type TEXT NOT NULL CHECK(entry_type IN ('expense', 'income')) DEFAULT 'expense',
    category TEXT NOT NULL DEFAULT 'Telecom Recharge',
    operator TEXT NOT NULL DEFAULT 'Other',
    phone_number TEXT DEFAULT '',
    amount REAL NOT NULL,
    transaction_ref TEXT DEFAULT '',
    tx_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending_manager',
    approval_stage TEXT NOT NULL DEFAULT 'manager',
    is_duplicate INTEGER NOT NULL DEFAULT 0,
    duplicate_of_id INTEGER,
    duplicate_reason TEXT DEFAULT '',
    image_hash TEXT DEFAULT '',
    phash TEXT DEFAULT '',
    trust_score REAL DEFAULT 100,
    fraud_signals TEXT DEFAULT '[]',
    screenshot_path TEXT DEFAULT '',
    ocr_raw_text TEXT DEFAULT '',
    ocr_confidence REAL DEFAULT 0,
    notes TEXT DEFAULT '',
    reviewed_by INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    action TEXT NOT NULL,
    target_id INTEGER,
    details TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now'))
  );
`);

// Safe column migrations for existing databases
for (const ddl of [
  "ALTER TABLE transactions ADD COLUMN approval_stage TEXT NOT NULL DEFAULT 'manager'",
  "ALTER TABLE transactions ADD COLUMN phash TEXT DEFAULT ''",
  "ALTER TABLE transactions ADD COLUMN trust_score REAL DEFAULT 100",
  "ALTER TABLE transactions ADD COLUMN fraud_signals TEXT DEFAULT '[]'"
]) {
  try {
    db.exec(ddl);
  } catch {
    // Column already exists
  }
}

export function seedDatabase() {
  const countRow = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (countRow.count > 0) return;

  const adminHash = bcrypt.hashSync('admin123', 10);
  const empHash = bcrypt.hashSync('emp123', 10);

  const insertUser = db.prepare(`
    INSERT INTO users (name, email, password_hash, role, department, phone, monthly_budget)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const admin = insertUser.run('Arun Sharma', 'admin@techcoderbit.in', adminHash, 'admin', 'Operations & Finance', '9800000001', 15000);
  const rahul = insertUser.run('Rahul Verma', 'rahul@techcoderbit.in', empHash, 'employee', 'Field Sales', '9876543210', 2500);
  const priya = insertUser.run('Priya Patel', 'priya@techcoderbit.in', empHash, 'employee', 'Customer Support', '9123456789', 2000);
  const amit = insertUser.run('Amit Kumar', 'amit@techcoderbit.in', empHash, 'employee', 'Network Ops', '9988776655', 3000);

  const insertTx = db.prepare(`
    INSERT INTO transactions (
      user_id, entry_type, category, operator, phone_number, amount,
      transaction_ref, tx_date, status, is_duplicate, duplicate_of_id,
      duplicate_reason, ocr_confidence, notes, reviewed_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Seed realistic telecom expenses, business income, and one caught duplicate
  const tx1 = insertTx.run(
    rahul.lastInsertRowid, 'expense', 'Telecom Recharge', 'Jio', '9876543210', 719,
    'UTR436198204511', '2026-12-05', 'approved', 0, null, '', 94.5,
    'Jio 84-day 2GB/day unlimited plan', admin.lastInsertRowid
  );
  insertTx.run(
    priya.lastInsertRowid, 'expense', 'Telecom Recharge', 'Airtel', '9123456789', 599,
    'AIR202612088821', '2026-12-08', 'approved', 0, null, '', 91.2,
    'Airtel Support Hotline recharge', admin.lastInsertRowid
  );
  insertTx.run(
    amit.lastInsertRowid, 'expense', 'Broadband / Fiber', 'Jio', '9988776655', 1178,
    'JIOFIB99201844', '2026-12-10', 'approved', 0, null, '', 96.0,
    'Office JioFiber Backup Link', admin.lastInsertRowid
  );
  insertTx.run(
    rahul.lastInsertRowid, 'expense', 'Roaming & Data', 'Vi', '9876543210', 479,
    'VI992817465001', '2026-12-15', 'pending', 0, null, '', 88.4,
    'Client site visit data pack', null
  );
  // Duplicate submission caught automatically
  insertTx.run(
    rahul.lastInsertRowid, 'expense', 'Telecom Recharge', 'Jio', '9876543210', 719,
    'UTR436198204511', '2026-12-16', 'flagged', 1, tx1.lastInsertRowid,
    `Duplicate Transaction/UTR ID: UTR436198204511 (matches #${tx1.lastInsertRowid})`,
    94.5, 'Re-uploaded screenshot by mistake', null
  );
  insertTx.run(
    priya.lastInsertRowid, 'expense', 'Telecom Recharge', 'BSNL', '9415011223', 397,
    'BSNL7736120981', '2026-12-20', 'approved', 0, null, '', 89.7,
    'Backup SIM validity recharge', admin.lastInsertRowid
  );
  // Business Income / Reimbursements
  insertTx.run(
    admin.lastInsertRowid, 'income', 'Client Reimbursement', 'Other', '', 4500,
    'NEFT20261212009', '2026-12-12', 'approved', 0, null, '', 100,
    'Q4 Client Telecom Retainer Reimbursement', admin.lastInsertRowid
  );
  insertTx.run(
    admin.lastInsertRowid, 'income', 'Service Revenue', 'Other', '', 6200,
    'INV20261222441', '2026-12-22', 'approved', 0, null, '', 100,
    'Managed Telecom Desk Monthly Billing', admin.lastInsertRowid
  );
  // Historical month data for trend chart
  insertTx.run(
    rahul.lastInsertRowid, 'expense', 'Telecom Recharge', 'Jio', '9876543210', 666,
    'UTR431100229988', '2026-11-06', 'approved', 0, null, '', 92.0,
    'November recharge', admin.lastInsertRowid
  );
  insertTx.run(
    amit.lastInsertRowid, 'expense', 'Broadband / Fiber', 'Airtel', '9988776655', 999,
    'AIR202611140012', '2026-11-14', 'approved', 0, null, '', 95.1,
    'November Airtel Xstream', admin.lastInsertRowid
  );
  insertTx.run(
    admin.lastInsertRowid, 'income', 'Service Revenue', 'Other', '', 5400,
    'INV20261125003', '2026-11-25', 'approved', 0, null, '', 100,
    'November Managed Billing', admin.lastInsertRowid
  );

  db.prepare('INSERT INTO audit_logs (user_id, action, target_id, details) VALUES (?, ?, ?, ?)')
    .run(admin.lastInsertRowid, 'SYSTEM_SEED', null, 'Initialized Krevo Techfest Stall S-20 Demo Dataset');
}

seedDatabase();
