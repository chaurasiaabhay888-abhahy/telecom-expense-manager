import React, { useState } from 'react';
import { X, Upload, ScanLine, AlertTriangle, CheckCircle2, ShieldAlert, WifiOff } from 'lucide-react';
import { api } from '../api';
import { enqueueOfflineTransaction } from '../offlineQueue';

const STRESS_TEST_CASES = [
  {
    id: 'clean',
    label: '1. Clean Recharge',
    text: `Reliance Jio Recharge Successful\nPaid ₹719.00 via PhonePe UPI\nMobile: +91 9876543210\nUTR: UTR889911223344\nDate: 2026-12-31`
  },
  {
    id: 'duplicate',
    label: '2. Cropped Duplicate',
    text: `Jio Recharge Successful\nPaid ₹719.00 via PhonePe UPI\nMobile: +91 9876543210\nUTR: UTR436198204511\nDate: 2026-12-30`
  },
  {
    id: 'tampered',
    label: '3. Tampered / Mismatch',
    text: `Jio Recharge Edited Mock\nPaid ₹845.00 via UPI\nMobile: 9876543210\nRef: BAD99\nDate: 2026-12-31`
  }
];

export default function OcrScannerModal({ onClose, onCreated, offlineMode = false }) {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [scanning, setScanning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [ocrInfo, setOcrInfo] = useState(null);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    entryType: 'expense',
    category: 'Telecom Recharge',
    operator: 'Jio',
    phoneNumber: '',
    amount: '',
    transactionRef: '',
    txDate: new Date().toISOString().slice(0, 10),
    notes: ''
  });

  async function handleFileSelect(selected) {
    if (!selected) return;
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setError('');
    setScanning(true);
    try {
      const fd = new FormData();
      fd.append('screenshot', selected);
      const res = await api.extractOcr(fd);
      applyOcrResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setScanning(false);
    }
  }

  async function runStressTest(sampleText) {
    setError('');
    setScanning(true);
    try {
      const res = await api.extractOcrText(sampleText);
      applyOcrResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setScanning(false);
    }
  }

  function applyOcrResult(res) {
    setOcrInfo(res);
    if (res.parsed) {
      setForm((prev) => ({
        ...prev,
        entryType: res.parsed.entryType || prev.entryType,
        category: res.parsed.category || prev.category,
        operator: res.parsed.operator || prev.operator,
        phoneNumber: res.parsed.phoneNumber || prev.phoneNumber,
        amount: res.parsed.amount !== '' ? String(res.parsed.amount) : prev.amount,
        transactionRef: res.parsed.transactionRef || prev.transactionRef,
        txDate: res.parsed.txDate || prev.txDate
      }));
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    const jsonPayload = {
      ...form,
      ocrRawText: ocrInfo?.rawText || '',
      ocrConfidence: ocrInfo?.confidence || 0,
      imageHash: ocrInfo?.imageHash || '',
      phash: ocrInfo?.phash || ''
    };

    if (offlineMode || !navigator.onLine) {
      enqueueOfflineTransaction(jsonPayload);
      setSubmitting(false);
      onCreated({ offlineQueued: true });
      return;
    }

    try {
      let res;
      if (file) {
        const fd = new FormData();
        fd.append('screenshot', file);
        Object.entries(form).forEach(([k, v]) => fd.append(k, v));
        if (ocrInfo?.rawText) fd.append('ocrRawText', ocrInfo.rawText);
        if (ocrInfo?.confidence) fd.append('ocrConfidence', String(ocrInfo.confidence));
        res = await api.createTransaction(fd);
      } else {
        res = await api.createTransaction(jsonPayload);
      }
      onCreated(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const fraudReport = ocrInfo?.fraudReport;

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div className="section-header">
          <div className="section-title">
            <ScanLine size={18} color="#a5b4fc" />
            OCR Receipt Scanner & Anti-Fraud
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        {offlineMode && (
          <div className="alert-banner alert-warning">
            <WifiOff size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>Offline-First Edge Mode active — submission will be queued locally and synced when online.</div>
          </div>
        )}

        <label className="dropzone" style={{ display: 'block', marginBottom: 12 }}>
          <input
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => handleFileSelect(e.target.files?.[0])}
          />
          <Upload size={22} color="#a5b4fc" style={{ marginBottom: 6 }} />
          <div style={{ fontSize: 13.5, fontWeight: 700 }}>
            {scanning ? 'Running OCR + pHash + Fraud Checks...' : file ? file.name : 'Upload Recharge / Payment Screenshot'}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
            Checks: Tesseract OCR · 64-bit dHash · Metadata EXIF · UTR Format · Scraped Tariffs
          </div>
        </label>

        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase' }}>
            60-Second Live Stress Test Presets (Stall S-20)
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {STRESS_TEST_CASES.map((tc) => (
              <button
                key={tc.id}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => runStressTest(tc.text)}
                disabled={scanning}
              >
                {tc.label}
              </button>
            ))}
          </div>
        </div>

        {previewUrl && (
          <img
            src={previewUrl}
            alt="Receipt preview"
            style={{ width: '100%', maxHeight: 130, objectFit: 'contain', borderRadius: 10, background: '#050608', marginBottom: 12 }}
          />
        )}

        {fraudReport && (
          <div className={`alert-banner ${fraudReport.needsFinanceReview ? 'alert-danger' : 'alert-success'}`} style={{ flexDirection: 'column', gap: 5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                {fraudReport.needsFinanceReview ? <ShieldAlert size={15} /> : <CheckCircle2 size={15} />}
                Trust Score: {fraudReport.trustScore}/100
              </span>
              <span className={`badge ${fraudReport.needsFinanceReview ? 'badge-flagged' : 'badge-approved'}`}>
                {fraudReport.needsFinanceReview ? 'Needs Finance Review' : 'Auto-Verified'}
              </span>
            </div>
            {fraudReport.signals.map((sig, i) => (
              <div key={i} style={{ fontSize: 11.5 }}>• {sig.message}</div>
            ))}
          </div>
        )}

        {ocrInfo?.planVerification && (
          <div className={`alert-banner ${ocrInfo.planVerification.matched ? 'alert-success' : 'alert-warning'}`}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Web-Scraped Tariff Check:</strong> {ocrInfo.planVerification.message}
            </div>
          </div>
        )}

        {error && <div className="alert-banner alert-danger">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="grid-2">
            <div className="field">
              <label>Entry Type</label>
              <select className="select" value={form.entryType} onChange={(e) => setForm({ ...form, entryType: e.target.value })}>
                <option value="expense">Expense</option>
                <option value="income">Income / Reimbursement</option>
              </select>
            </div>
            <div className="field">
              <label>Category</label>
              <select className="select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="Telecom Recharge">Telecom Recharge</option>
                <option value="Broadband / Fiber">Broadband / Fiber</option>
                <option value="Roaming & Data">Roaming & Data</option>
                <option value="Client Reimbursement">Client Reimbursement</option>
                <option value="Service Revenue">Service Revenue</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label>Operator</label>
              <select className="select" value={form.operator} onChange={(e) => setForm({ ...form, operator: e.target.value })}>
                <option value="Jio">Jio</option>
                <option value="Airtel">Airtel</option>
                <option value="Vi">Vi</option>
                <option value="BSNL">BSNL</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="field">
              <label>Amount (₹)</label>
              <input className="input" type="number" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="719" />
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label>Mobile / Account Number</label>
              <input className="input" value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} placeholder="9876543210" />
            </div>
            <div className="field">
              <label>Date</label>
              <input className="input" type="date" value={form.txDate} onChange={(e) => setForm({ ...form, txDate: e.target.value })} required />
            </div>
          </div>

          <div className="field">
            <label>Transaction / UTR Reference ID</label>
            <input className="input" value={form.transactionRef} onChange={(e) => setForm({ ...form, transactionRef: e.target.value })} placeholder="UTR436198204511" />
          </div>

          <div className="field">
            <label>Notes</label>
            <input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="e.g. Monthly business SIM recharge" />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting || scanning}>
              {submitting ? 'Saving...' : offlineMode ? 'Queue Offline' : 'Submit Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
