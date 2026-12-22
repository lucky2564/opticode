import React from 'react';
import { Code2, Settings2, History, Sparkles } from 'lucide-react';

export default function Header({ activeTab, onChangeTab, health }) {
  const isLive = health && !health.demoMode;
  const activeCount = health?.activeProviders?.length || 0;

  return (
    <header className="header">
      <div className="brand">
        <div className="brand-icon">
          <Code2 size={22} />
        </div>
        <div>
          <h1>AI Code Writer</h1>
          <p>Your personal AI programming assistant</p>
        </div>
      </div>

      <nav className="nav-tabs" aria-label="Main navigation">
        <button
          className={`nav-tab ${activeTab === 'workspace' ? 'active' : ''}`}
          onClick={() => onChangeTab('workspace')}
        >
          <Sparkles size={15} />
          Workspace
        </button>
        <button
          className={`nav-tab ${activeTab === 'admin' ? 'active' : ''}`}
          onClick={() => onChangeTab('admin')}
        >
          <Settings2 size={15} />
          Admin Panel
        </button>
        <button
          className={`nav-tab ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => onChangeTab('history')}
        >
          <History size={15} />
          History
        </button>
      </nav>

      <div className={`status-pill ${isLive ? 'live' : 'demo'}`}>
        <span className="status-dot" />
        {isLive ? `${activeCount} Live LLM${activeCount === 1 ? '' : 's'}` : 'Demo Mode'}
      </div>
    </header>
  );
}
