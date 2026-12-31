import { FileTextIcon, FolderIcon, HelpCircleIcon, MoonIcon, ShieldCheckIcon, SunIcon } from './Icons.jsx';

export function Header({ page, onNavigate, draftsCount, theme, onToggleTheme, onOpenShortcuts, storageStatus }) {
  const isMongo = storageStatus?.mode === 'mongodb' && storageStatus?.connected;

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <button
          type="button"
          className="brand-btn"
          onClick={() => onNavigate('workspace')}
          aria-label="Go to BriefReady workspace"
        >
          <span className="brand-mark" aria-hidden="true">
            <svg width="30" height="30" viewBox="0 0 32 32" fill="none">
              <rect width="32" height="32" rx="8" fill="#0F2D4A" />
              <rect x="7" y="7" width="18" height="3" rx="1.5" fill="#86EFAC" />
              <rect x="7" y="13" width="14" height="3" rx="1.5" fill="#FDE68A" />
              <rect x="7" y="19" width="10" height="3" rx="1.5" fill="#FFFFFF" fillOpacity="0.92" />
              <circle cx="22.5" cy="20.5" r="3" fill="#FDA4AF" />
              <path d="M22.5 18.9v1.8M22.5 22.1h.01" stroke="#0F2D4A" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </span>
          <span>
            <span className="brand-title">BriefReady</span>
            <span className="brand-tag">Evidence-first scoping</span>
          </span>
        </button>

        <nav className="header-nav" aria-label="Main navigation">
          <button
            type="button"
            className={`nav-btn ${page === 'workspace' ? 'nav-btn--active' : ''}`}
            onClick={() => onNavigate('workspace')}
          >
            <FileTextIcon size={15} />
            <span>Workspace</span>
          </button>
          <button
            type="button"
            className={`nav-btn ${page === 'drafts' ? 'nav-btn--active' : ''}`}
            onClick={() => onNavigate('drafts')}
          >
            <FolderIcon size={15} />
            <span>Drafts</span>
            {draftsCount > 0 && <span className="nav-count">{draftsCount}</span>}
          </button>
          <button
            type="button"
            className={`nav-btn ${page === 'how' ? 'nav-btn--active' : ''}`}
            onClick={() => onNavigate('how')}
            aria-label="How It Works"
            title="How It Works"
          >
            <HelpCircleIcon size={15} />
            <span className="nav-btn__label-hide-xs">How It Works</span>
          </button>
          <button
            type="button"
            className={`nav-btn ${page === 'trust' ? 'nav-btn--active' : ''}`}
            onClick={() => onNavigate('trust')}
            aria-label="Trust and Privacy"
            title="Trust and Privacy"
          >
            <ShieldCheckIcon size={15} />
            <span className="nav-btn__label-hide-xs">Trust &amp; Privacy</span>
          </button>
        </nav>

        <div className="header-actions">
          <span
            className="storage-pill"
            title={
              isMongo
                ? 'Connected to MongoDB server persistence.'
                : 'Zero-config local mode — drafts save in your browser only.'
            }
          >
            <span className={`storage-dot ${isMongo ? '' : 'storage-dot--local'}`} />
            {isMongo ? 'MongoDB synced' : 'Saved locally'}
          </span>

          <button
            type="button"
            className="icon-btn"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
          >
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 700 }}>?</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          >
            {theme === 'light' ? <MoonIcon size={16} /> : <SunIcon size={16} />}
          </button>
        </div>
      </div>
    </header>
  );
}
