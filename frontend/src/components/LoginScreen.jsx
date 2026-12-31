import React, { useState } from 'react';
import { ShieldCheck, UserCheck, Smartphone, ArrowRight } from 'lucide-react';
import { api, setToken } from '../api';

export default function LoginScreen({ onSuccess }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState('Field Sales');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = mode === 'login'
        ? await api.login(email, password)
        : await api.register({ name, email, password, department, phone });
      setToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function quickLogin(demoEmail, demoPass) {
    setError('');
    setLoading(true);
    try {
      const res = await api.login(demoEmail, demoPass);
      setToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <div className="techfest-pill">
          <Smartphone size={13} />
          Krevo Techfest · Stall S-20 · TechcoderBit
        </div>
        <h1 className="auth-title">Business Expense & Income Manager</h1>
        <p className="auth-sub">
          Telecom Expense Manager (TEM) with OCR Screenshot Extraction, Duplicate Detection, Web-Scraped Plan Verification & AI Analytics.
        </p>

        {error && <div className="alert-banner alert-danger">{error}</div>}

        <form onSubmit={handleSubmit}>
          {mode === 'register' && (
            <>
              <div className="field">
                <label>Full Name</label>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rohan Singh" required />
              </div>
              <div className="grid-2">
                <div className="field">
                  <label>Department</label>
                  <input className="input" value={department} onChange={(e) => setDepartment(e.target.value)} />
                </div>
                <div className="field">
                  <label>Mobile Number</label>
                  <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9876543210" />
                </div>
              </div>
            </>
          )}

          <div className="field">
            <label>Work Email</label>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@techcoderbit.in" required />
          </div>

          <div className="field">
            <label>Password</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
          </div>

          <button className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Employee Account'}
            <ArrowRight size={15} />
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 12, fontSize: 12.5, color: 'var(--text-muted)' }}>
          {mode === 'login' ? (
            <>New employee? <button type="button" onClick={() => setMode('register')} style={{ background: 'none', border: 'none', color: '#a5b4fc', cursor: 'pointer', fontWeight: 600 }}>Register here</button></>
          ) : (
            <>Already registered? <button type="button" onClick={() => setMode('login')} style={{ background: 'none', border: 'none', color: '#a5b4fc', cursor: 'pointer', fontWeight: 600 }}>Sign in</button></>
          )}
        </div>

        <div className="demo-box">
          <div className="demo-box-title">1-Click Techfest Demo Accounts</div>
          <div className="demo-btns">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => quickLogin('admin@techcoderbit.in', 'admin123')} disabled={loading}>
              <ShieldCheck size={14} color="#eab308" /> Admin Portal
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => quickLogin('rahul@techcoderbit.in', 'emp123')} disabled={loading}>
              <UserCheck size={14} color="#10b981" /> Employee App
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
