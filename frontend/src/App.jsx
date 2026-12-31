import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard, Receipt, Globe, Users, LogOut, Plus, Smartphone,
  Monitor, Download, Check, X, AlertTriangle, Trash2, Sparkles,
  TrendingDown, TrendingUp, Wallet, ShieldAlert, Wifi, WifiOff, RefreshCw, FileSpreadsheet, Cpu
} from 'lucide-react';
import { api, getToken, setToken } from './api';
import { getOfflineQueue, syncOfflineQueue } from './offlineQueue';
import LoginScreen from './components/LoginScreen';
import { MonthlyBarChart, OperatorBreakdown } from './components/Charts';
import OcrScannerModal from './components/OcrScannerModal';
import PlansExplorer from './components/PlansExplorer';
import OnlineIntelTab from './components/OnlineIntelTab';

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState('dashboard');
  const [phonePreview, setPhonePreview] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [queuedCount, setQueuedCount] = useState(() => getOfflineQueue().length);
  const [scannerOpen, setScannerOpen] = useState(false);

  const [dashboard, setDashboard] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [filters, setFilters] = useState({ type: 'all', status: 'all', operator: 'all', search: '' });
  const [toast, setToast] = useState(null);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setBooting(false);
      return;
    }
    api.me()
      .then((res) => setUser(res.user))
      .catch(() => setToken(null))
      .finally(() => setBooting(false));
  }, []);

  async function refreshData() {
    if (!user) return;
    const [dashRes, txRes] = await Promise.all([
      api.getDashboard(),
      api.getTransactions(filters)
    ]);
    setDashboard(dashRes);
    setTransactions(txRes.transactions || []);
  }

  useEffect(() => {
    if (user) {
      refreshData().catch(console.error);
    }
  }, [user, filters.type, filters.status, filters.operator, filters.search]);

  function showToast(msg, kind = 'success') {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 4000);
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setDashboard(null);
    setTransactions([]);
  }

  async function handleStatusChange(id, status) {
    await api.updateStatus(id, status);
    showToast(`Transaction #${id} marked as ${status}`);
    refreshData();
  }

  async function handleDelete(id) {
    await api.deleteTransaction(id);
    showToast(`Transaction #${id} deleted`);
    refreshData();
  }

  async function handleExportCsv() {
    const csv = await api.exportCsv();
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tem-expenses-export.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleExportGstTally() {
    const csv = await api.exportGstTally();
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tem-gst-tally-export.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSyncOffline() {
    const res = await syncOfflineQueue((payload) => api.createTransaction(payload));
    setQueuedCount(res.remaining);
    showToast(`Synced ${res.synced} offline record(s). Remaining: ${res.remaining}`);
    refreshData();
  }

  async function handleBudgetUpdate(empId, currentBudget) {
    const next = window.prompt('Enter new monthly telecom budget (₹):', String(currentBudget));
    if (!next) return;
    const parsed = Number(next);
    if (Number.isNaN(parsed) || parsed < 0) return;
    await api.updateUserBudget(empId, parsed);
    showToast('Employee budget updated');
    refreshData();
  }

  if (booting) {
    return <div className="auth-wrapper">Loading TEM Workspace...</div>;
  }

  if (!user) {
    return <LoginScreen onSuccess={(u) => setUser(u)} />;
  }

  const isAdmin = user.role === 'admin';
  const summary = dashboard?.summary || {};

  return (
    <div className={`app-shell ${phonePreview ? 'phone-preview' : ''}`}>
      <div className="phone-frame">
        {/* Desktop Sidebar */}
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-name">
              <Smartphone size={18} color="#eab308" />
              TEM Manager
            </div>
            <div className="brand-sub">Telecom Expense Intelligence</div>
          </div>

          <button className={`nav-item ${tab === 'dashboard' ? 'active' : ''}`} onClick={() => setTab('dashboard')}>
            <LayoutDashboard size={17} /> Dashboard & AI
          </button>
          <button className={`nav-item ${tab === 'transactions' ? 'active' : ''}`} onClick={() => setTab('transactions')}>
            <Receipt size={17} /> Transactions
          </button>
          <button className={`nav-item ${tab === 'plans' ? 'active' : ''}`} onClick={() => setTab('plans')}>
            <Globe size={17} /> Scraped Plans
          </button>
          <button className={`nav-item ${tab === 'intel' ? 'active' : ''}`} onClick={() => setTab('intel')}>
            <Cpu size={17} /> Online Intel Tools
          </button>
          {isAdmin && (
            <button className={`nav-item ${tab === 'team' ? 'active' : ''}`} onClick={() => setTab('team')}>
              <Users size={17} /> Team Budgets
            </button>
          )}

          <div className="sidebar-footer">
            <div className="user-chip">
              <div className="avatar">{user.name.slice(0, 2).toUpperCase()}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.name}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'capitalize' }}>{user.role} · {user.department}</div>
              </div>
            </div>
            <button className="nav-item" style={{ width: '100%', color: '#fca5a5' }} onClick={handleLogout}>
              <LogOut size={16} /> Sign Out
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <div className="main-area">
          <header className="topbar">
            <div>
              <div className="topbar-title">
                {tab === 'dashboard' && (isAdmin ? 'Admin Command Center' : 'My Telecom Expenses')}
                {tab === 'transactions' && 'Expense & Income Ledger'}
                {tab === 'plans' && 'Web-Scraped Tariff Explorer'}
                {tab === 'intel' && 'Online Intel & Reconciliation Tools'}
                {tab === 'team' && 'Team Telecom Budgets'}
              </div>
            </div>
            <div className="topbar-actions">
              <button
                className={`btn btn-sm ${offlineMode ? 'btn-danger' : 'btn-secondary'}`}
                title="Toggle Offline-First Edge Mode"
                onClick={() => setOfflineMode((o) => !o)}
              >
                {offlineMode ? <WifiOff size={14} /> : <Wifi size={14} />}
                {offlineMode ? 'Offline' : 'Online'}
              </button>
              {queuedCount > 0 && !offlineMode && (
                <button className="btn btn-success btn-sm" onClick={handleSyncOffline}>
                  <RefreshCw size={13} /> Sync ({queuedCount})
                </button>
              )}
              <button
                className="btn btn-secondary btn-sm"
                title="Toggle Android Phone Preview"
                onClick={() => setPhonePreview((p) => !p)}
              >
                {phonePreview ? <Monitor size={15} /> : <Smartphone size={15} />}
                {!phonePreview ? 'Phone View' : 'Desktop'}
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => setScannerOpen(true)}>
                <Plus size={15} /> Scan Receipt
              </button>
              {phonePreview && (
                <button className="btn btn-secondary btn-sm" onClick={handleLogout} title="Sign Out">
                  <LogOut size={14} />
                </button>
              )}
            </div>
          </header>

          <main className="content">
            {toast && (
              <div className={`alert-banner ${toast.kind === 'danger' ? 'alert-danger' : 'alert-success'}`}>
                {toast.msg}
              </div>
            )}

            {tab === 'dashboard' && (
              <>
                <div className="kpi-grid">
                  <div className="card" style={{ marginBottom: 18 }}>
                  <div className="section-header">
                    <div className="section-title">
                      <ShieldAlert size={16} color="#10b981" />
                      Leakage & Savings + 50-Employee Fleet ROI
                    </div>
                    <span className="badge badge-approved">
                      Recoverable: ₹{(dashboard?.leakageSummary?.totalRecoverableLeakage || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="insight-list">
                    <div className="insight-card success">
                      <strong style={{ fontSize: 12.5 }}>Duplicate & Repeat Spend</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{((dashboard?.leakageSummary?.duplicateSavings || 0) + (dashboard?.leakageSummary?.repeatSpendLeakage || 0)).toLocaleString('en-IN')}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Blocked duplicates + overlapping 15-day recharges</div>
                    </div>
                    <div className="insight-card">
                      <strong style={{ fontSize: 12.5 }}>CUG Plan Right-Sizing</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{(dashboard?.leakageSummary?.cugConsolidationSavings || 0).toLocaleString('en-IN')}/mo
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>14% est. savings vs individual prepaid packs</div>
                    </div>
                    <div className="insight-card warning">
                      <strong style={{ fontSize: 12.5 }}>50-Employee Fleet Benchmark</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        {dashboard?.roiBenchmark?.leakageReductionPct || 18}% Leakage Cut
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Saves ₹{(dashboard?.roiBenchmark?.projectedSavingsPerMonth || 7650).toLocaleString('en-IN')}/mo & {dashboard?.roiBenchmark?.reconciliationHoursSaved || 18} hrs/mo audit time
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card">
                    <div className="kpi-label">
                      Total Expenses <TrendingDown size={15} color="#ef4444" />
                    </div>
                    <div className="kpi-value">₹{(summary.totalExpense || 0).toLocaleString('en-IN')}</div>
                    <div className="kpi-sub">{summary.pendingCount || 0} pending approval</div>
                  </div>

                  <div className="card" style={{ marginBottom: 18 }}>
                  <div className="section-header">
                    <div className="section-title">
                      <ShieldAlert size={16} color="#10b981" />
                      Leakage & Savings + 50-Employee Fleet ROI
                    </div>
                    <span className="badge badge-approved">
                      Recoverable: ₹{(dashboard?.leakageSummary?.totalRecoverableLeakage || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="insight-list">
                    <div className="insight-card success">
                      <strong style={{ fontSize: 12.5 }}>Duplicate & Repeat Spend</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{((dashboard?.leakageSummary?.duplicateSavings || 0) + (dashboard?.leakageSummary?.repeatSpendLeakage || 0)).toLocaleString('en-IN')}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Blocked duplicates + overlapping 15-day recharges</div>
                    </div>
                    <div className="insight-card">
                      <strong style={{ fontSize: 12.5 }}>CUG Plan Right-Sizing</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{(dashboard?.leakageSummary?.cugConsolidationSavings || 0).toLocaleString('en-IN')}/mo
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>14% est. savings vs individual prepaid packs</div>
                    </div>
                    <div className="insight-card warning">
                      <strong style={{ fontSize: 12.5 }}>50-Employee Fleet Benchmark</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        {dashboard?.roiBenchmark?.leakageReductionPct || 18}% Leakage Cut
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Saves ₹{(dashboard?.roiBenchmark?.projectedSavingsPerMonth || 7650).toLocaleString('en-IN')}/mo & {dashboard?.roiBenchmark?.reconciliationHoursSaved || 18} hrs/mo audit time
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card">
                    <div className="kpi-label">
                      Business Income <TrendingUp size={15} color="#10b981" />
                    </div>
                    <div className="kpi-value" style={{ color: 'var(--green)' }}>
                      ₹{(summary.totalIncome || 0).toLocaleString('en-IN')}
                    </div>
                    <div className="kpi-sub">Reimbursements & revenue</div>
                  </div>

                  <div className="card" style={{ marginBottom: 18 }}>
                  <div className="section-header">
                    <div className="section-title">
                      <ShieldAlert size={16} color="#10b981" />
                      Leakage & Savings + 50-Employee Fleet ROI
                    </div>
                    <span className="badge badge-approved">
                      Recoverable: ₹{(dashboard?.leakageSummary?.totalRecoverableLeakage || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="insight-list">
                    <div className="insight-card success">
                      <strong style={{ fontSize: 12.5 }}>Duplicate & Repeat Spend</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{((dashboard?.leakageSummary?.duplicateSavings || 0) + (dashboard?.leakageSummary?.repeatSpendLeakage || 0)).toLocaleString('en-IN')}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Blocked duplicates + overlapping 15-day recharges</div>
                    </div>
                    <div className="insight-card">
                      <strong style={{ fontSize: 12.5 }}>CUG Plan Right-Sizing</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{(dashboard?.leakageSummary?.cugConsolidationSavings || 0).toLocaleString('en-IN')}/mo
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>14% est. savings vs individual prepaid packs</div>
                    </div>
                    <div className="insight-card warning">
                      <strong style={{ fontSize: 12.5 }}>50-Employee Fleet Benchmark</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        {dashboard?.roiBenchmark?.leakageReductionPct || 18}% Leakage Cut
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Saves ₹{(dashboard?.roiBenchmark?.projectedSavingsPerMonth || 7650).toLocaleString('en-IN')}/mo & {dashboard?.roiBenchmark?.reconciliationHoursSaved || 18} hrs/mo audit time
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card">
                    <div className="kpi-label">
                      Net Balance <Wallet size={15} color="#a5b4fc" />
                    </div>
                    <div className="kpi-value">₹{(summary.netBalance || 0).toLocaleString('en-IN')}</div>
                    <div className="kpi-sub">{summary.totalRecords || 0} total records</div>
                  </div>

                  <div className="card" style={{ marginBottom: 18 }}>
                  <div className="section-header">
                    <div className="section-title">
                      <ShieldAlert size={16} color="#10b981" />
                      Leakage & Savings + 50-Employee Fleet ROI
                    </div>
                    <span className="badge badge-approved">
                      Recoverable: ₹{(dashboard?.leakageSummary?.totalRecoverableLeakage || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="insight-list">
                    <div className="insight-card success">
                      <strong style={{ fontSize: 12.5 }}>Duplicate & Repeat Spend</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{((dashboard?.leakageSummary?.duplicateSavings || 0) + (dashboard?.leakageSummary?.repeatSpendLeakage || 0)).toLocaleString('en-IN')}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Blocked duplicates + overlapping 15-day recharges</div>
                    </div>
                    <div className="insight-card">
                      <strong style={{ fontSize: 12.5 }}>CUG Plan Right-Sizing</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{(dashboard?.leakageSummary?.cugConsolidationSavings || 0).toLocaleString('en-IN')}/mo
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>14% est. savings vs individual prepaid packs</div>
                    </div>
                    <div className="insight-card warning">
                      <strong style={{ fontSize: 12.5 }}>50-Employee Fleet Benchmark</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        {dashboard?.roiBenchmark?.leakageReductionPct || 18}% Leakage Cut
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Saves ₹{(dashboard?.roiBenchmark?.projectedSavingsPerMonth || 7650).toLocaleString('en-IN')}/mo & {dashboard?.roiBenchmark?.reconciliationHoursSaved || 18} hrs/mo audit time
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card">
                    <div className="kpi-label">
                      Duplicates Blocked <ShieldAlert size={15} color="#eab308" />
                    </div>
                    <div className="kpi-value" style={{ color: 'var(--gold)' }}>
                      ₹{(summary.duplicateSavings || 0).toLocaleString('en-IN')}
                    </div>
                    <div className="kpi-sub">{summary.flaggedDuplicatesCount || 0} flagged submissions</div>
                  </div>
                </div>

                <div className="two-col">
                  <div className="card" style={{ marginBottom: 18 }}>
                  <div className="section-header">
                    <div className="section-title">
                      <ShieldAlert size={16} color="#10b981" />
                      Leakage & Savings + 50-Employee Fleet ROI
                    </div>
                    <span className="badge badge-approved">
                      Recoverable: ₹{(dashboard?.leakageSummary?.totalRecoverableLeakage || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="insight-list">
                    <div className="insight-card success">
                      <strong style={{ fontSize: 12.5 }}>Duplicate & Repeat Spend</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{((dashboard?.leakageSummary?.duplicateSavings || 0) + (dashboard?.leakageSummary?.repeatSpendLeakage || 0)).toLocaleString('en-IN')}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Blocked duplicates + overlapping 15-day recharges</div>
                    </div>
                    <div className="insight-card">
                      <strong style={{ fontSize: 12.5 }}>CUG Plan Right-Sizing</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{(dashboard?.leakageSummary?.cugConsolidationSavings || 0).toLocaleString('en-IN')}/mo
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>14% est. savings vs individual prepaid packs</div>
                    </div>
                    <div className="insight-card warning">
                      <strong style={{ fontSize: 12.5 }}>50-Employee Fleet Benchmark</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        {dashboard?.roiBenchmark?.leakageReductionPct || 18}% Leakage Cut
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Saves ₹{(dashboard?.roiBenchmark?.projectedSavingsPerMonth || 7650).toLocaleString('en-IN')}/mo & {dashboard?.roiBenchmark?.reconciliationHoursSaved || 18} hrs/mo audit time
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card">
                    <div className="section-header">
                      <div className="section-title">Monthly Expense vs Income</div>
                    </div>
                    <MonthlyBarChart data={dashboard?.monthlyTrend || []} />
                  </div>

                  <div className="card" style={{ marginBottom: 18 }}>
                  <div className="section-header">
                    <div className="section-title">
                      <ShieldAlert size={16} color="#10b981" />
                      Leakage & Savings + 50-Employee Fleet ROI
                    </div>
                    <span className="badge badge-approved">
                      Recoverable: ₹{(dashboard?.leakageSummary?.totalRecoverableLeakage || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="insight-list">
                    <div className="insight-card success">
                      <strong style={{ fontSize: 12.5 }}>Duplicate & Repeat Spend</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{((dashboard?.leakageSummary?.duplicateSavings || 0) + (dashboard?.leakageSummary?.repeatSpendLeakage || 0)).toLocaleString('en-IN')}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Blocked duplicates + overlapping 15-day recharges</div>
                    </div>
                    <div className="insight-card">
                      <strong style={{ fontSize: 12.5 }}>CUG Plan Right-Sizing</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{(dashboard?.leakageSummary?.cugConsolidationSavings || 0).toLocaleString('en-IN')}/mo
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>14% est. savings vs individual prepaid packs</div>
                    </div>
                    <div className="insight-card warning">
                      <strong style={{ fontSize: 12.5 }}>50-Employee Fleet Benchmark</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        {dashboard?.roiBenchmark?.leakageReductionPct || 18}% Leakage Cut
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Saves ₹{(dashboard?.roiBenchmark?.projectedSavingsPerMonth || 7650).toLocaleString('en-IN')}/mo & {dashboard?.roiBenchmark?.reconciliationHoursSaved || 18} hrs/mo audit time
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card">
                    <div className="section-header">
                      <div className="section-title">Operator Spend Breakdown</div>
                    </div>
                    <OperatorBreakdown data={dashboard?.operatorBreakdown || []} />
                  </div>
                </div>

                <div className="card" style={{ marginBottom: 18 }}>
                  <div className="section-header">
                    <div className="section-title">
                      <ShieldAlert size={16} color="#10b981" />
                      Leakage & Savings + 50-Employee Fleet ROI
                    </div>
                    <span className="badge badge-approved">
                      Recoverable: ₹{(dashboard?.leakageSummary?.totalRecoverableLeakage || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="insight-list">
                    <div className="insight-card success">
                      <strong style={{ fontSize: 12.5 }}>Duplicate & Repeat Spend</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{((dashboard?.leakageSummary?.duplicateSavings || 0) + (dashboard?.leakageSummary?.repeatSpendLeakage || 0)).toLocaleString('en-IN')}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Blocked duplicates + overlapping 15-day recharges</div>
                    </div>
                    <div className="insight-card">
                      <strong style={{ fontSize: 12.5 }}>CUG Plan Right-Sizing</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        ₹{(dashboard?.leakageSummary?.cugConsolidationSavings || 0).toLocaleString('en-IN')}/mo
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>14% est. savings vs individual prepaid packs</div>
                    </div>
                    <div className="insight-card warning">
                      <strong style={{ fontSize: 12.5 }}>50-Employee Fleet Benchmark</strong>
                      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
                        {dashboard?.roiBenchmark?.leakageReductionPct || 18}% Leakage Cut
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Saves ₹{(dashboard?.roiBenchmark?.projectedSavingsPerMonth || 7650).toLocaleString('en-IN')}/mo & {dashboard?.roiBenchmark?.reconciliationHoursSaved || 18} hrs/mo audit time
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card">
                  <div className="section-header">
                    <div className="section-title">
                      <Sparkles size={16} color="#eab308" />
                      AI Expense Analytics & Insights
                    </div>
                  </div>
                  <div className="insight-list">
                    {(dashboard?.aiInsights || []).map((ins) => (
                      <div key={ins.id} className={`insight-card ${ins.severity}`}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                          <strong style={{ fontSize: 13 }}>{ins.title}</strong>
                          <span className="badge badge-gold">{ins.metric}</span>
                        </div>
                        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ins.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {tab === 'transactions' && (
              <>
                <div className="filters-bar">
                  <input
                    className="input"
                    style={{ maxWidth: 220 }}
                    placeholder="Search UTR, phone, employee..."
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                  />
                  <select className="select" style={{ maxWidth: 130 }} value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })}>
                    <option value="all">All Types</option>
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                  <select className="select" style={{ maxWidth: 150 }} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
                    <option value="all">All Status</option>
                    <option value="approved">Approved</option>
                    <option value="pending_manager">Manager Review</option>
                    <option value="pending_finance">Finance Review</option>
                    <option value="flagged">Flagged (Fraud/Dup)</option>
                    <option value="rejected">Rejected</option>
                  </select>
                  <select className="select" style={{ maxWidth: 130 }} value={filters.operator} onChange={(e) => setFilters({ ...filters, operator: e.target.value })}>
                    <option value="all">All Operators</option>
                    <option value="Jio">Jio</option>
                    <option value="Airtel">Airtel</option>
                    <option value="Vi">Vi</option>
                    <option value="BSNL">BSNL</option>
                    <option value="Other">Other</option>
                  </select>
                  {isAdmin && (
                    <>
                      <button className="btn btn-secondary btn-sm" onClick={handleExportCsv}>
                        <Download size={14} /> CSV
                      </button>
                      <button className="btn btn-primary btn-sm" onClick={handleExportGstTally}>
                        <FileSpreadsheet size={14} /> GST / Tally Export
                      </button>
                    </>
                  )}
                </div>

                <div className="tx-list">
                  {transactions.length === 0 ? (
                    <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                      No transactions match your filters.
                    </div>
                  ) : (
                    transactions.map((tx) => (
                      <div key={tx.id} className={`tx-item ${tx.is_duplicate ? 'duplicate-row' : ''}`}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 14 }}>
                              {tx.entry_type === 'income' ? '+' : '-'}₹{Number(tx.amount).toLocaleString('en-IN')}
                            </strong>
                            <span className="badge badge-info">{tx.operator}</span>
                            <span className={`badge badge-${tx.status === 'pending_manager' || tx.status === 'pending_finance' ? 'pending' : tx.status}`}>
                              {tx.status.replace('_', ' ')}
                            </span>
                            <span className={`badge ${(tx.trust_score ?? 100) < 70 ? 'badge-flagged' : 'badge-approved'}`}>
                              Trust {tx.trust_score ?? 100}%
                            </span>
                            {tx.is_duplicate === 1 && (
                              <span className="badge badge-flagged">
                                <AlertTriangle size={11} /> Duplicate
                              </span>
                            )}
                          </div>
                          <div className="tx-meta">
                            <span>{tx.category}</span>
                            <span>· {tx.user_name}</span>
                            {tx.phone_number && <span>· {tx.phone_number}</span>}
                            {tx.transaction_ref && <span>· Ref: {tx.transaction_ref}</span>}
                            <span>· {tx.tx_date}</span>
                          </div>
                          {tx.duplicate_reason && (
                            <div style={{ fontSize: 11.5, color: '#fca5a5', marginTop: 4 }}>
                              {tx.duplicate_reason}
                            </div>
                          )}
                          {tx.notes && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>{tx.notes}</div>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          {isAdmin && tx.status === 'pending_manager' && (
                            <button className="btn btn-secondary btn-sm" onClick={() => handleStatusChange(tx.id, 'pending_finance')} title="Forward to Finance">
                              To Finance
                            </button>
                          )}
                          {isAdmin && tx.status !== 'approved' && (
                            <button className="btn btn-success btn-sm" onClick={() => handleStatusChange(tx.id, 'approved')} title="Approve">
                              <Check size={14} />
                            </button>
                          )}
                          {isAdmin && tx.status !== 'rejected' && (
                            <button className="btn btn-danger btn-sm" onClick={() => handleStatusChange(tx.id, 'rejected')} title="Reject">
                              <X size={14} />
                            </button>
                          )}
                          {(isAdmin || tx.user_id === user.id) && (
                            <button className="btn btn-secondary btn-sm" onClick={() => handleDelete(tx.id)} title="Delete">
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {tab === 'plans' && <PlansExplorer />}

            {tab === 'intel' && (
              <OnlineIntelTab
                isAdmin={isAdmin}
                onImported={() => {
                  showToast('Bill auto-imported for Finance Review');
                  refreshData();
                }}
              />
            )}

            {tab === 'team' && isAdmin && (
              <div className="insight-list">
                {(dashboard?.employeeSpend || []).map((emp) => (
                  <div key={emp.id} className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{emp.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{emp.department}</div>
                      </div>
                      <button className="btn btn-secondary btn-sm" onClick={() => handleBudgetUpdate(emp.id, emp.monthlyBudget)}>
                        Edit Budget
                      </button>
                    </div>
                    <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                      <span>This Month: <strong>₹{emp.monthSpent.toLocaleString('en-IN')}</strong></span>
                      <span>Budget: <strong>₹{emp.monthlyBudget.toLocaleString('en-IN')}</strong></span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${Math.min(100, emp.utilizationPct)}%`,
                          background: emp.utilizationPct >= 85 ? '#ef4444' : '#6366f1'
                        }}
                      />
                    </div>
                    <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                      <span>{emp.utilizationPct}% utilized</span>
                      <span>{emp.duplicateCount} duplicate(s) caught</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </main>
        </div>

        {/* Mobile Bottom Nav */}
        <nav className="bottom-nav">
          <button className={`bottom-nav-btn ${tab === 'dashboard' ? 'active' : ''}`} onClick={() => setTab('dashboard')}>
            <LayoutDashboard size={18} />
            Home
          </button>
          <button className={`bottom-nav-btn ${tab === 'transactions' ? 'active' : ''}`} onClick={() => setTab('transactions')}>
            <Receipt size={18} />
            Records
          </button>
          <button className="bottom-scan-btn" onClick={() => setScannerOpen(true)} title="Scan Receipt">
            <Plus size={22} />
          </button>
          <button className={`bottom-nav-btn ${tab === 'plans' ? 'active' : ''}`} onClick={() => setTab('plans')}>
            <Globe size={18} />
            Plans
          </button>
          {isAdmin && (
            <button className={`bottom-nav-btn ${tab === 'team' ? 'active' : ''}`} onClick={() => setTab('team')}>
              <Users size={18} />
              Team
            </button>
          )}
        </nav>
      </div>

      {scannerOpen && (
        <OcrScannerModal
          offlineMode={offlineMode}
          onClose={() => setScannerOpen(false)}
          onCreated={(res) => {
            setScannerOpen(false);
            if (res.offlineQueued) {
              setQueuedCount(getOfflineQueue().length);
              showToast('Saved to Offline Edge Queue — sync when online');
              return;
            }
            if (res.fraudReport?.needsFinanceReview) {
              showToast(`Flagged for Finance Review (Trust ${res.fraudReport.trustScore}/100)`, 'danger');
            } else {
              showToast('Transaction recorded & verified');
            }
            refreshData();
          }}
        />
      )}
    </div>
  );
}
