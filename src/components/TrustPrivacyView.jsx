export function TrustPrivacyView({ engineStatus, storageStatus }) {
  return (
    <div className="page-container">
      <div className="page-header">
        <h1>Trust, Privacy &amp; Disclosure</h1>
        <p>
          Client project requests can be confidential. Here is exactly how BriefReady handles data, prevents
          unsupported assumptions, and discloses its tools and limitations.
        </p>
      </div>

      <section className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Area</th>
              <th>Design Commitment &amp; Implementation</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Privacy &amp; retention</strong></td>
              <td>
                Core analysis runs locally between the browser and the Express/Python server with no third-party
                calls by default. Drafts save only in your browser’s <span className="mono">localStorage</span> unless
                you explicitly configure MongoDB (<span className="mono">MONGODB_URI</span>). Built-in samples are
                anonymised illustrative messages. You can delete all drafts at any time.
              </td>
            </tr>
            <tr>
              <td><strong>Security</strong></td>
              <td>
                Request length is validated and capped at 20,000 characters. Express sets security headers, avoids
                leaking stack traces, and invokes Python via parameterized <span className="mono">execFile</span> (never
                shell string concatenation). Optional LLM API keys remain strictly server-side in environment variables.
              </td>
            </tr>
            <tr>
              <td><strong>Accuracy &amp; transparency</strong></td>
              <td>
                Every Confirmed and Unclear item displays its exact source quote and character range. Missing decisions
                remain “To be confirmed” with zero fabricated dates, budgets, features, or payment gateways. Follow-up
                client replies are clearly tagged separately from the original message.
              </td>
            </tr>
            <tr>
              <td><strong>Human oversight</strong></td>
              <td>
                All outputs are explicitly presented as editable drafts. Users can edit wording, reclassify findings,
                dismiss false positives, manually highlight missed phrases, and confirm the review checkbox before
                sharing a brief.
              </td>
            </tr>
            <tr>
              <td><strong>Accessibility</strong></td>
              <td>
                High-contrast light and dark palettes, semantic landmarks, skip-to-content link, keyboard-operable tabs
                and highlights, ARIA live status feedback, plain-language labels, and reduced-motion support.
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h2 style={{ fontSize: '16px' }}>AI &amp; Technology Disclosure</h2>
        <p style={{ fontSize: '13.5px', color: 'var(--ink-secondary)' }}>
          Current server mode:{' '}
          <strong style={{ color: 'var(--ink)' }}>
            {engineStatus?.llmConfigured
              ? `Hybrid: Deterministic Python NLP + optional ${engineStatus.llmModel} (strictly quote-gated)`
              : 'Deterministic pure-Python NLP rules engine (zero external AI API calls required)'}
          </strong>
          . Storage mode:{' '}
          <strong style={{ color: 'var(--ink)' }}>
            {storageStatus?.mode === 'mongodb' && storageStatus?.connected
              ? 'MongoDB server persistence'
              : 'Browser-local storage (no accounts)'}
          </strong>
          .
        </p>
        <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13.5px', color: 'var(--ink-secondary)' }}>
          <li>
            <strong>Libraries &amp; Stack:</strong> React 19 (JSX), Vite 6, Express 5, Python 3.11 standard library
            (<span className="mono">re</span>, <span className="mono">json</span>, <span className="mono">unittest</span>),
            optional MongoDB driver, optional Gemini API enrichment behind the verbatim quote gate.
          </li>
          <li>
            <strong>Typography:</strong> Instrument Serif, Plus Jakarta Sans, and JetBrains Mono (via Google Fonts with
            system fallbacks).
          </li>
        </ul>
      </section>

      <section className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h2 style={{ fontSize: '16px' }}>Honest Limitations &amp; Future Roadmap</h2>
        <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13.5px', color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
          <li>
            <strong>Current limitations:</strong> Designed for single English-language pasted requests. Subtle implied
            meaning, slang, or heavy typos may be missed by deterministic patterns—that is why manual text-select
            classification and human editing remain central.
          </li>
          <li>
            <strong>Future scope (post-hackathon):</strong> Domain-specific brief templates, version history and team
            review comments, DOCX/PDF server export, multilingual request analysis, configurable question libraries,
            and optional project-management integrations with full access-control design.
          </li>
        </ul>
      </section>

      <section className="card" style={{ padding: '18px 20px', fontSize: '13.5px', color: 'var(--ink-secondary)' }}>
        <strong style={{ color: 'var(--ink)' }}>Team REXORA</strong> · Project: <strong>BriefReady</strong> ·
        Participant: <strong>Prince Kumar Modi</strong> (solo) · Institution: <strong>ABES Engineering College</strong>.
      </section>
    </div>
  );
}
