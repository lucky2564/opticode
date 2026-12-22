import React from 'react';
import { ArrowUpRight, Trash2 } from 'lucide-react';

export default function HistoryPanel({ items, onRestore, onClear }) {
  return (
    <section className="card">
      <div className="controls-row">
        <div>
          <h3 style={{ margin: 0 }}>Prompt History</h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.83rem', color: 'var(--text-muted)' }}>
            Stored locally in your browser so you can reopen previous results anytime.
          </p>
        </div>
        {items.length > 0 && (
          <button className="btn btn-danger btn-sm" onClick={onClear}>
            <Trash2 size={14} />
            Clear History
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          No history yet. Submit a prompt in the Workspace to save it here.
        </p>
      ) : (
        items.map((item) => (
          <div key={item.id} className="history-item">
            <div style={{ minWidth: 0 }}>
              <div className="badges" style={{ marginBottom: 6 }}>
                <span className="badge lang">{item.response?.result?.programmingLanguage || 'Code'}</span>
                <span className="badge">{item.response?.mode}</span>
                {item.response?.demoMode && <span className="badge warn">Demo</span>}
              </div>
              <div
                style={{
                  fontSize: '0.88rem',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: 680,
                }}
              >
                {item.response?.originalPrompt}
              </div>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => onRestore(item.response)}>
              Open
              <ArrowUpRight size={14} />
            </button>
          </div>
        ))
      )}
    </section>
  );
}
