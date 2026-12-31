# Business Expense & Income Manager (Telecom Expense Manager - TEM)

**Krevo Techfest · Stall S-20**  
**Team:** TechcoderBit · Buddha Institute of Technology GIDA Gorakhpur (AKTU)

## Overview
An Android-first **Telecom Expense Manager (TEM)** & **Business Expense/Income Manager** built to automate telecom recharge tracking for startups, SMEs, and field teams.

### Key Features
- **OCR Screenshot Extraction (`tesseract.js`)**: Upload Jio, Airtel, Vi, BSNL, PhonePe, Google Pay, or Paytm recharge screenshots to automatically extract amount, operator, mobile number, UTR/transaction reference, and date.
- **Automated Duplicate Detection**: Detects duplicate submissions via SHA-256 screenshot hash, exact UTR/Transaction ID matching, and fuzzy same-number + same-amount + same-date checks.
- **Web-Scraped Telecom Tariff Verification (`cheerio`)**: Scrapes live operator prepaid/fiber plans (Jio, Airtel, Vi, BSNL) with graceful fallback caching to verify submitted recharge amounts against official plans.
- **Employee & Admin Portals**:
  - **Employees**: Scan/upload recharge receipts, track personal spend, and view approval status.
  - **Administrators**: Centralized command center with KPIs, monthly income vs. expense charts, operator spend breakdown, approve/reject/flag workflows, employee monthly budget controls, and CSV export.
- **AI Expense Analytics**: Duplicate prevention savings, budget threshold alerts, corporate CUG plan consolidation savings, spend anomaly detection, and next-month expense forecasting.
- **Mobile-First Android UI**: Responsive Material-3 dark interface with mobile bottom navigation, PWA manifest, and a live **Phone View / Desktop** toggle.

## Project Structure
- `backend/` — Node.js + Express + built-in `node:sqlite` + `tesseract.js` + `cheerio`
- `frontend/` — React + Vite mobile-first web/PWA app

## Running Locally

### 1. Start the Backend API
```bash
cd backend
npm install
npm start
```
Runs on `http://localhost:4000`.

### 2. Start the Frontend
```bash
cd frontend
npm install
npm run dev
```
Runs on `http://localhost:5173`.

## Demo Credentials
- **Admin:** `admin@techcoderbit.in` / `admin123`
- **Employee:** `rahul@techcoderbit.in` / `emp123`

## Packaging as an Android APK (Optional)
Once Android Studio & Java JDK are installed on your machine, you can wrap `frontend/dist` with Capacitor:
```bash
cd frontend
npm run build
npx cap init "TEM Manager" "in.techcoderbit.tem" --web-dir dist
npx cap add android
npx cap open android
```
