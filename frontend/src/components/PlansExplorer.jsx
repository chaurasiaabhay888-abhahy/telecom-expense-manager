import React, { useEffect, useState } from 'react';
import { Globe, RefreshCw, CheckCircle2 } from 'lucide-react';
import { api } from '../api';

const OPERATORS = ['all', 'Jio', 'Airtel', 'Vi', 'BSNL'];

export default function PlansExplorer() {
  const [operator, setOperator] = useState('all');
  const [plans, setPlans] = useState([]);
  const [report, setReport] = useState([]);
  const [loading, setLoading] = useState(true);
  const [scraping, setScraping] = useState(false);

  async function loadPlans(op = operator) {
    setLoading(true);
    try {
      const res = await api.getPlans(op);
      setPlans(res.plans || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPlans(operator);
  }, [operator]);

  async function handleScrape() {
    setScraping(true);
    try {
      const res = await api.scrapePlans(operator);
      setPlans(res.plans || []);
      setReport(res.report || []);
    } finally {
      setScraping(false);
    }
  }

  return (
    <div>
      <div className="section-header">
        <div>
          <div className="section-title">
            <Globe size={17} color="#a5b4fc" />
            Live Web-Scraped Telecom Tariff Plans
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Scraped via Cheerio to automatically verify employee recharge screenshots against official operator tariffs.
          </div>
        </div>
        <button className="btn btn-primary btn-sm" onClick={handleScrape} disabled={scraping}>
          <RefreshCw size={14} className={scraping ? 'spin' : ''} />
          {scraping ? 'Scraping Web...' : 'Scrape Latest Plans'}
        </button>
      </div>

      <div className="filters-bar">
        {OPERATORS.map((op) => (
          <button
            key={op}
            className={`btn btn-sm ${operator === op ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setOperator(op)}
          >
            {op === 'all' ? 'All Operators' : op}
          </button>
        ))}
      </div>

      {report.length > 0 && (
        <div className="alert-banner alert-success" style={{ flexDirection: 'column', gap: 4 }}>
          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={15} /> Scrape Completed
          </div>
          <div style={{ fontSize: 11.5 }}>
            {report.map((r) => `${r.operator}: ${r.count} plans (${r.mode})`).join(' · ')}
          </div>
        </div>
      )}

      {loading ? (
        <div className="card">Loading plans...</div>
      ) : (
        <div className="insight-list">
          {plans.map((p, idx) => (
            <div key={`${p.operator}-${p.price}-${idx}`} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span className="badge badge-info">{p.operator}</span>
                <span style={{ fontSize: 20, fontWeight: 800, color: 'var(--gold)' }}>₹{p.price}</span>
              </div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{p.validity} · {p.data_benefit}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{p.description}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
