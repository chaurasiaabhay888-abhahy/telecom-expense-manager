import React from 'react';

export function MonthlyBarChart({ data = [] }) {
  if (!data.length) {
    return <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>No monthly data yet.</p>;
  }
  const maxVal = Math.max(100, ...data.flatMap((d) => [d.expense, d.income]));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 14, fontSize: 11.5, color: 'var(--text-muted)' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: '#ef4444' }} /> Expenses
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: '#10b981' }} /> Income
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, height: 150, paddingTop: 10 }}>
        {data.map((item) => {
          const expH = Math.max(6, Math.round((item.expense / maxVal) * 115));
          const incH = Math.max(6, Math.round((item.income / maxVal) * 115));
          return (
            <div key={item.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 5, height: 120 }}>
                <div
                  title={`Expense: ₹${item.expense}`}
                  style={{ width: 18, height: expH, background: '#ef4444', borderRadius: '5px 5px 0 0' }}
                />
                <div
                  title={`Income: ₹${item.income}`}
                  style={{ width: 18, height: incH, background: '#10b981', borderRadius: '5px 5px 0 0' }}
                />
              </div>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>{item.month}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const OP_COLORS = {
  Jio: '#3b82f6',
  Airtel: '#ef4444',
  Vi: '#eab308',
  BSNL: '#10b981',
  Other: '#8b5cf6'
};

export function OperatorBreakdown({ data = [] }) {
  if (!data.length) {
    return <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>No telecom operator expenses recorded.</p>;
  }
  const total = data.reduce((s, d) => s + d.amount, 0) || 1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
      {data.map((row) => {
        const pct = Math.round((row.amount / total) * 100);
        const color = OP_COLORS[row.operator] || '#6366f1';
        return (
          <div key={row.operator}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 600 }}>
              <span>{row.operator}</span>
              <span>₹{row.amount.toLocaleString('en-IN')} ({pct}%)</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pct}%`, background: color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
