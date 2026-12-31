import hashlib
import os
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = os.environ.get("TEM_PY_DB_PATH", str(DATA_DIR / "tem_python.sqlite"))


def hash_password(password: str) -> str:
    return hashlib.sha256(f"tem-salt::{password}".encode("utf-8")).hexdigest()


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    conn = get_conn()
    conn.executescript(
        """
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
            entry_type TEXT NOT NULL DEFAULT 'expense',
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
            ocr_raw_text TEXT DEFAULT '',
            ocr_confidence REAL DEFAULT 0,
            notes TEXT DEFAULT '',
            reviewed_by INTEGER,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS scraped_plans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            operator TEXT NOT NULL,
            price REAL NOT NULL,
            validity TEXT NOT NULL,
            data_benefit TEXT NOT NULL,
            description TEXT DEFAULT '',
            source_url TEXT DEFAULT '',
            scraped_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            action TEXT NOT NULL,
            target_id INTEGER,
            details TEXT DEFAULT '',
            created_at TEXT DEFAULT (datetime('now'))
        );
        """
    )

    count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    if count == 0:
        cur = conn.cursor()
        admin_id = cur.execute(
            "INSERT INTO users (name, email, password_hash, role, department, phone, monthly_budget) VALUES (?, ?, ?, 'admin', 'Operations & Finance', '9800000001', 15000)",
            ("Arun Sharma", "admin@techcoderbit.in", hash_password("admin123")),
        ).lastrowid
        rahul_id = cur.execute(
            "INSERT INTO users (name, email, password_hash, role, department, phone, monthly_budget) VALUES (?, ?, ?, 'employee', 'Field Sales', '9876543210', 2500)",
            ("Rahul Verma", "rahul@techcoderbit.in", hash_password("emp123")),
        ).lastrowid
        priya_id = cur.execute(
            "INSERT INTO users (name, email, password_hash, role, department, phone, monthly_budget) VALUES (?, ?, ?, 'employee', 'Customer Support', '9123456789', 2000)",
            ("Priya Patel", "priya@techcoderbit.in", hash_password("emp123")),
        ).lastrowid
        amit_id = cur.execute(
            "INSERT INTO users (name, email, password_hash, role, department, phone, monthly_budget) VALUES (?, ?, ?, 'employee', 'Network Ops', '9988776655', 3000)",
            ("Amit Kumar", "amit@techcoderbit.in", hash_password("emp123")),
        ).lastrowid

        tx1_id = cur.execute(
            """INSERT INTO transactions (user_id, entry_type, category, operator, phone_number, amount, transaction_ref, tx_date, status, approval_stage, trust_score, ocr_confidence, notes, reviewed_by)
               VALUES (?, 'expense', 'Telecom Recharge', 'Jio', '9876543210', 719, 'UTR436198204511', '2026-12-05', 'approved', 'completed', 100, 94.5, 'Jio 84-day 2GB/day unlimited plan', ?)""",
            (rahul_id, admin_id),
        ).lastrowid
        cur.execute(
            """INSERT INTO transactions (user_id, entry_type, category, operator, phone_number, amount, transaction_ref, tx_date, status, approval_stage, trust_score, ocr_confidence, notes, reviewed_by)
               VALUES (?, 'expense', 'Telecom Recharge', 'Airtel', '9123456789', 599, 'AIR202612088821', '2026-12-08', 'approved', 'completed', 98, 91.2, 'Airtel Support Hotline recharge', ?)""",
            (priya_id, admin_id),
        )
        cur.execute(
            """INSERT INTO transactions (user_id, entry_type, category, operator, phone_number, amount, transaction_ref, tx_date, status, approval_stage, trust_score, ocr_confidence, notes, reviewed_by)
               VALUES (?, 'expense', 'Broadband / Fiber', 'Jio', '9988776655', 1178, 'JIOFIB99201844', '2026-12-10', 'approved', 'completed', 100, 96.0, 'Office JioFiber Backup Link', ?)""",
            (amit_id, admin_id),
        )
        cur.execute(
            """INSERT INTO transactions (user_id, entry_type, category, operator, phone_number, amount, transaction_ref, tx_date, status, approval_stage, is_duplicate, duplicate_of_id, duplicate_reason, trust_score, ocr_confidence, notes)
               VALUES (?, 'expense', 'Telecom Recharge', 'Jio', '9876543210', 719, 'UTR436198204511', '2026-12-16', 'flagged', 'finance', 1, ?, ?, 35, 94.5, 'Re-uploaded screenshot by mistake')""",
            (rahul_id, tx1_id, f"Duplicate Transaction/UTR ID: UTR436198204511 (matches #{tx1_id})"),
        )
        cur.execute(
            """INSERT INTO transactions (user_id, entry_type, category, operator, phone_number, amount, transaction_ref, tx_date, status, approval_stage, trust_score, ocr_confidence, notes, reviewed_by)
               VALUES (?, 'income', 'Client Reimbursement', 'Other', '', 4500, 'NEFT20261212009', '2026-12-12', 'approved', 'completed', 100, 100, 'Q4 Client Telecom Retainer', ?)""",
            (admin_id, admin_id),
        )
        cur.execute(
            """INSERT INTO transactions (user_id, entry_type, category, operator, phone_number, amount, transaction_ref, tx_date, status, approval_stage, trust_score, ocr_confidence, notes, reviewed_by)
               VALUES (?, 'expense', 'Telecom Recharge', 'Jio', '9876543210', 666, 'UTR431100229988', '2026-11-06', 'approved', 'completed', 96, 92.0, 'November recharge', ?)""",
            (rahul_id, admin_id),
        )
        conn.commit()
    conn.close()
