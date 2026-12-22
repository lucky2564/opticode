import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, KeyRound, Save, Trash2 } from 'lucide-react';

export default function AdminPanel({ onConfigSaved }) {
  const [config, setConfig] = useState(null);
  const [usage, setUsage] = useState(null);
  const [apiKeyInputs, setApiKeyInputs] = useState({ openai: '', gemini: '', claude: '' });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAll = async () => {
    setError('');
    try {
      const [cfgRes, useRes] = await Promise.all([
        fetch('/api/admin/config'),
        fetch('/api/admin/usage'),
      ]);
      const cfgData = await cfgRes.json();
      const useData = await useRes.json();
      setConfig(cfgData);
      setUsage(useData);
    } catch {
      setError('Could not load admin configuration from backend.');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  if (!config) {
    return (
      <div className="card">
        {error ? <div className="error-banner">{error}</div> : <p>Loading admin panel...</p>}
      </div>
    );
  }

  const moveOrder = (index, direction) => {
    const next = [...config.executionOrder];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setConfig({ ...config, executionOrder: next });
  };

  const updateProvider = (id, patch) => {
    setConfig({
      ...config,
      providers: {
        ...config.providers,
        [id]: { ...config.providers[id], ...patch },
      },
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const payload = {
        primaryProvider: config.primaryProvider,
        fallbackProvider: config.fallbackProvider,
        executionOrder: config.executionOrder,
        costOptimization: config.costOptimization,
        simplePromptMaxChars: Number(config.simplePromptMaxChars),
        requestTimeoutMs: Number(config.requestTimeoutMs),
        maxRetries: Number(config.maxRetries),
        rateLimitPerMinute: Number(config.rateLimitPerMinute),
        providers: {},
      };
      for (const id of ['openai', 'gemini', 'claude']) {
        payload.providers[id] = {
          enabled: config.providers[id].enabled,
          model: config.providers[id].model,
          ...(apiKeyInputs[id].trim() ? { apiKey: apiKeyInputs[id].trim() } : {}),
        };
      }

      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');

      setConfig(data.config);
      setApiKeyInputs({ openai: '', gemini: '', claude: '' });
      setNotice('Configuration saved securely on backend. API keys are never sent to the browser.');
      onConfigSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async (id) => {
    setNotice('');
    setError('');
    const res = await fetch('/api/admin/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ providers: { [id]: { clearApiKey: true } } }),
    });
    const data = await res.json();
    if (res.ok) {
      setConfig(data.config);
      setNotice(`Cleared stored API key for ${config.providers[id].name}.`);
      onConfigSaved?.();
    }
  };

  const handleResetUsage = async () => {
    const res = await fetch('/api/admin/usage/reset', { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      setUsage(data.summary);
      setNotice('Usage logs cleared.');
    }
  };

  return (
    <div>
      {notice && (
        <div
          className="disclaimer-banner"
          style={{
            background: 'rgba(16, 185, 129, 0.12)',
            borderColor: 'rgba(16, 185, 129, 0.35)',
            color: '#a7f3d0',
          }}
        >
          {notice}
        </div>
      )}
      {error && <div className="error-banner">{error}</div>}

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Total Requests</div>
          <div className="stat-value">{usage?.totalRequests ?? 0}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Total Tokens</div>
          <div className="stat-value">{(usage?.totalTokens ?? 0).toLocaleString()}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Estimated Cost</div>
          <div className="stat-value">${(usage?.totalCostUsd ?? 0).toFixed(4)}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Active Providers</div>
          <div className="stat-value">
            {Object.values(config.providers).filter((p) => p.enabled && p.hasApiKey).length} / 3
          </div>
        </div>
      </div>

      <section className="card">
        <div className="controls-row">
          <div>
            <h3 style={{ margin: 0 }}>3-LLM Provider Configuration</h3>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              API keys are stored securely on the backend only and masked after saving.
            </p>
          </div>
          <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
            <Save size={15} />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>

        <div className="provider-grid">
          {['openai', 'gemini', 'claude'].map((id) => {
            const p = config.providers[id];
            return (
              <div key={id} className="provider-card">
                <div className="provider-head">
                  <div>
                    <strong>{p.name}</strong>{' '}
                    <span className="badge" style={{ marginLeft: 6 }}>
                      {p.roleLabel}
                    </span>
                  </div>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={p.enabled}
                      onChange={(e) => updateProvider(id, { enabled: e.target.checked })}
                    />
                    Enabled
                  </label>
                </div>

                <div className="provider-fields">
                  <div className="field">
                    <label>Model ID</label>
                    <input
                      className="text-input"
                      value={p.model}
                      onChange={(e) => updateProvider(id, { model: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>
                      <KeyRound size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      API Key ({p.hasApiKey ? `Saved: ${p.maskedApiKey}` : 'Not set'})
                    </label>
                    <input
                      className="text-input"
                      type="password"
                      placeholder={p.hasApiKey ? 'Enter new key to replace...' : 'Paste API key...'}
                      value={apiKeyInputs[id]}
                      onChange={(e) => setApiKeyInputs({ ...apiKeyInputs, [id]: e.target.value })}
                    />
                  </div>
                  <button
                    className="btn btn-danger btn-sm"
                    disabled={!p.hasApiKey}
                    onClick={() => handleClearKey(id)}
                  >
                    Clear Key
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="section-label">Orchestration & Cost Controls</div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div className="field">
            <label>Primary Model</label>
            <select
              className="text-input"
              value={config.primaryProvider}
              onChange={(e) => setConfig({ ...config, primaryProvider: e.target.value })}
            >
              <option value="openai">OpenAI (Generator)</option>
              <option value="gemini">Google Gemini (Reviewer)</option>
              <option value="claude">Anthropic Claude (Optimizer)</option>
            </select>
          </div>
          <div className="field">
            <label>Fallback Provider</label>
            <select
              className="text-input"
              value={config.fallbackProvider}
              onChange={(e) => setConfig({ ...config, fallbackProvider: e.target.value })}
            >
              <option value="">None</option>
              <option value="openai">OpenAI</option>
              <option value="gemini">Google Gemini</option>
              <option value="claude">Anthropic Claude</option>
            </select>
          </div>
          <div className="field">
            <label>Timeout (ms)</label>
            <input
              type="number"
              className="text-input"
              value={config.requestTimeoutMs}
              onChange={(e) => setConfig({ ...config, requestTimeoutMs: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Rate Limit (req/min)</label>
            <input
              type="number"
              className="text-input"
              value={config.rateLimitPerMinute}
              onChange={(e) => setConfig({ ...config, rateLimitPerMinute: e.target.value })}
            />
          </div>
        </div>

        <label className="checkbox-label" style={{ marginBottom: 14 }}>
          <input
            type="checkbox"
            checked={config.costOptimization}
            onChange={(e) => setConfig({ ...config, costOptimization: e.target.checked })}
          />
          Smart Cost Optimization: skip extra review/optimizer stages for simple prompts (≤{' '}
          <input
            type="number"
            className="text-input"
            style={{ width: 72, padding: '3px 7px', display: 'inline-block' }}
            value={config.simplePromptMaxChars}
            onChange={(e) => setConfig({ ...config, simplePromptMaxChars: e.target.value })}
          />{' '}
          chars)
        </label>

        <div className="section-label">Model Execution Order</div>
        <div className="order-list">
          {config.executionOrder.map((id, idx) => (
            <div key={id} className="order-item">
              <span>
                <strong>Stage {idx + 1}:</strong> {config.providers[id]?.name} —{' '}
                <span style={{ color: 'var(--text-muted)' }}>
                  {idx === 0 ? 'Generate' : idx === 1 ? 'Review' : 'Optimize & Explain'}
                </span>
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={idx === 0}
                  onClick={() => moveOrder(idx, -1)}
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={idx === config.executionOrder.length - 1}
                  onClick={() => moveOrder(idx, 1)}
                >
                  <ArrowDown size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="controls-row">
          <h3 style={{ margin: 0 }}>Recent Usage & Cost Logs</h3>
          <button className="btn btn-danger btn-sm" onClick={handleResetUsage}>
            <Trash2 size={14} />
            Clear Logs
          </button>
        </div>

        <div className="usage-table-wrap">
          <table className="usage-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Mode</th>
                <th>Language</th>
                <th>Prompt</th>
                <th>Tokens</th>
                <th>Cost</th>
                <th>Latency</th>
              </tr>
            </thead>
            <tbody>
              {(usage?.recentLogs || []).length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ color: 'var(--text-muted)', textAlign: 'center' }}>
                    No requests logged yet.
                  </td>
                </tr>
              ) : (
                usage.recentLogs.map((log) => (
                  <tr key={log.id}>
                    <td>{new Date(log.timestamp).toLocaleTimeString()}</td>
                    <td>{log.mode}</td>
                    <td>{log.programmingLanguage}</td>
                    <td style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {log.promptPreview}
                    </td>
                    <td>{log.totalTokens}</td>
                    <td>{log.demoMode ? 'Demo' : `$${Number(log.totalCostUsd || 0).toFixed(5)}`}</td>
                    <td>{log.latencyMs} ms</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
