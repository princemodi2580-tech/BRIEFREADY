export function Footer({ onNavigate }) {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <span>
          <strong>BriefReady</strong> — Team REXORA (Prince Kumar Modi · ABES Engineering College) · Drafts require human review before sharing.
        </span>
        <div className="footer-links">
          <button type="button" className="footer-link" onClick={() => onNavigate('how')}>
            Evidence Gate &amp; Metrics
          </button>
          <button type="button" className="footer-link" onClick={() => onNavigate('trust')}>
            Privacy &amp; AI Disclosure
          </button>
          <button type="button" className="footer-link" onClick={() => onNavigate('drafts')}>
            Saved Drafts
          </button>
        </div>
      </div>
    </footer>
  );
}
