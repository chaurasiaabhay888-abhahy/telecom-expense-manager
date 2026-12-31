import base64
import csv
import hashlib
import hmac
import io
import json
import os
import re
from datetime import date, datetime
from typing import Optional

import pandas as pd
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from db import get_conn, hash_password, init_db
from fraud_ml import (
    compute_dhash,
    detect_ml_anomalies_and_forecast,
    hamming_distance_hex,
    inspect_metadata,
    parse_receipt_text,
)
from scraper import get_stored_plans, scrape_operator_plans, verify_against_scraped_plans

init_db()

SECRET_KEY = os.environ.get("TEM_SECRET_KEY", "techcoderbit-python-fastapi-secret")
app = FastAPI(title="TEM Python FastAPI Backend", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def sign_token(user: dict) -> str:
    payload = base64.urlsafe_b64encode(json.dumps({"id": user["id"], "role": user["role"]}).encode()).decode()
    sig = hmac.new(SECRET_KEY.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def verify_token(authorization: Optional[str] = Header(default=None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    token = authorization[7:]
    try:
        payload, sig = token.split(".", 1)
        expected = hmac.new(SECRET_KEY.encode(), payload.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            raise ValueError("Invalid signature")
        data = json.loads(base64.urlsafe_b64decode(payload.encode()).decode())
        conn = get_conn()
        user = conn.execute(
            "SELECT id, name, email, role, department, phone, monthly_budget FROM users WHERE id = ?",
            (data["id"],),
        ).fetchone()
        conn.close()
        if not user:
            raise ValueError("User not found")
        return dict(user)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


def require_admin(user: dict = Depends(verify_token)) -> dict:
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required")
    return user


def detect_duplicate(conn, image_hash: str, tx_ref: str, phone: str, amount: float, tx_date: str) -> dict:
    clean_ref = (tx_ref or "").strip().upper()
    clean_phone = re.sub(r"\D", "", phone or "")[-10:]

    if image_hash:
        row = conn.execute("SELECT id, tx_date FROM transactions WHERE image_hash = ? LIMIT 1", (image_hash,)).fetchone()
        if row:
            return {"isDuplicate": True, "duplicateOfId": row["id"], "reason": f"Identical screenshot already submitted (#{row['id']})"}

    if len(clean_ref) >= 6:
        row = conn.execute(
            "SELECT id FROM transactions WHERE UPPER(TRIM(transaction_ref)) = ? LIMIT 1", (clean_ref,)
        ).fetchone()
        if row:
            return {"isDuplicate": True, "duplicateOfId": row["id"], "reason": f"Duplicate Transaction/UTR ID: {clean_ref} (matches #{row['id']})"}

    if len(clean_phone) == 10 and amount > 0 and tx_date:
        rows = conn.execute(
            "SELECT id, phone_number, amount, tx_date FROM transactions WHERE tx_date = ? AND ABS(amount - ?) < 0.01",
            (tx_date, amount),
        ).fetchall()
        for r in rows:
            if re.sub(r"\D", "", r["phone_number"] or "")[-10:] == clean_phone:
                return {"isDuplicate": True, "duplicateOfId": r["id"], "reason": f"Potential duplicate: ₹{amount} for {clean_phone} on {tx_date} (#{r['id']})"}

    return {"isDuplicate": False, "duplicateOfId": None, "reason": ""}


def evaluate_fraud(conn, img_bytes: bytes | None, phash: str, ocr_conf: float, tx_ref: str, operator: str, amount: float, entry_type: str, dup: dict, raw_text: str) -> dict:
    score = 100
    signals = []
    if dup["isDuplicate"]:
        score -= 45
        signals.append({"code": "DUPLICATE_MATCH", "severity": "high", "message": dup["reason"]})

    if phash:
        for r in conn.execute("SELECT id, phash FROM transactions WHERE phash != ''").fetchall():
            dist = hamming_distance_hex(phash, r["phash"])
            if dist <= 6:
                score -= 35
                signals.append({"code": "PHASH_NEAR_DUPLICATE", "severity": "high", "message": f"Near-identical cropped screenshot (dHash dist {dist}/64 vs #{r['id']})"})
                break

    edited, tool = inspect_metadata(img_bytes)
    if edited:
        score -= 35
        signals.append({"code": "METADATA_EDITED", "severity": "high", "message": f"Editing software signature detected ({tool})"})

    if entry_type == "expense":
        ref = (tx_ref or "").strip().upper()
        if not ref or not (re.fullmatch(r"\d{12}", ref) or re.fullmatch(r"[A-Z0-9]{10,24}", ref)):
            score -= 20
            signals.append({"code": "INVALID_UTR", "severity": "medium", "message": f"Suspicious or missing UTR format ({ref or 'empty'})"})

    plan_ver = verify_against_scraped_plans(operator, amount) if entry_type == "expense" else None
    if plan_ver and not plan_ver["matched"]:
        score -= 18
        signals.append({"code": "TARIFF_MISMATCH", "severity": "medium", "message": plan_ver["message"]})

    if 0 < ocr_conf < 65:
        score -= 15
        signals.append({"code": "LOW_OCR_CONFIDENCE", "severity": "medium", "message": f"Low OCR clarity ({ocr_conf}%)"})

    if re.search(r"edited|tampered|photoshop|mock", raw_text or "", re.IGNORECASE):
        score -= 30
        signals.append({"code": "TEXT_TAMPER_MARKER", "severity": "high", "message": "Suspicious text marker found in extracted content"})

    trust_score = max(0, min(100, int(round(score))))
    return {
        "trustScore": trust_score,
        "needsFinanceReview": trust_score < 70 or dup["isDuplicate"],
        "signals": signals,
        "planVerification": plan_ver,
    }


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "runtime": "Python FastAPI + scikit-learn + pandas + BeautifulSoup + Pillow",
        "service": "Business Expense & Income Manager (TEM)",
    }


class LoginBody(BaseModel):
    email: str
    password: str


@app.post("/api/auth/login")
def login(body: LoginBody):
    conn = get_conn()
    user = conn.execute("SELECT * FROM users WHERE LOWER(email) = LOWER(?)", (body.email.strip(),)).fetchone()
    conn.close()
    if not user or user["password_hash"] != hash_password(body.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    u = {k: user[k] for k in ("id", "name", "email", "role", "department", "phone", "monthly_budget")}
    return {"token": sign_token(u), "user": u}


@app.get("/api/auth/me")
def me(user: dict = Depends(verify_token)):
    return {"user": user}


@app.post("/api/ocr/extract")
async def ocr_extract(
    screenshot: Optional[UploadFile] = File(default=None),
    rawText: Optional[str] = Form(default=None),
    user: dict = Depends(verify_token),
):
    img_bytes = await screenshot.read() if screenshot else None
    text = rawText or ""
    if not img_bytes and not text:
        raise HTTPException(status_code=400, detail="Screenshot file or rawText is required")

    image_hash = hashlib.sha256(img_bytes).hexdigest() if img_bytes else ""
    phash = compute_dhash(img_bytes) if img_bytes else ""
    parsed = parse_receipt_text(text)

    conn = get_conn()
    dup = detect_duplicate(conn, image_hash, parsed["transactionRef"], parsed["phoneNumber"], float(parsed["amount"] or 0), parsed["txDate"])
    fraud = evaluate_fraud(conn, img_bytes, phash, 95.0, parsed["transactionRef"], parsed["operator"], float(parsed["amount"] or 0), parsed["entryType"], dup, text)
    conn.close()

    return {
        "rawText": text,
        "confidence": 95.0,
        "parsed": parsed,
        "imageHash": image_hash,
        "phash": phash,
        "duplicateCheck": dup,
        "planVerification": fraud["planVerification"],
        "fraudReport": fraud,
    }


class TxBody(BaseModel):
    entryType: str = "expense"
    category: str = "Telecom Recharge"
    operator: str = "Other"
    phoneNumber: str = ""
    amount: float
    transactionRef: str = ""
    txDate: Optional[str] = None
    ocrRawText: str = ""
    ocrConfidence: float = 90.0
    notes: str = ""
    imageHash: str = ""
    phash: str = ""


@app.get("/api/transactions")
def list_transactions(type: str = "all", status: str = "all", operator: str = "all", search: str = "", user: dict = Depends(verify_token)):
    conn = get_conn()
    conds, params = [], []
    if user["role"] != "admin":
        conds.append("t.user_id = ?")
        params.append(user["id"])
    if type != "all":
        conds.append("t.entry_type = ?")
        params.append(type)
    if status != "all":
        conds.append("t.status = ?")
        params.append(status)
    if operator != "all":
        conds.append("t.operator = ?")
        params.append(operator)
    if search:
        conds.append("(t.transaction_ref LIKE ? OR t.phone_number LIKE ? OR t.notes LIKE ? OR u.name LIKE ?)")
        q = f"%{search}%"
        params.extend([q, q, q, q])
    where = f"WHERE {' AND '.join(conds)}" if conds else ""
    rows = conn.execute(
        f"SELECT t.*, u.name AS user_name, u.department FROM transactions t JOIN users u ON u.id = t.user_id {where} ORDER BY t.tx_date DESC, t.id DESC",
        params,
    ).fetchall()
    conn.close()
    return {"transactions": [dict(r) for r in rows]}


@app.post("/api/transactions", status_code=201)
def create_transaction(body: TxBody, user: dict = Depends(verify_token)):
    if body.amount <= 0:
        raise HTTPException(status_code=400, detail="Valid positive amount required")
    tx_date = body.txDate or date.today().isoformat()
    conn = get_conn()
    dup = detect_duplicate(conn, body.imageHash, body.transactionRef, body.phoneNumber, body.amount, tx_date)
    fraud = evaluate_fraud(conn, None, body.phash, body.ocrConfidence, body.transactionRef, body.operator, body.amount, body.entryType, dup, body.ocrRawText)

    status = "flagged" if fraud["needsFinanceReview"] else ("approved" if user["role"] == "admin" else "pending_manager")
    stage = "finance" if fraud["needsFinanceReview"] else ("completed" if status == "approved" else "manager")

    cur = conn.cursor()
    tx_id = cur.execute(
        """INSERT INTO transactions (user_id, entry_type, category, operator, phone_number, amount, transaction_ref, tx_date, status, approval_stage, is_duplicate, duplicate_of_id, duplicate_reason, image_hash, phash, trust_score, fraud_signals, ocr_raw_text, ocr_confidence, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            user["id"], body.entryType, body.category, body.operator, body.phoneNumber, body.amount,
            body.transactionRef.strip().upper(), tx_date, status, stage, 1 if dup["isDuplicate"] else 0,
            dup["duplicateOfId"], dup["reason"], body.imageHash, body.phash, fraud["trustScore"],
            json.dumps(fraud["signals"]), body.ocrRawText, body.ocrConfidence, body.notes,
        ),
    ).lastrowid
    conn.commit()
    created = dict(conn.execute("SELECT t.*, u.name AS user_name, u.department FROM transactions t JOIN users u ON u.id = t.user_id WHERE t.id = ?", (tx_id,)).fetchone())
    conn.close()
    return {"transaction": created, "duplicateCheck": dup, "fraudReport": fraud}


class StatusBody(BaseModel):
    status: str


@app.patch("/api/transactions/{tx_id}/status")
def update_status(tx_id: int, body: StatusBody, admin: dict = Depends(require_admin)):
    if body.status not in ("approved", "pending_manager", "pending_finance", "flagged", "rejected"):
        raise HTTPException(status_code=400, detail="Invalid status")
    conn = get_conn()
    stage = "completed" if body.status == "approved" else ("finance" if body.status == "pending_finance" else "manager")
    conn.execute("UPDATE transactions SET status = ?, approval_stage = ?, reviewed_by = ? WHERE id = ?", (body.status, stage, admin["id"], tx_id))
    conn.commit()
    row = conn.execute("SELECT t.*, u.name AS user_name, u.department FROM transactions t JOIN users u ON u.id = t.user_id WHERE t.id = ?", (tx_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return {"transaction": dict(row)}


@app.get("/api/transactions/export/gst-tally")
def export_gst_tally(admin: dict = Depends(require_admin)):
    conn = get_conn()
    rows = conn.execute(
        "SELECT t.*, u.name AS employee, u.department FROM transactions t JOIN users u ON u.id = t.user_id WHERE t.status != 'rejected' AND t.is_duplicate = 0 ORDER BY t.tx_date DESC"
    ).fetchall()
    conn.close()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["VoucherNo", "Date", "LedgerName", "CostCenter", "Employee", "SAC_HSN", "GrossAmount", "TaxableValue", "CGST_9%", "SGST_9%", "TransactionRef", "TrustScore"])
    for r in rows:
        gross = float(r["amount"])
        taxable = round(gross / 1.18, 2)
        half_gst = round((gross - taxable) / 2, 2)
        ledger = "Telecom Service Income" if r["entry_type"] == "income" else f"{r['operator']} Telecom Expenses"
        writer.writerow([f"TEM-{r['id']}", r["tx_date"], ledger, r["department"], r["employee"], "998413", f"{gross:.2f}", f"{taxable:.2f}", f"{half_gst:.2f}", f"{half_gst:.2f}", r["transaction_ref"], r["trust_score"]])

    return Response(content=buf.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="tem-gst-tally-export.csv"'})


@app.get("/api/plans")
def get_plans(operator: str = "all", user: dict = Depends(verify_token)):
    return {"plans": get_stored_plans(operator)}


@app.post("/api/plans/scrape")
def scrape_plans(body: dict = {}, user: dict = Depends(verify_token)):
    return scrape_operator_plans(body.get("operator", "all"))


@app.get("/api/analytics/dashboard")
def analytics_dashboard(user: dict = Depends(verify_token)):
    conn = get_conn()
    query = "SELECT t.*, u.name AS user_name, u.department, u.monthly_budget FROM transactions t JOIN users u ON u.id = t.user_id"
    rows = conn.execute(query if user["role"] == "admin" else f"{query} WHERE t.user_id = ?", () if user["role"] == "admin" else (user["id"],)).fetchall()
    conn.close()

    df = pd.DataFrame([dict(r) for r in rows])
    if df.empty:
        return {"summary": {}, "leakageSummary": {}, "roiBenchmark": {}, "operatorBreakdown": [], "monthlyTrend": [], "aiInsights": []}

    df["month"] = df["tx_date"].str.slice(0, 7)
    flagged = df[(df["is_duplicate"] == 1) | (df["status"] == "flagged")]
    valid = df[(df["is_duplicate"] == 0) & (df["status"] != "rejected")]
    expenses = valid[valid["entry_type"] == "expense"]
    income = valid[valid["entry_type"] == "income"]

    total_exp = float(expenses["amount"].sum())
    total_inc = float(income["amount"].sum())
    dup_savings = float(flagged["amount"].sum())
    pending_count = int(df["status"].isin(["pending", "pending_manager", "pending_finance"]).sum())

    op_break = [
        {"operator": op, "amount": float(amt)}
        for op, amt in expenses.groupby("operator")["amount"].sum().sort_values(ascending=False).items()
    ]

    monthly = []
    for m, grp in valid.groupby("month"):
        monthly.append({
            "month": m,
            "expense": float(grp[grp["entry_type"] == "expense"]["amount"].sum()),
            "income": float(grp[grp["entry_type"] == "income"]["amount"].sum()),
        })
    monthly.sort(key=lambda x: x["month"])

    ml_stats = detect_ml_anomalies_and_forecast(
        expenses["amount"].astype(float).tolist(),
        [m["expense"] for m in monthly],
    )
    cug_savings = round(total_exp * 0.14)

    return {
        "summary": {
            "totalExpense": round(total_exp, 2),
            "totalIncome": round(total_inc, 2),
            "netBalance": round(total_inc - total_exp, 2),
            "pendingCount": pending_count,
            "flaggedDuplicatesCount": int(len(flagged)),
            "duplicateSavings": round(dup_savings, 2),
            "totalRecords": int(len(df)),
        },
        "leakageSummary": {
            "duplicateSavings": round(dup_savings),
            "cugConsolidationSavings": cug_savings,
            "totalRecoverableLeakage": round(dup_savings + cug_savings),
        },
        "roiBenchmark": {"fleetSize": 50, "leakageReductionPct": 18, "projectedSavingsPerMonth": 7650, "reconciliationHoursSaved": 18},
        "operatorBreakdown": op_break,
        "monthlyTrend": monthly,
        "mlAnalytics": ml_stats,
        "aiInsights": [
            {"id": "dup", "severity": "success", "title": "Duplicate Prevention Savings", "metric": f"₹{round(dup_savings)}", "message": f"Blocked {len(flagged)} duplicate claim(s)."},
            {"id": "ml-forecast", "severity": "info", "title": "scikit-learn Expense Forecast", "metric": f"₹{ml_stats['nextMonthForecast']:,.0f}", "message": f"LinearRegression next-month spend forecast; IsolationForest flagged {len(ml_stats['anomalousAmounts'])} outlier(s)."},
        ],
    }


@app.post("/api/intel/phone-lookup")
def phone_lookup(body: dict, user: dict = Depends(verify_token)):
    digits = re.sub(r"\D", "", str(body.get("phone", "")))[-10:]
    if not re.fullmatch(r"[6-9]\d{9}", digits):
        return {"valid": False, "error": "Enter a valid 10-digit Indian mobile number"}
    if digits[:4] in ("9415", "9450", "9451", "9452"):
        return {"valid": True, "phone": digits, "operator": "BSNL", "circle": "UP East"}
    return {"valid": True, "phone": digits, "operator": "Jio", "circle": "Pan-India"}


@app.post("/api/intel/gstin-verify")
def gstin_verify(body: dict, user: dict = Depends(verify_token)):
    clean = str(body.get("gstin", "")).strip().upper()
    if not re.fullmatch(r"[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}", clean):
        return {"valid": False, "error": "Invalid 15-character GSTIN"}
    return {"valid": True, "gstin": clean, "stateCode": clean[:2], "itcEligible": True}
