import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  FolderIcon,
  HelpCircleIcon,
  LockIcon,
  SparkIcon,
  TrashIcon,
} from './Icons.jsx';

const MAX_CHARS = 20000;

export function InputView({
  requestText,
  onChangeText,
  onAnalyze,
  loading,
  error,
  samples,
  recentDrafts,
  onOpenDraft,
  onGoDrafts,
}) {
  const charCount = requestText.length;
  const wordCount = requestText.trim() ? requestText.trim().split(/\s+/).length : 0;
  const overLimit = charCount > MAX_CHARS;

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !loading) {
      e.preventDefault();
      onAnalyze();
    }
  };

  return (
    <div className="intake-layout">
      <section className="intake-hero" aria-labelledby="intake-heading">
        <span className="intake-eyebrow">
          <SparkIcon size={13} />
          Evidence-Grounded Project Scoping
        </span>
        <h1 id="intake-heading">
          Turn a messy client message into a scope you can <em>actually trust.</em>
        </h1>
        <p className="intake-subtitle">
          Paste one email or chat request. BriefReady separates what is <strong>Confirmed</strong> (with exact source
          quotes), what is <strong>Unclear</strong>, and what is <strong>Missing</strong>—leaving gaps visible as
          “To be confirmed” instead of guessing.
        </p>
      </section>

      <section className="card composer-card" aria-label="Client project request input">
        <div className="composer-card__top">
          <label htmlFor="client-request-input" className="composer-label">
            Paste one client project request
          </label>
          <div className="composer-meta">
            <span className="mono">
              {wordCount} {wordCount === 1 ? 'word' : 'words'} · {charCount.toLocaleString()}/{MAX_CHARS.toLocaleString()} chars
            </span>
            {requestText && (
              <button
                type="button"
                className="btn btn--subtle btn--sm"
                onClick={() => onChangeText('')}
                aria-label="Clear pasted text"
              >
                <TrashIcon size={13} />
                Clear
              </button>
            )}
          </div>
        </div>

        <textarea
          id="client-request-input"
          className="composer-textarea"
          value={requestText}
          onChange={(e) => onChangeText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder='Example: "Build a modern website quickly for my clothing business so customers can see products and buy them."'
          maxLength={MAX_CHARS + 500}
          aria-invalid={Boolean(error || overLimit)}
        />

        {(error || overLimit) && (
          <div className="composer-error" role="alert">
            <AlertTriangleIcon size={15} />
            <span>
              {error || `Request exceeds the ${MAX_CHARS.toLocaleString()} character limit. Trim unrelated email history to continue.`}
            </span>
          </div>
        )}

        <div className="composer-footer">
          <span className="privacy-inline">
            <LockIcon size={13} />
            Processed locally by the BriefReady engine. Avoid pasting secrets or credentials.
          </span>

          <div className="composer-buttons">
            <button
              type="button"
              className="btn btn--primary btn--lg"
              onClick={onAnalyze}
              disabled={loading || !requestText.trim() || overLimit}
            >
              {loading ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  Reviewing wording…
                </>
              ) : (
                <>
                  Review request
                  <ArrowRightIcon size={16} />
                  <span className="kbd-hint">Ctrl+↵</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      <section aria-labelledby="samples-heading">
        <div className="section-head">
          <h2 id="samples-heading">Try an anonymised sample request</h2>
          <span>One click fills the editor — edit freely before reviewing</span>
        </div>
        <div className="samples-grid">
          {samples.map((sample) => (
            <button
              key={sample.id}
              type="button"
              className="sample-card"
              onClick={() => onChangeText(sample.text)}
            >
              <div className="sample-card__top">
                <span className="sample-card__title">{sample.title}</span>
              </div>
              <span className="sample-card__desc">{sample.description}</span>
              <div className="row-wrap" style={{ width: '100%', justifyContent: 'space-between', marginTop: 'auto' }}>
                <span className="sample-card__channel">{sample.channel}</span>
                <span className="badge badge--neutral">{sample.tag}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {recentDrafts.length > 0 && (
        <section className="card recent-strip" aria-label="Recent saved drafts">
          <div className="row-wrap">
            <FolderIcon size={15} />
            <strong style={{ fontSize: '13.5px' }}>Resume a saved draft</strong>
          </div>
          <div className="recent-chips">
            {recentDrafts.slice(0, 3).map((d) => (
              <button
                key={d.id}
                type="button"
                className="btn btn--sm"
                onClick={() => onOpenDraft(d.id)}
              >
                {d.projectTitle || 'Untitled draft'}
              </button>
            ))}
            {recentDrafts.length > 3 && (
              <button type="button" className="btn btn--subtle btn--sm" onClick={onGoDrafts}>
                View all ({recentDrafts.length})
              </button>
            )}
          </div>
        </section>
      )}

      <section className="pillars-grid" aria-label="Core review principles">
        <div className="card pillar-card">
          <div className="pillar-card__title" style={{ color: 'var(--confirmed)' }}>
            <CheckCircleIcon size={17} />
            Confirmed · Quote-verified
          </div>
          <p>
            Only explicit statements verified verbatim inside the original message enter Confirmed—every item links
            directly to its exact character span.
          </p>
        </div>

        <div className="card pillar-card">
          <div className="pillar-card__title" style={{ color: 'var(--unclear)' }}>
            <AlertTriangleIcon size={17} />
            Unclear · Ambiguity &amp; tensions
          </div>
          <p>
            Flags vague adjectives (“modern”), undated urgency (“ASAP”), hedging (“maybe”), underspecified features,
            and contradictions like “no backend + login”.
          </p>
        </div>

        <div className="card pillar-card">
          <div className="pillar-card__title" style={{ color: 'var(--missing)' }}>
            <HelpCircleIcon size={17} />
            Missing · Never guessed
          </div>
          <p>
            Unstated decisions stay labelled “To be confirmed” in the brief and blocked checklist, and drive prioritised
            client questions ordered by impact.
          </p>
        </div>
      </section>
    </div>
  );
}
