import { useRef, useState } from 'react';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  FolderIcon,
  HelpCircleIcon,
  LockIcon,
  SparkIcon,
  TrashIcon,
  UploadIcon,
} from './Icons.jsx';

const MAX_CHARS = 20000;
const QUICKSTART_KEY = 'briefready_hide_quickstart_v1';

function readHideQuickstart() {
  try {
    return localStorage.getItem(QUICKSTART_KEY) === '1';
  } catch {
    return false;
  }
}

export function InputView({
  requestText,
  onChangeText,
  onAnalyze,
  onTryDemo,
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
  const [hideQuickstart, setHideQuickstart] = useState(readHideQuickstart);
  const [draggingFile, setDraggingFile] = useState(false);
  const [fileNotice, setFileNotice] = useState('');
  const [fileError, setFileError] = useState('');
  const fileInputRef = useRef(null);

  const loadUploadedFile = async (file) => {
    if (!file) return;
    setFileError('');
    setFileNotice('');
    const lower = file.name.toLowerCase();
    const isTextType =
      lower.endsWith('.txt') ||
      lower.endsWith('.md') ||
      lower.endsWith('.markdown') ||
      file.type.startsWith('text/');
    if (!isTextType) {
      setFileError(`Unsupported file "${file.name}". Please upload a .txt or .md file.`);
      return;
    }
    try {
      const content = await file.text();
      if (!content.trim()) {
        setFileError(`"${file.name}" appears to be empty.`);
        return;
      }
      if (content.length > MAX_CHARS) {
        onChangeText(content.slice(0, MAX_CHARS));
        setFileNotice(`Loaded first ${MAX_CHARS.toLocaleString()} characters from "${file.name}".`);
      } else {
        onChangeText(content);
        setFileNotice(`Loaded "${file.name}" (${content.trim().split(/\s+/).length} words).`);
      }
    } catch {
      setFileError(`Could not read "${file.name}". Please paste its text instead.`);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDraggingFile(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) loadUploadedFile(file);
  };

  const toggleQuickstart = (hide) => {
    setHideQuickstart(hide);
    try {
      if (hide) localStorage.setItem(QUICKSTART_KEY, '1');
      else localStorage.removeItem(QUICKSTART_KEY);
    } catch {
      // ignore storage errors
    }
  };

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

      {!hideQuickstart ? (
        <section className="card quickstart-strip" aria-label="First-time quick start guide">
          <div className="quickstart-steps">
            <div className="quickstart-step">
              <span className="quickstart-num">1</span>
              <span>
                <strong>Paste or pick a sample</strong>
                <small>Works with emails, WhatsApp, or Slack notes</small>
              </span>
            </div>
            <div className="quickstart-step">
              <span className="quickstart-num">2</span>
              <span>
                <strong>Check highlighted quotes</strong>
                <small>Every finding traces to exact client wording</small>
              </span>
            </div>
            <div className="quickstart-step">
              <span className="quickstart-num">3</span>
              <span>
                <strong>Copy brief &amp; questions</strong>
                <small>Send only what’s unclear before estimating</small>
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn--subtle btn--sm"
            onClick={() => toggleQuickstart(true)}
            aria-label="Dismiss quick start guide"
          >
            Got it
          </button>
        </section>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '-18px' }}>
          <button
            type="button"
            className="footer-link"
            onClick={() => toggleQuickstart(false)}
          >
            Show quick guide
          </button>
        </div>
      )}

      <section
        className={`card composer-card ${draggingFile ? 'composer-card--drag' : ''}`}
        aria-label="Client project request input"
        onDragOver={(e) => {
          e.preventDefault();
          if (!draggingFile) setDraggingFile(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget)) {
            setDraggingFile(false);
          }
        }}
        onDrop={handleDrop}
      >
        <div className="composer-card__top">
          <label htmlFor="client-request-input" className="composer-label">
            Paste one client project request
          </label>
          <div className="composer-meta">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.markdown,text/plain,text/markdown"
              className="sr-only"
              onChange={(e) => {
                loadUploadedFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="btn btn--subtle btn--sm"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload a text or markdown file"
            >
              <UploadIcon size={13} />
              Upload .txt / .md
            </button>
            <span className="mono">
              {wordCount} {wordCount === 1 ? 'word' : 'words'} · {charCount.toLocaleString()}/{MAX_CHARS.toLocaleString()} chars
            </span>
            {requestText && (
              <button
                type="button"
                className="btn btn--subtle btn--sm"
                onClick={() => {
                  onChangeText('');
                  setFileNotice('');
                  setFileError('');
                }}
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
          onChange={(e) => {
            onChangeText(e.target.value);
            if (fileNotice) setFileNotice('');
            if (fileError) setFileError('');
          }}
          onKeyDown={handleKeyDown}
          placeholder='Paste an email or chat message — or drag and drop a .txt / .md file here.'
          maxLength={MAX_CHARS + 500}
          aria-invalid={Boolean(error || fileError || overLimit)}
        />

        {fileNotice && !fileError && (
          <div className="composer-notice" role="status">
            <CheckCircleIcon size={14} />
            <span>{fileNotice}</span>
          </div>
        )}

        {(error || fileError || overLimit) && (
          <div className="composer-error" role="alert">
            <AlertTriangleIcon size={15} />
            <span>
              {error || fileError || `Request exceeds the ${MAX_CHARS.toLocaleString()} character limit. Trim unrelated email history to continue.`}
            </span>
          </div>
        )}

        <div className="composer-footer">
          <span className="privacy-inline">
            <LockIcon size={13} />
            Processed locally by the BriefReady engine. Avoid pasting secrets or credentials.
          </span>

          <div className="composer-buttons">
            {!requestText.trim() && samples.length > 0 && onTryDemo && (
              <button
                type="button"
                className="btn btn--lg"
                onClick={() => onTryDemo(samples[0].text)}
                disabled={loading}
              >
                <SparkIcon size={15} />
                Try sample now
              </button>
            )}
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
