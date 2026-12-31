# Business Expense & Income Manager (Telecom Expense Manager - TEM)

**Team:** TechcoderBit · Buddha Institute of Technology GIDA Gorakhpur (AKTU)

## Overview
An **AI-Powered Telecom & Business Expense Intelligence** platform designed to automate telecom recharge tracking, block duplicate or tampered receipts, detect spend leakage, and export GST/Tally-ready accounting ledgers.

### Key Features
- **Python Data Science & ML Backend (`python_backend/`):**
  - **Anti-Fraud & Forgery Detection (`Pillow` + `fraud_ml.py`):** 64-bit Difference Hashing (`dHash`) for cropped/re-saved duplicates, image metadata/editor-signature checks, UTR format validation, and a `0–100` Trust Score (`Needs Finance Review` when `< 70`).
  - **ML Anomaly & Forecasting (`scikit-learn` + `pandas`):** `IsolationForest` spend outlier detection and `LinearRegression` next-month telecom spend forecasting.
  - **Live Web Scraping (`BeautifulSoup4`):** Scrapes Jio, Airtel, Vi, BSNL, Data, and Roaming plans from public tariff pages to verify submitted recharge amounts.
  - **Online Intel Tools:** Mobile Operator & Circle lookup, Vendor GSTIN verification, Bank/UPI statement UTR cross-check, and Email Bill auto-importer.
  - **3-Stage Approval & GST/Tally Export:** `Employee → Manager → Finance` workflow and 1-click GST CSV export (`SAC 998413`, Taxable Base, `9% CGST`, `9% SGST`).
- **Jupyter Notebook (`notebook.ipynb`):** Interactive Data Science notebook for SQLite analysis, operator breakdowns, and 50-employee fleet ROI simulation.
- **Pure-Python Streamlit App (`streamlit_app.py`):** Instant Python dashboard for exploring expenses, leakage, and ML forecasts.
- **Web & Android Frontend (`frontend/`):** Mobile-first React + Vite PWA with Offline Edge Queue and Capacitor Android Studio project (`frontend/android/`).

## Project Structure
- `python_backend/` — **Python FastAPI + scikit-learn + pandas + BeautifulSoup4 + Pillow + pytest**
- `notebook.ipynb` — **Jupyter Notebook** for EDA & 50-Employee ROI modeling
- `streamlit_app.py` — **Python Streamlit** dashboard
- `frontend/` — React + Vite mobile-first UI & Capacitor Android project
- `backend/` — Alternative Node.js + Express + Tesseract.js backend

## Quick Start (Python Stack)

### 1. Run the Python FastAPI Backend
```bash
cd python_backend
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 4000 --reload
```

### 2. Run the Python Tests
```bash
cd python_backend
python -m pytest -v
```

### 3. Run the Frontend (Optional UI)
```bash
cd frontend
npm install
npm run dev
```

## Demo Credentials
- **Admin:** `admin@techcoderbit.in` / `admin123`
- **Employee:** `rahul@techcoderbit.in` / `emp123`
