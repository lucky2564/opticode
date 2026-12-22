import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bug,
  Loader2,
  Send,
  Upload,
  Wand2,
} from 'lucide-react';
import Header from './components/Header.jsx';
import CodeResult from './components/CodeResult.jsx';
import AdminPanel from './components/AdminPanel.jsx';
import HistoryPanel from './components/HistoryPanel.jsx';
import { LANGUAGES, MODES, RESPONSE_LANGUAGES } from './constants.js';

const HISTORY_KEY = 'ai-code-writer-history-v1';

const MODE_ICON = {
  generate: Wand2,
  fix: Bug,
  explain: BookOpen,
};

export default function App() {
  const [activeTab, setActiveTab] = useState('workspace');
  const [mode, setMode] = useState('generate');
  const [language, setLanguage] = useState('Auto');
  const [responseLanguage, setResponseLanguage] = useState('Auto');
  const [prompt, setPrompt] = useState('simple sum of two no. in python');
  const [errorMessage, setErrorMessage] = useState('');
  const [forceFullPipeline, setForceFullPipeline] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState(0);
  const [error, setError] = useState('');
  const [response, setResponse] = useState(null);
  const [health, setHealth] = useState(null);
  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const fileInputRef = useRef(null);
  const activeModeMeta = MODES.find((m) => m.id === mode) || MODES[0];

  const fetchHealth = async () => {
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      setHealth(data);
    } catch {
      setHealth(null);
    }
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  useEffect(() => {
    if (!loading) {
      setLoadingStage(0);
      return;
    }
    setLoadingStage(1);
    const t1 = setTimeout(() => setLoadingStage(2), 1400);
    const t2 = setTimeout(() => setLoadingStage(3), 2900);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [loading]);

  const persistHistory = (next) => {
    setHistory(next);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next.slice(0, 25)));
    } catch {
      // Ignore storage quota issues
    }
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!prompt.trim()) {
      setError('Please enter a coding prompt or paste code first.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          prompt,
          errorMessage,
          language,
          responseLanguage,
          forceFullPipeline,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Request failed.');
      }
      setResponse(data);
      persistHistory([{ id: Date.now(), response: data }, ...history].slice(0, 25));
    } catch (err) {
      setError(err.message || 'Could not reach the backend API.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPrompt(String(reader.result || ''));
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  return (
    <div className="app-shell">
      <Header activeTab={activeTab} onChangeTab={setActiveTab} health={health} />

      {activeTab === 'workspace' && (
        <>
          <section className="hero">
            <h2>Try your AI Coding Assistant</h2>
            <p>
              Generate clean code, fix errors, or understand complex snippets in English, Hindi, or
              Hinglish — powered by OpenAI, Google Gemini, and Anthropic Claude.
            </p>
          </section>

          <div className="mode-cards">
            {MODES.map((m) => {
              const Icon = MODE_ICON[m.id];
              return (
                <button
                  key={m.id}
                  type="button"
                  className={`mode-card ${mode === m.id ? 'active' : ''}`}
                  onClick={() => setMode(m.id)}
                >
                  <div className="mode-card-icon">
                    <Icon size={21} />
                  </div>
                  <div>
                    <div className="mode-card-title">{m.shortLabel}</div>
                    <div className="mode-card-sub">{m.subtitle}</div>
                  </div>
                </button>
              );
            })}
          </div>

          <form className="card" onSubmit={handleSubmit}>
            <div className="section-label">Select Mode</div>
            <div className="controls-row">
              <div className="mode-pills">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`mode-pill ${mode === m.id ? 'active' : ''}`}
                    onClick={() => setMode(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="select-group">
                <label className="select-wrap">
                  <span>Language</span>
                  <select value={language} onChange={(e) => setLanguage(e.target.value)}>
                    {LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="select-wrap">
                  <span>Explanation</span>
                  <select
                    value={responseLanguage}
                    onChange={(e) => setResponseLanguage(e.target.value)}
                  >
                    {RESPONSE_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <textarea
              className={`textarea ${mode !== 'generate' ? 'code-font' : ''}`}
              placeholder={activeModeMeta.placeholder}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />

            {mode === 'fix' && (
              <div className="extra-field">
                <input
                  className="text-input"
                  placeholder="Optional: Paste your error message or stack trace here..."
                  value={errorMessage}
                  onChange={(e) => setErrorMessage(e.target.value)}
                />
              </div>
            )}

            <div className="examples-row">
              <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Examples:</span>
              {activeModeMeta.examples.map((ex, i) => (
                <button
                  key={i}
                  type="button"
                  className="example-chip"
                  onClick={() => setPrompt(ex)}
                  title={ex}
                >
                  {ex.replace(/\n/g, ' ')}
                </button>
              ))}
              {mode !== 'generate' && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".py,.js,.ts,.tsx,.jsx,.java,.c,.cpp,.cs,.php,.html,.css,.sql,.kt,.swift,.go,.rs,.rb,.dart,.txt"
                    style={{ display: 'none' }}
                    onChange={handleFileUpload}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={13} />
                    Upload Code File
                  </button>
                </>
              )}
            </div>

            <div className="submit-row">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={forceFullPipeline}
                  onChange={(e) => setForceFullPipeline(e.target.checked)}
                />
                Force all enabled LLM stages (skip cost optimization)
              </label>

              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? <Loader2 size={16} className="spin" /> : <Send size={16} />}
                {loading ? 'Processing with AI...' : 'Submit to AI'}
              </button>
            </div>

            {loading && (
              <div className="pipeline-box">
                <div className={`pipeline-step ${loadingStage >= 1 ? 'running' : ''}`}>
                  <Loader2 size={15} className={loadingStage === 1 ? 'spin' : ''} color="#22d3ee" />
                  <div>
                    <div style={{ fontWeight: 600 }}>Stage 1 · OpenAI</div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                      Generating / analyzing code
                    </div>
                  </div>
                </div>
                <div className={`pipeline-step ${loadingStage >= 2 ? 'running' : ''}`}>
                  <Loader2 size={15} className={loadingStage === 2 ? 'spin' : ''} color="#6366f1" />
                  <div>
                    <div style={{ fontWeight: 600 }}>Stage 2 · Google Gemini</div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                      Reviewing for errors & edge cases
                    </div>
                  </div>
                </div>
                <div className={`pipeline-step ${loadingStage >= 3 ? 'running' : ''}`}>
                  <Loader2 size={15} className={loadingStage === 3 ? 'spin' : ''} color="#10b981" />
                  <div>
                    <div style={{ fontWeight: 600 }}>Stage 3 · Anthropic Claude</div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                      Optimizing & explaining clearly
                    </div>
                  </div>
                </div>
              </div>
            )}
          </form>

          {error && (
            <div className="error-banner">
              <AlertCircle size={17} />
              <span>{error}</span>
            </div>
          )}

          <CodeResult response={response} onRegenerate={() => handleSubmit()} loading={loading} />
        </>
      )}

      {activeTab === 'admin' && <AdminPanel onConfigSaved={fetchHealth} />}

      {activeTab === 'history' && (
        <HistoryPanel
          items={history}
          onRestore={(saved) => {
            setResponse(saved);
            setMode(saved.mode || 'generate');
            setPrompt(saved.originalPrompt || '');
            setActiveTab('workspace');
          }}
          onClear={() => persistHistory([])}
        />
      )}
    </div>
  );
}
