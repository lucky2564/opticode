import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
  SkipForward,
  XCircle,
} from 'lucide-react';
import { getExtensionForLanguage } from '../constants.js';

function Section({ title, content }) {
  if (!content) return null;
  return (
    <div className="result-section">
      <h4>{title}</h4>
      <p className="result-text">{content}</p>
    </div>
  );
}

export default function CodeResult({ response, onRegenerate, loading }) {
  const [copied, setCopied] = useState(false);
  if (!response) return null;

  const { mode, originalPrompt, demoMode, costOptimized, disclaimer, totalLatencyMs, totalTokens, totalCostUsd, steps = [], result = {} } = response;
  const language = result.programmingLanguage || 'Python';
  const code = result.code || '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleDownload = () => {
    const ext = getExtensionForLanguage(language);
    const filename = `ai-code-${mode}.${ext}`;
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="card">
      <div className="result-meta">
        <div className="badges">
          <span className="badge lang">{language}</span>
          <span className="badge">
            Mode: {mode === 'generate' ? 'Generate Code' : mode === 'fix' ? 'Fix Code' : 'Explain Code'}
          </span>
          {demoMode ? (
            <span className="badge warn">Demo Mode</span>
          ) : (
            <span className="badge">{totalLatencyMs} ms</span>
          )}
          {!demoMode && <span className="badge">{totalTokens.toLocaleString()} tokens</span>}
          {!demoMode && <span className="badge">${Number(totalCostUsd || 0).toFixed(5)}</span>}
          {costOptimized && <span className="badge">Cost Optimized</span>}
        </div>

        <button className="btn btn-secondary btn-sm" onClick={onRegenerate} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          Regenerate Code
        </button>
      </div>

      {disclaimer && (
        <div className="disclaimer-banner">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{disclaimer}</span>
        </div>
      )}

      <Section title="Original Prompt" content={originalPrompt} />

      {mode === 'generate' && (
        <>
          <Section title="Understanding" content={result.understanding} />
          <div className="code-wrapper">
            <div className="code-header">
              <span>Generated Code ({language})</span>
              <div className="code-actions">
                <button className="btn btn-secondary btn-sm" onClick={handleCopy}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? 'Copied' : 'Copy Code'}
                </button>
                <button className="btn btn-secondary btn-sm" onClick={handleDownload}>
                  <Download size={14} />
                  Download Code
                </button>
              </div>
            </div>
            <pre className="code-pre">
              <code>{code}</code>
            </pre>
          </div>
          <Section title="Code Explanation" content={result.explanation} />
          <Section title="Dependencies" content={result.dependencies} />
          <Section title="How to Run" content={result.howToRun} />
        </>
      )}

      {mode === 'fix' && (
        <>
          <Section title="Error Analysis" content={result.errorAnalysis} />
          <Section title="Identified Problems" content={result.identifiedProblems} />
          <div className="code-wrapper">
            <div className="code-header">
              <span>Corrected Code ({language})</span>
              <div className="code-actions">
                <button className="btn btn-secondary btn-sm" onClick={handleCopy}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? 'Copied' : 'Copy Code'}
                </button>
                <button className="btn btn-secondary btn-sm" onClick={handleDownload}>
                  <Download size={14} />
                  Download Code
                </button>
              </div>
            </div>
            <pre className="code-pre">
              <code>{code}</code>
            </pre>
          </div>
          <Section title="Changes Made" content={result.changesMade} />
          <Section title="How to Run" content={result.howToRun} />
        </>
      )}

      {mode === 'explain' && (
        <>
          <Section title="Code Overview" content={result.codeOverview} />
          {code && (
            <div className="code-wrapper">
              <div className="code-header">
                <span>Analyzed Code ({language})</span>
                <div className="code-actions">
                  <button className="btn btn-secondary btn-sm" onClick={handleCopy}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? 'Copied' : 'Copy Code'}
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={handleDownload}>
                    <Download size={14} />
                    Download Code
                  </button>
                </div>
              </div>
              <pre className="code-pre">
                <code>{code}</code>
              </pre>
            </div>
          )}
          <Section title="Line-by-Line Explanation" content={result.lineByLine} />
          <Section title="Working Logic" content={result.workingLogic} />
          <Section title="Example" content={result.example} />
          <Section title="Expected Output (Predicted, Not Executed)" content={result.expectedOutput} />
        </>
      )}

      <div className="section-label" style={{ marginTop: 18 }}>
        3-LLM Pipeline Trace
      </div>
      <div className="pipeline-box">
        {steps.map((step, idx) => (
          <div key={`${step.provider}-${idx}`} className={`pipeline-step ${step.status}`}>
            {step.status === 'success' && <CheckCircle2 size={16} color="#10b981" />}
            {step.status === 'failed' && <XCircle size={16} color="#f43f5e" />}
            {step.status === 'skipped' && <SkipForward size={16} color="#94a3b8" />}
            <div>
              <div style={{ fontWeight: 600 }}>{step.providerName}</div>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.73rem' }}>
                {step.roleLabel} · {step.model}
                {step.latencyMs > 0 ? ` · ${step.latencyMs}ms` : ''}
              </div>
              {step.error && (
                <div style={{ color: '#fda4af', fontSize: '0.72rem', marginTop: 2 }}>{step.error}</div>
              )}
              {step.note && (
                <div style={{ color: 'var(--text-dim)', fontSize: '0.72rem', marginTop: 2 }}>{step.note}</div>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
