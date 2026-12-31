import os
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient

tmp_db = os.path.join(tempfile.gettempdir(), f"tem_py_test_{os.getpid()}.sqlite")
os.environ["TEM_PY_DB_PATH"] = tmp_db

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import app  # noqa: E402

client = TestClient(app)


def test_python_fastapi_end_to_end():
    health = client.get("/api/health")
    assert health.status_code == 200
    assert "FastAPI" in health.json()["runtime"]

    # Login as employee
    login_res = client.post("/api/auth/login", json={"email": "rahul@techcoderbit.in", "password": "emp123"})
    assert login_res.status_code == 200
    emp_headers = {"Authorization": f"Bearer {login_res.json()['token']}"}

    # OCR text extraction + duplicate check
    ocr = client.post(
        "/api/ocr/extract",
        data={"rawText": "Jio Recharge ₹719\nMobile: 9876543210\nUTR: UTR436198204511\nDate: 2026-12-30"},
        headers=emp_headers,
    )
    assert ocr.status_code == 200
    assert ocr.json()["duplicateCheck"]["isDuplicate"] is True

    # Tampered submission triggers Needs Finance Review
    tampered = client.post(
        "/api/ocr/extract",
        data={"rawText": "Jio Edited Mock\nPaid ₹845\nMobile: 9876543210\nRef: BAD99"},
        headers=emp_headers,
    )
    assert tampered.status_code == 200
    assert tampered.json()["fraudReport"]["needsFinanceReview"] is True
    assert tampered.json()["fraudReport"]["trustScore"] < 70

    # Admin analytics (pandas + scikit-learn) & GST export
    admin_login = client.post("/api/auth/login", json={"email": "admin@techcoderbit.in", "password": "admin123"})
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['token']}"}

    dash = client.get("/api/analytics/dashboard", headers=admin_headers)
    assert dash.status_code == 200
    assert dash.json()["summary"]["totalExpense"] > 0
    assert "nextMonthForecast" in dash.json()["mlAnalytics"]

    gst = client.get("/api/transactions/export/gst-tally", headers=admin_headers)
    assert gst.status_code == 200
    assert "998413" in gst.text
