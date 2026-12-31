import express from 'express';
import cors from 'cors';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { db } from './db.js';
import { signToken, requireAuth, requireAdmin } from './auth.js';
import { runOcrOnBuffer, parseReceiptText } from './ocrParser.js';
import { computeImageHash, detectDuplicate } from './duplicateDetector.js';
import { buildAnalyticsDashboard } from './analytics.js';
import { getStoredPlans, scrapeOperatorPlans } from './planScraper.js';
import { computePerceptualHash, evaluateFraudRisk } from './fraudEngine.js';
import { lookupMobileCircle, verifyGstin, crossCheckUtrStatement, importBillFromEmailText } from './onlineIntel.js';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }
});

export const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(UPLOAD_DIR));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'Business Expense & Income Manager (TEM)',
    team: 'TechcoderBit · Buddha Institute of Technology GIDA Gorakhpur (AKTU)'
  });
});

// --- AUTH ---
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email.trim());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const token = signToken(user);
  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      phone: user.phone,
      monthly_budget: user.monthly_budget
    }
  });
});

app.post('/api/auth/register', (req, res) => {
  const { name, email, password, department = 'Operations', phone = '' } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(email.trim());
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }
  const hash = bcrypt.hashSync(password, 10);
  const result = db.prepare(`
    INSERT INTO users (name, email, password_hash, role, department, phone, monthly_budget)
    VALUES (?, ?, ?, 'employee', ?, ?, 2500)
  `).run(name.trim(), email.trim().toLowerCase(), hash, department, phone);

  const user = db.prepare('SELECT id, name, email, role, department, phone, monthly_budget FROM users WHERE id = ?').get(result.lastInsertRowid);
  const token = signToken(user);
  res.status(201).json({ token, user });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// --- OCR SCREENSHOT EXTRACTION ---
app.post('/api/ocr/extract', requireAuth, upload.single('screenshot'), async (req, res) => {
  try {
    // Allow either uploaded image buffer OR rawText fallback for quick testing
    if (!req.file && !req.body?.rawText) {
      return res.status(400).json({ error: 'Screenshot file is required' });
    }

    let ocrResult;
    let imageHash = '';
    let phash = '';
    const imgBuffer = req.file ? req.file.buffer : null;

    if (req.file) {
      imageHash = computeImageHash(req.file.buffer);
      phash = await computePerceptualHash(req.file.buffer);
      ocrResult = await runOcrOnBuffer(req.file.buffer);
    } else {
      const parsed = parseReceiptText(req.body.rawText);
      ocrResult = { rawText: req.body.rawText, confidence: 95.0, parsed };
    }

    const dupCheck = detectDuplicate({
      imageHash,
      transactionRef: ocrResult.parsed.transactionRef,
      phoneNumber: ocrResult.parsed.phoneNumber,
      amount: ocrResult.parsed.amount,
      txDate: ocrResult.parsed.txDate
    });

    const fraudReport = evaluateFraudRisk({
      buffer: imgBuffer,
      phash,
      ocrConfidence: ocrResult.confidence,
      transactionRef: ocrResult.parsed.transactionRef,
      operator: ocrResult.parsed.operator,
      amount: ocrResult.parsed.amount,
      entryType: ocrResult.parsed.entryType,
      duplicateCheck: dupCheck,
      rawText: ocrResult.rawText
    });

    res.json({
      ...ocrResult,
      imageHash,
      phash,
      duplicateCheck: dupCheck,
      planVerification: fraudReport.planVerification,
      fraudReport
    });
  } catch (err) {
    console.error('OCR extraction failed:', err);
    res.status(500).json({ error: 'Failed to process screenshot with OCR' });
  }
});

// --- TRANSACTIONS ---
app.get('/api/transactions', requireAuth, (req, res) => {
  const { type, status, operator, search, userId } = req.query;
  const conditions = [];
  const params = [];

  if (req.user.role !== 'admin') {
    conditions.push('t.user_id = ?');
    params.push(req.user.id);
  } else if (userId) {
    conditions.push('t.user_id = ?');
    params.push(Number(userId));
  }

  if (type && type !== 'all') {
    conditions.push('t.entry_type = ?');
    params.push(type);
  }
  if (status && status !== 'all') {
    conditions.push('t.status = ?');
    params.push(status);
  }
  if (operator && operator !== 'all') {
    conditions.push('t.operator = ?');
    params.push(operator);
  }
  if (search) {
    conditions.push('(t.transaction_ref LIKE ? OR t.phone_number LIKE ? OR t.notes LIKE ? OR u.name LIKE ?)');
    const q = `%${search}%`;
    params.push(q, q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT t.*, u.name AS user_name, u.department
    FROM transactions t
    JOIN users u ON u.id = t.user_id
    ${whereClause}
    ORDER BY t.tx_date DESC, t.id DESC
  `).all(...params);

  res.json({ transactions: rows });
});

app.post('/api/transactions', requireAuth, upload.single('screenshot'), async (req, res) => {
  const {
    entryType = 'expense',
    category = 'Telecom Recharge',
    operator = 'Other',
    phoneNumber = '',
    amount,
    transactionRef = '',
    txDate,
    ocrRawText = '',
    ocrConfidence = 0,
    notes = '',
    imageHash: providedHash = '',
    phash: providedPhash = ''
  } = req.body || {};

  const numAmount = Number(amount);
  if (!numAmount || numAmount <= 0) {
    return res.status(400).json({ error: 'A valid positive amount is required' });
  }

  const resolvedDate = txDate || new Date().toISOString().slice(0, 10);
  let imageHash = providedHash;
  let phash = providedPhash;
  let screenshotPath = '';
  const imgBuffer = req.file ? req.file.buffer : null;

  if (req.file) {
    imageHash = computeImageHash(req.file.buffer);
    phash = await computePerceptualHash(req.file.buffer);
    const ext = path.extname(req.file.originalname || '.png') || '.png';
    const filename = `tx_${req.user.id}_${Date.now()}${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), req.file.buffer);
    screenshotPath = `/uploads/${filename}`;
  }

  const dup = detectDuplicate({
    imageHash,
    transactionRef,
    phoneNumber,
    amount: numAmount,
    txDate: resolvedDate
  });

  const fraudReport = evaluateFraudRisk({
    buffer: imgBuffer,
    phash,
    ocrConfidence: Number(ocrConfidence) || 90,
    transactionRef,
    operator,
    amount: numAmount,
    entryType,
    duplicateCheck: dup,
    rawText: ocrRawText
  });

  // 3-Stage Workflow: Employee -> Manager -> Finance (auto-flag if fraud/duplicate detected)
  let status = 'pending_manager';
  let approvalStage = 'manager';
  if (fraudReport.needsFinanceReview) {
    status = 'flagged';
    approvalStage = 'finance';
  } else if (req.user.role === 'admin') {
    status = 'approved';
    approvalStage = 'completed';
  }

  const result = db.prepare(`
    INSERT INTO transactions (
      user_id, entry_type, category, operator, phone_number, amount,
      transaction_ref, tx_date, status, approval_stage, is_duplicate, duplicate_of_id,
      duplicate_reason, image_hash, phash, trust_score, fraud_signals, screenshot_path,
      ocr_raw_text, ocr_confidence, notes, reviewed_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user.id,
    entryType,
    category,
    operator,
    phoneNumber,
    numAmount,
    (transactionRef || '').trim().toUpperCase(),
    resolvedDate,
    status,
    approvalStage,
    dup.isDuplicate ? 1 : 0,
    dup.duplicateOfId,
    dup.reason,
    imageHash,
    phash,
    fraudReport.trustScore,
    JSON.stringify(fraudReport.signals),
    screenshotPath,
    ocrRawText,
    Number(ocrConfidence) || 0,
    notes,
    status === 'approved' ? req.user.id : null
  );

  db.prepare('INSERT INTO audit_logs (user_id, action, target_id, details) VALUES (?, ?, ?, ?)')
    .run(
      req.user.id,
      fraudReport.needsFinanceReview ? 'FINANCE_REVIEW_FLAGGED' : 'TRANSACTION_CREATED',
      result.lastInsertRowid,
      dup.isDuplicate ? dup.reason : `${entryType} ₹${numAmount} (${operator}) · Trust ${fraudReport.trustScore}/100`
    );

  const created = db.prepare(`
    SELECT t.*, u.name AS user_name, u.department
    FROM transactions t JOIN users u ON u.id = t.user_id
    WHERE t.id = ?
  `).get(result.lastInsertRowid);

  res.status(201).json({ transaction: created, duplicateCheck: dup, fraudReport });
});

app.patch('/api/transactions/:id/status', requireAuth, requireAdmin, (req, res) => {
  const { status } = req.body || {};
  if (!['approved', 'pending_manager', 'pending_finance', 'flagged', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM transactions WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Transaction not found' });
  }

  const stage = status === 'approved' ? 'completed' : status === 'pending_finance' ? 'finance' : 'manager';
  db.prepare('UPDATE transactions SET status = ?, approval_stage = ?, reviewed_by = ? WHERE id = ?')
    .run(status, stage, req.user.id, id);

  db.prepare('INSERT INTO audit_logs (user_id, action, target_id, details) VALUES (?, ?, ?, ?)')
    .run(req.user.id, 'STATUS_UPDATED', id, `Marked as ${status}`);

  const updated = db.prepare(`
    SELECT t.*, u.name AS user_name, u.department
    FROM transactions t JOIN users u ON u.id = t.user_id
    WHERE t.id = ?
  `).get(id);

  res.json({ transaction: updated });
});

app.delete('/api/transactions/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Transaction not found' });
  }
  if (req.user.role !== 'admin' && existing.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Not authorized to delete this record' });
  }
  db.prepare('DELETE FROM transactions WHERE id = ?').run(id);
  res.json({ deleted: true, id });
});

app.get('/api/transactions/export/csv', requireAuth, requireAdmin, (_req, res) => {
  const rows = db.prepare(`
    SELECT t.id, u.name AS employee, u.department, t.entry_type, t.category,
           t.operator, t.phone_number, t.amount, t.transaction_ref, t.tx_date,
           t.status, t.is_duplicate, t.duplicate_reason, t.notes
    FROM transactions t
    JOIN users u ON u.id = t.user_id
    ORDER BY t.tx_date DESC, t.id DESC
  `).all();

  const headers = [
    'ID', 'Employee', 'Department', 'Type', 'Category', 'Operator',
    'Phone', 'Amount', 'TransactionRef', 'Date', 'Status', 'IsDuplicate', 'DuplicateReason', 'Notes'
  ];
  const escape = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const csv = [
    headers.join(','),
    ...rows.map((r) => [
      r.id, r.employee, r.department, r.entry_type, r.category, r.operator,
      r.phone_number, r.amount, r.transaction_ref, r.tx_date, r.status,
      r.is_duplicate, r.duplicate_reason, r.notes
    ].map(escape).join(','))
  ].join('\n');

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="tem-expenses-export.csv"');
  res.send(csv);
});

// --- GST & TALLY / ERP-READY EXPORT ---
app.get('/api/transactions/export/gst-tally', requireAuth, requireAdmin, (_req, res) => {
  const rows = db.prepare(`
    SELECT t.id, u.name AS employee, u.department, t.entry_type, t.category,
           t.operator, t.phone_number, t.amount, t.transaction_ref, t.tx_date,
           t.status, t.trust_score
    FROM transactions t
    JOIN users u ON u.id = t.user_id
    WHERE t.status != 'rejected' AND t.is_duplicate = 0
    ORDER BY t.tx_date DESC, t.id DESC
  `).all();

  const headers = [
    'VoucherNo', 'Date', 'LedgerName', 'CostCenter', 'Employee', 'SAC_HSN',
    'VoucherType', 'GrossAmount', 'TaxableValue', 'CGST_9%', 'SGST_9%',
    'TransactionRef', 'Status', 'TrustScore'
  ];
  const escape = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

  const csv = [
    headers.join(','),
    ...rows.map((r) => {
      const gross = Number(r.amount || 0);
      const taxable = Math.round((gross / 1.18) * 100) / 100;
      const halfGst = Math.round(((gross - taxable) / 2) * 100) / 100;
      const ledger = r.entry_type === 'income' ? 'Telecom Service Income' : `${r.operator} Telecom Expenses`;
      const voucherType = r.entry_type === 'income' ? 'Receipt' : 'Payment';
      return [
        `TEM-${r.id}`, r.tx_date, ledger, r.department, r.employee, '998413',
        voucherType, gross.toFixed(2), taxable.toFixed(2), halfGst.toFixed(2), halfGst.toFixed(2),
        r.transaction_ref, r.status, r.trust_score ?? 100
      ].map(escape).join(',');
    })
  ].join('\n');

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="tem-gst-tally-export.csv"');
  res.send(csv);
});

// --- TELECOM PLAN WEB SCRAPER ---
app.get('/api/plans', requireAuth, (req, res) => {
  const operator = req.query.operator || 'all';
  const plans = getStoredPlans(operator);
  res.json({ plans });
});

app.post('/api/plans/scrape', requireAuth, async (req, res) => {
  try {
    const operator = req.body?.operator || 'all';
    const result = await scrapeOperatorPlans(operator);
    res.json(result);
  } catch (err) {
    console.error('Plan scraping failed:', err);
    res.status(500).json({ error: 'Failed to scrape telecom plans' });
  }
});

// --- ONLINE INTEL TOOLS (PHONE, GSTIN, BANK UTR, EMAIL BILL) ---
app.post('/api/intel/phone-lookup', requireAuth, (req, res) => {
  res.json(lookupMobileCircle(req.body?.phone));
});

app.post('/api/intel/gstin-verify', requireAuth, async (req, res) => {
  const result = await verifyGstin(req.body?.gstin);
  res.json(result);
});

app.post('/api/intel/utr-crosscheck', requireAuth, requireAdmin, (req, res) => {
  const result = crossCheckUtrStatement(req.body?.csvText);
  res.json(result);
});

app.post('/api/intel/email-bill-import', requireAuth, (req, res) => {
  const result = importBillFromEmailText(req.body?.rawEmailText, req.user.id);
  if (!result.imported) return res.status(400).json(result);
  res.status(201).json(result);
});

// --- ANALYTICS & USERS ---
app.get('/api/analytics/dashboard', requireAuth, (req, res) => {
  const dashboard = buildAnalyticsDashboard(req.user);
  res.json(dashboard);
});

app.get('/api/users', requireAuth, requireAdmin, (_req, res) => {
  const users = db.prepare(
    'SELECT id, name, email, role, department, phone, monthly_budget, created_at FROM users ORDER BY role, name'
  ).all();
  res.json({ users });
});

app.patch('/api/users/:id/budget', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const budget = Number(req.body?.monthlyBudget);
  if (Number.isNaN(budget) || budget < 0) {
    return res.status(400).json({ error: 'Valid monthly budget required' });
  }
  db.prepare('UPDATE users SET monthly_budget = ? WHERE id = ?').run(budget, id);
  res.json({ updated: true, id, monthlyBudget: budget });
});

const PORT = Number(process.env.PORT || 4000);
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`TEM Backend API running on http://localhost:${PORT}`);
  });
}
