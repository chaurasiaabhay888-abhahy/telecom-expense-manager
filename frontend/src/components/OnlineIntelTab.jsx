import React, { useState } from 'react';
import { PhoneCall, Building2, Landmark, Mail, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../api';

const SAMPLE_BANK_CSV = `UTR,Amount,Date
UTR436198204511,719,2026-12-05
AIR202612088821,599,2026-12-08
JIOFIB99201844,1178,2026-12-10`;

const SAMPLE_EMAIL_BILL = `From: billing@jio.com
Subject: JioFiber Business Monthly Invoice
Account: 9988776655
GSTIN: 27AABCR1718E1Z5
Total Amount Paid: ₹1178.00
Txn ID: JIOFIB2026129901
Date: 2026-12-30`;

export default function OnlineIntelTab({ isAdmin, onImported }) {
  const [phone, setPhone] = useState('9415011223');
  const [phoneRes, setPhoneRes] = useState(null);

  const [gstin, setGstin] = useState('27AABCR1718E1Z5');
  const [gstinRes, setGstinRes] = useState(null);

  const [bankCsv, setBankCsv] = useState(SAMPLE_BANK_CSV);
  const [bankRes, setBankRes] = useState(null);

  const [emailText, setEmailText] = useState(SAMPLE_EMAIL_BILL);
  const [emailRes, setEmailRes] = useState(null);

  async function runPhoneLookup(e) {
    e.preventDefault();
    setPhoneRes(await api.phoneLookup(phone));
  }

  async function runGstinVerify(e) {
    e.preventDefault();
    setGstinRes(await api.verifyGstin(gstin));
  }

  async function runBankCheck(e) {
    e.preventDefault();
    setBankRes(await api.utrCrosscheck(bankCsv));
  }

  async function runEmailImport(e) {
    e.preventDefault();
    try {
      const res = await api.importEmailBill(emailText);
      setEmailRes(res);
      if (onImported) onImported();
    } catch (err) {
      setEmailRes({ imported: false, error: err.message });
    }
  }

  return (
    <div className="insight-list">
      {/* 1. Mobile Operator & Circle Lookup */}
      <div className="card">
        <div className="section-title" style={{ marginBottom: 10 }}>
          <PhoneCall size={16} color="#a5b4fc" />
          Mobile Operator & Circle Lookup
        </div>
        <form onSubmit={runPhoneLookup}>
          <div className="field">
            <label>10-Digit Mobile Number</label>
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9415011223" />
          </div>
          <button className="btn btn-primary btn-sm" type="submit">Detect Operator & Circle</button>
        </form>
        {phoneRes && (
          <div className={`alert-banner ${phoneRes.valid ? 'alert-success' : 'alert-danger'}`} style={{ marginTop: 10, marginBottom: 0 }}>
            {phoneRes.valid
              ? `${phoneRes.operator} · ${phoneRes.circle} (${phoneRes.source})`
              : phoneRes.error}
          </div>
        )}
      </div>

      {/* 2. Vendor GSTIN Verification */}
      <div className="card">
        <div className="section-title" style={{ marginBottom: 10 }}>
          <Building2 size={16} color="#eab308" />
          Vendor GSTIN Verification (ITC)
        </div>
        <form onSubmit={runGstinVerify}>
          <div className="field">
            <label>15-Character GSTIN</label>
            <input className="input" value={gstin} onChange={(e) => setGstin(e.target.value)} placeholder="27AABCR1718E1Z5" />
          </div>
          <button className="btn btn-primary btn-sm" type="submit">Verify GSTIN</button>
        </form>
        {gstinRes && (
          <div className={`alert-banner ${gstinRes.valid ? 'alert-success' : 'alert-danger'}`} style={{ marginTop: 10, marginBottom: 0 }}>
            {gstinRes.valid
              ? `${gstinRes.legalName} · ${gstinRes.stateName} (ITC Eligible)`
              : gstinRes.error}
          </div>
        )}
      </div>

      {/* 3. Email / Forwarded Bill Auto-Importer */}
      <div className="card">
        <div className="section-title" style={{ marginBottom: 10 }}>
          <Mail size={16} color="#10b981" />
          Email / Invoice Bill Auto-Importer
        </div>
        <form onSubmit={runEmailImport}>
          <div className="field">
            <label>Forwarded Telecom Bill Email / Text</label>
            <textarea className="input" rows={5} value={emailText} onChange={(e) => setEmailText(e.target.value)} />
          </div>
          <button className="btn btn-primary btn-sm" type="submit">Parse & Import Bill</button>
        </form>
        {emailRes && (
          <div className={`alert-banner ${emailRes.imported ? 'alert-success' : 'alert-danger'}`} style={{ marginTop: 10, marginBottom: 0 }}>
            {emailRes.imported
              ? `Imported #${emailRes.transaction.id} (₹${emailRes.transaction.amount} ${emailRes.transaction.operator}) for Finance Review`
              : emailRes.error}
          </div>
        )}
      </div>

      {/* 4. Bank / UPI Statement UTR Cross-Check */}
      {isAdmin && (
        <div className="card">
          <div className="section-title" style={{ marginBottom: 10 }}>
            <Landmark size={16} color="#a5b4fc" />
            Bank / UPI Statement UTR Cross-Check
          </div>
          <form onSubmit={runBankCheck}>
            <div className="field">
              <label>Bank Statement CSV (UTR, Amount, Date)</label>
              <textarea className="input" rows={5} value={bankCsv} onChange={(e) => setBankCsv(e.target.value)} />
            </div>
            <button className="btn btn-primary btn-sm" type="submit">Reconcile UTRs</button>
          </form>
          {bankRes && (
            <div className="alert-banner alert-success" style={{ marginTop: 10, marginBottom: 0, flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                <CheckCircle2 size={14} /> Matched {bankRes.matched.length} UTR(s) against bank statement
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
                <AlertTriangle size={13} color="#f59e0b" /> {bankRes.unmatchedInDb.length} DB record(s) not found in this statement
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
