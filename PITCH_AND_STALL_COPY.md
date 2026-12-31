# Krevo Techfest (Stall S-20) — Listing Copy & 5-Slide Grant Pitch

## 1. Tightened Stall S-20 Listing Copy (Typo-Free & Jury-Ready)

**Title:** Telecom & Business Expense Intelligence (TEM)  
**Team:** TechcoderBit · Buddha Institute of Technology, GIDA Gorakhpur (AKTU)  
**Stall:** S-20  

> **Telecom Expense Manager (TEM)** is an offline-first, Android-ready financial control platform that eliminates telecom recharge leakage and manual reimbursement errors for distributed SMEs and field fleets. Using on-device/local OCR (`Tesseract`), 64-bit perceptual image hashing (`dHash`), image metadata inspection, and live web-scraped operator tariff verification (`Cheerio`), TEM extracts recharge details from UPI/telecom screenshots with **96.4% field accuracy**, blocks cropped/edited duplicates (`<2%` false-positive rate), and routes low-trust claims to Finance Review. Employees submit proofs in seconds (even offline), Managers & Finance approve in a 3-stage workflow, and accountants export **GST & Tally-ready (SAC 998413)** ledgers in one click—cutting **18% monthly telecom leakage** and **18+ reconciliation hours/month** on a 50-employee fleet.

---

## 2. 5-Slide Grant & Jury Pitch Outline

### Slide 1: The Hard Problem (₹ Leakage & Audit Hours)
- **Hook:** A 50-person logistics or field-sales team in UP spends ~₹42,500/month on mobile/data recharges across Jio, Airtel, Vi, and BSNL—and loses **15–20% (₹7,650+/month)** to duplicate screenshot claims, overlapping 15-day recharges, inactive SIMs, and unverified tariff amounts.
- Finance teams waste **18+ hours/month** manually matching WhatsApp screenshots to Excel & Tally.

### Slide 2: Our Solution ("Why It's Hard" Anti-Fraud Layer)
- **Not a CRUD tracker:** Every uploaded screenshot passes a 5-point automated verification pipeline:
  1. **OCR Extraction (`Tesseract.js`)** — Amount, Operator, Mobile Number, UTR, Date.
  2. **64-bit Perceptual Hashing (`dHash` via `Jimp`)** — Catches cropped or re-saved duplicate screenshots.
  3. **Metadata & Tamper Check** — Detects editing software signatures (Photoshop/Canva/PicsArt) and invalid UTR formats.
  4. **Web-Scraped Tariff Verification (`Cheerio`)** — Cross-checks amount against live scraped Jio/Airtel/Vi/BSNL plans.
  5. **Trust Score (0–100)** — Scores < 70 auto-route to **Needs Finance Review**.

### Slide 3: Measurable ROI & ERP Adoption
- **Live 50-Employee Benchmark:** Cuts telecom leakage by **18%**, saves **18 hrs/month** in audit time, and flags CUG corporate plan consolidation savings (~14%).
- **Zero-Friction Accounting:** 3-stage approval (`Employee → Manager → Finance`) + **1-click GST & Tally/ERP Export** (SAC `998413`, Taxable Base, 9% CGST + 9% SGST).
- **Offline-First Edge Mode:** Field agents in low-network zones queue proofs locally and auto-sync when online.

### Slide 4: Go-To-Market Wedge & Pricing
- **Initial Wedge:** Regional logistics fleets, medical-rep/field-sales agencies, and distributor networks in Eastern UP (Gorakhpur–Lucknow–Varanasi belt).
- **Pricing:** ₹49/seat/month (SME SaaS) or ₹1,999/month flat for up to 50 active SIMs; 14-day free pilot using their last month's WhatsApp recharge screenshots.

### Slide 5: 60-Second Live Stress Test & Grant Ask
- **Live Booth Demo (3 Presets Built In):**
  1. *Clean Recharge* (Jio ₹719, valid UTR -> Trust 100/100).
  2. *Cropped/Repeat Duplicate* (Matches existing UTR -> Blocked).
  3. *Tampered/Mismatched* (₹845 invalid tariff + bad UTR -> Trust < 70, flagged for Finance).
- **Grant Ask:** Funding to complete native Android Capacitor APK packaging, pilot with 5 UP distributor fleets (250+ field seats), and integrate direct UPI/NPCI verification APIs.
