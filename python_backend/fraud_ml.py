import io
import re
from datetime import date
from typing import Any

import numpy as np
from PIL import Image
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import LinearRegression

EDITOR_SIGNATURES = (
    "photoshop", "adobe", "canva", "gimp", "picsart", "snapseed", "illustrator", "lightroom", "figma"
)


def compute_dhash(image_bytes: bytes | None) -> str:
    """Compute a 64-bit Difference Hash (dHash) using Pillow."""
    if not image_bytes:
        return ""
    try:
        img = Image.open(io.BytesIO(image_bytes)).convert("L").resize((9, 8), Image.Resampling.LANCZOS)
        pixels = list(img.getdata())
        bits = []
        for y in range(8):
            row = pixels[y * 9 : (y + 1) * 9]
            for x in range(8):
                bits.append("1" if row[x] > row[x + 1] else "0")
        return f"{int(''.join(bits), 2):016x}"
    except Exception:
        return ""


def hamming_distance_hex(hex_a: str, hex_b: str) -> int:
    if not hex_a or not hex_b or len(hex_a) != len(hex_b):
        return 64
    return (int(hex_a, 16) ^ int(hex_b, 16)).bit_count()


def inspect_metadata(image_bytes: bytes | None) -> tuple[bool, str | None]:
    if not image_bytes:
        return False, None
    chunk = image_bytes[:32768].decode("latin1", errors="ignore").lower()
    for sig in EDITOR_SIGNATURES:
        if sig in chunk:
            return True, sig
    return False, None


def parse_receipt_text(raw_text: str) -> dict[str, Any]:
    text = (raw_text or "").replace("\r", "\n")
    lower = text.lower()

    amount: float | str = ""
    for pat in (
        r"(?:₹|rs\.?|inr)\s*([0-9]{1,6}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)",
        r"(?:amount|paid|total|recharge\s*amount)\s*[:\-]?\s*(?:₹|rs\.?|inr)?\s*([0-9]{1,6}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)",
    ):
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            val = float(m.group(1).replace(",", ""))
            if 0 < val < 500000:
                amount = val
                break

    operator = "Other"
    if re.search(r"\bjio\b|jiofiber|reliance\s*jio", text, re.IGNORECASE):
        operator = "Jio"
    elif re.search(r"\bairtel\b|bharti\s*airtel|xstream", text, re.IGNORECASE):
        operator = "Airtel"
    elif re.search(r"\bvodafone\b|\bidea\b|\bvi\s*(?:prepaid|postpaid|recharge|max)\b", text, re.IGNORECASE):
        operator = "Vi"
    elif re.search(r"\bbsnl\b|bharat\s*sanchar", text, re.IGNORECASE):
        operator = "BSNL"

    phone_match = re.search(r"(?:\+91[\s\-]?)?([6-9][0-9]{9})\b", text)
    phone_number = phone_match.group(1) if phone_match else ""

    tx_ref = ""
    for pat in (
        r"(?:utr|upi\s*ref(?:\s*no)?|txn\s*id|transaction\s*id|ref(?:erence)?\s*(?:no|id)?|order\s*id)\s*[:\-#]?\s*([A-Z0-9]{8,24})",
        r"\b([0-9]{12})\b",
    ):
        m = re.search(pat, text, re.IGNORECASE)
        if m and m.group(1) != phone_number:
            tx_ref = m.group(1).upper()
            break

    tx_date = date.today().isoformat()
    iso_m = re.search(r"\b(202[0-9]|203[0-5])[-\/](0[1-9]|1[0-2])[-\/](0[1-9]|[12][0-9]|3[01])\b", text)
    if iso_m:
        tx_date = f"{iso_m.group(1)}-{iso_m.group(2)}-{iso_m.group(3)}"

    entry_type = "income" if re.search(r"received\s+from|credited\s+to|reimbursement|invoice\s+paid|income", lower) else "expense"
    category = "Telecom Recharge"
    if entry_type == "income":
        category = "Client Reimbursement" if "reimbursement" in lower else "Service Revenue"
    elif re.search(r"fiber|broadband|wifi|xstream", lower):
        category = "Broadband / Fiber"
    elif re.search(r"roaming|international|data\s*pack|booster", lower):
        category = "Roaming & Data"

    return {
        "entryType": entry_type,
        "category": category,
        "operator": operator,
        "phoneNumber": phone_number,
        "amount": amount,
        "transactionRef": tx_ref,
        "txDate": tx_date,
    }


def detect_ml_anomalies_and_forecast(expense_amounts: list[float], monthly_expenses: list[float]) -> dict[str, Any]:
    """Use scikit-learn IsolationForest for spend anomaly detection and LinearRegression for forecasting."""
    anomalies = []
    if len(expense_amounts) >= 4:
        arr = np.array(expense_amounts, dtype=float).reshape(-1, 1)
        model = IsolationForest(contamination=0.15, random_state=42)
        preds = model.fit_predict(arr)
        anomalies = [float(a) for a, p in zip(expense_amounts, preds) if p == -1]

    forecast = float(monthly_expenses[-1]) if monthly_expenses else 0.0
    if len(monthly_expenses) >= 2:
        x = np.arange(len(monthly_expenses)).reshape(-1, 1)
        y = np.array(monthly_expenses, dtype=float)
        reg = LinearRegression().fit(x, y)
        pred = float(reg.predict(np.array([[len(monthly_expenses)]]))[0])
        forecast = max(0.0, round(pred, 2))

    return {"anomalousAmounts": anomalies, "nextMonthForecast": forecast}
