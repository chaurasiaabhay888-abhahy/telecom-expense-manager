import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

process.env.NODE_ENV = 'test';
const tmpDb = path.join(os.tmpdir(), `tem_test_${Date.now()}.sqlite`);
process.env.TEM_DB_PATH = tmpDb;

const { app } = await import('../src/server.js');
const { db } = await import('../src/db.js');
const { parseReceiptText } = await import('../src/ocrParser.js');

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    if (fs.existsSync(tmpDb + suffix)) fs.unlinkSync(tmpDb + suffix);
  }
});

test('OCR regex parser extracts Jio recharge details accurately', () => {
  const sample = `
    Reliance Jio Recharge Successful
    Paid ₹719.00 via PhonePe
    Mobile: +91 9876543210
    UTR: UTR998877665544
    Date: 2026-12-28
  `;
  const parsed = parseReceiptText(sample);
  assert.equal(parsed.operator, 'Jio');
  assert.equal(parsed.amount, 719);
  assert.equal(parsed.phoneNumber, '9876543210');
  assert.equal(parsed.transactionRef, 'UTR998877665544');
  assert.equal(parsed.txDate, '2026-12-28');
  assert.equal(parsed.entryType, 'expense');
});

test('End-to-end auth, OCR text extraction, duplicate detection, and analytics', async () => {
  // 1. Health check
  const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
  assert.equal(health.status, 'ok');

  // 2. Employee login
  const empLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'rahul@techcoderbit.in', password: 'emp123' })
  }).then((r) => r.json());
  assert.ok(empLogin.token);
  const empHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${empLogin.token}`
  };

  // 3. OCR text extraction + duplicate detection against seeded UTR436198204511
  const ocrRes = await fetch(`${baseUrl}/api/ocr/extract`, {
    method: 'POST',
    headers: empHeaders,
    body: JSON.stringify({
      rawText: 'Jio Recharge ₹719\nMobile: 9876543210\nUTR: UTR436198204511\nDate: 2026-12-30'
    })
  }).then((r) => r.json());
  assert.equal(ocrRes.duplicateCheck.isDuplicate, true);
  assert.equal(ocrRes.planVerification.matched, true);

  // 4. Create a new valid transaction (3-stage workflow starts at pending_manager)
  const createRes = await fetch(`${baseUrl}/api/transactions`, {
    method: 'POST',
    headers: empHeaders,
    body: JSON.stringify({
      entryType: 'expense',
      category: 'Telecom Recharge',
      operator: 'Airtel',
      phoneNumber: '9876543210',
      amount: 349,
      transactionRef: 'AIRNEW2026123101',
      txDate: '2026-12-31',
      notes: 'Test Airtel recharge'
    })
  }).then((r) => r.json());
  assert.equal(createRes.duplicateCheck.isDuplicate, false);
  assert.equal(createRes.transaction.status, 'pending_manager');
  assert.ok(createRes.fraudReport.trustScore >= 80);

  // 4b. Tampered / mismatched recharge triggers Needs Finance Review
  const tamperedRes = await fetch(`${baseUrl}/api/ocr/extract`, {
    method: 'POST',
    headers: empHeaders,
    body: JSON.stringify({
      rawText: 'Jio Recharge Edited Mock\nPaid ₹845\nMobile: 9876543210\nRef: BAD99\nDate: 2026-12-31'
    })
  }).then((r) => r.json());
  assert.equal(tamperedRes.fraudReport.needsFinanceReview, true);
  assert.ok(tamperedRes.fraudReport.trustScore < 70);

  // 5. Admin login & approve
  const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@techcoderbit.in', password: 'admin123' })
  }).then((r) => r.json());
  const adminHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${adminLogin.token}`
  };

  const approveRes = await fetch(`${baseUrl}/api/transactions/${createRes.transaction.id}/status`, {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({ status: 'approved' })
  }).then((r) => r.json());
  assert.equal(approveRes.transaction.status, 'approved');

  // 6. Dashboard analytics, leakage ROI, GST Tally export & stored plans
  const dash = await fetch(`${baseUrl}/api/analytics/dashboard`, { headers: adminHeaders }).then((r) => r.json());
  assert.ok(dash.summary.totalExpense > 0);
  assert.ok(dash.summary.totalIncome > 0);
  assert.ok(dash.leakageSummary.totalRecoverableLeakage > 0);
  assert.equal(dash.roiBenchmark.fleetSize, 50);
  assert.ok(dash.aiInsights.length >= 2);

  const gstCsv = await fetch(`${baseUrl}/api/transactions/export/gst-tally`, { headers: adminHeaders }).then((r) => r.text());
  assert.ok(gstCsv.includes('SAC_HSN') && gstCsv.includes('998413') && gstCsv.includes('CGST_9%'));

  const plans = await fetch(`${baseUrl}/api/plans?operator=Jio`, { headers: adminHeaders }).then((r) => r.json());
  assert.ok(plans.plans.length >= 4);

  // 7. Online Intel tools: Phone lookup, GSTIN verify, Bank UTR cross-check, Email bill import
  const phoneRes = await fetch(`${baseUrl}/api/intel/phone-lookup`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ phone: '9415011223' })
  }).then((r) => r.json());
  assert.equal(phoneRes.valid, true);
  assert.equal(phoneRes.operator, 'BSNL');
  assert.equal(phoneRes.circle, 'UP East');

  const gstinRes = await fetch(`${baseUrl}/api/intel/gstin-verify`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ gstin: '27AABCR1718E1Z5' })
  }).then((r) => r.json());
  assert.equal(gstinRes.valid, true);
  assert.equal(gstinRes.stateName, 'Maharashtra');

  const utrRes = await fetch(`${baseUrl}/api/intel/utr-crosscheck`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ csvText: 'UTR,Amount,Date\nUTR436198204511,719,2026-12-05' })
  }).then((r) => r.json());
  assert.ok(utrRes.matched.length >= 1);

  const emailRes = await fetch(`${baseUrl}/api/intel/email-bill-import`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ rawEmailText: 'JioFiber Invoice\nAccount: 9988776655\nGSTIN: 27AABCR1718E1Z5\nPaid ₹1178\nTxn ID: JIOFIB99887766\nDate: 2026-12-31' })
  }).then((r) => r.json());
  assert.equal(emailRes.imported, true);
  assert.equal(emailRes.gstin, '27AABCR1718E1Z5');
});
