import { useEffect, useMemo, useRef, useState } from 'react';
import { buildHighlightSegments } from '../utils/highlights.js';
import { PlusIcon, QuoteIcon } from './Icons.jsx';

export function OriginalRequestPane({
  originalText,
  confirmed,
  unclear,
  activeFindingId,
  onSelectFinding,
  onAddManualQuoteFinding,
  isHiddenMobile,
}) {
  const [hlFilter, setHlFilter] = useState('all');
  const [selectionInfo, setSelectionInfo] = useState(null);
  const bodyRef = useRef(null);

  const allQuoted = useMemo(() => [...(confirmed || []), ...(unclear || [])], [confirmed, unclear]);
  const segments = useMemo(
    () => buildHighlightSegments(originalText, allQuoted, hlFilter),
    [originalText, allQuoted, hlFilter],
  );

  // Scroll smoothly to the highlighted quote when user clicks a finding card
  useEffect(() => {
    if (!activeFindingId || !bodyRef.current) return;
    const mark = bodyRef.current.querySelector(`[data-finding-ids~="${activeFindingId}"]`);
    if (mark) {
      mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeFindingId]);

  // Allow human reviewer to select any exact wording and classify it manually
  const handleMouseUp = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !bodyRef.current) {
      setSelectionInfo(null);
      return;
    }
    if (!bodyRef.current.contains(sel.anchorNode) || !bodyRef.current.contains(sel.focusNode)) {
      setSelectionInfo(null);
      return;
    }
    const selectedText = sel.toString().trim();
    if (selectedText.length < 2 || selectedText.length > 260) {
      setSelectionInfo(null);
      return;
    }

    // Find exact character offset inside originalText
    const idx = originalText.indexOf(selectedText);
    if (idx === -1) {
      setSelectionInfo(null);
      return;
    }
    setSelectionInfo({
      quote: originalText.slice(idx, idx + selectedText.length),
      startOffset: idx,
      endOffset: idx + selectedText.length,
    });
  };

  const handleClassifySelection = (status) => {
    if (!selectionInfo) return;
    onAddManualQuoteFinding(status, selectionInfo.quote, selectionInfo.startOffset, selectionInfo.endOffset);
    setSelectionInfo(null);
    window.getSelection()?.removeAllRanges();
  };

  return (
    <aside
      className={`card source-pane ${isHiddenMobile ? 'wb-pane--hidden-mobile' : ''}`}
      aria-label="Original pasted client request"
    >
      <div className="source-pane__header">
        <div className="source-pane__title">
          <QuoteIcon size={15} />
          Original Request (Verbatim)
        </div>
        <div className="hl-toggles" role="group" aria-label="Highlight filter">
          {[
            { id: 'all', label: 'All' },
            { id: 'confirmed', label: 'Confirmed' },
            { id: 'unclear', label: 'Unclear' },
            { id: 'none', label: 'Plain' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`hl-toggle ${hlFilter === opt.id ? 'hl-toggle--active' : ''}`}
              onClick={() => setHlFilter(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={bodyRef}
        className="source-pane__body"
        onMouseUp={handleMouseUp}
        onKeyUp={handleMouseUp}
      >
        {segments.map((seg) => {
          if (seg.type === 'text') return <span key={seg.key}>{seg.text}</span>;

          const isActive = seg.findingIds.includes(activeFindingId);
          const markClass =
            seg.primary.category === 'tension'
              ? 'evidence-mark--tension'
              : seg.primary.status === 'unclear'
                ? 'evidence-mark--unclear'
                : 'evidence-mark--confirmed';

          return (
            <mark
              key={seg.key}
              data-finding-ids={seg.findingIds.join(' ')}
              className={`evidence-mark ${markClass} ${isActive ? 'evidence-mark--active' : ''}`}
              role="button"
              tabIndex={0}
              title={`${seg.primary.status.toUpperCase()}: ${seg.primary.summary}`}
              onClick={() => onSelectFinding(seg.primary.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectFinding(seg.primary.id);
                }
              }}
            >
              {seg.text}
            </mark>
          );
        })}
      </div>

      {selectionInfo && (
        <div className="selection-bar" role="region" aria-label="Classify selected text">
          <div className="selection-bar__quote">Selected: “{selectionInfo.quote}”</div>
          <div className="selection-bar__controls">
            <button
              type="button"
              className="btn btn--sm"
              style={{ borderColor: 'var(--confirmed-border)', color: 'var(--confirmed)' }}
              onClick={() => handleClassifySelection('confirmed')}
            >
              <PlusIcon size={13} />
              Add Confirmed
            </button>
            <button
              type="button"
              className="btn btn--sm"
              style={{ borderColor: 'var(--unclear-border)', color: 'var(--unclear)' }}
              onClick={() => handleClassifySelection('unclear')}
            >
              <PlusIcon size={13} />
              Add Unclear
            </button>
            <button
              type="button"
              className="btn btn--subtle btn--sm"
              onClick={() => {
                setSelectionInfo(null);
                window.getSelection()?.removeAllRanges();
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="source-pane__hint">
        <div className="source-legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--confirmed-mark-active)' }} />
            Confirmed
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--unclear-mark-active)' }} />
            Unclear
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--tension-mark-active)' }} />
            Tension
          </span>
        </div>
        <span>Select any phrase to add a finding</span>
      </div>
    </aside>
  );
}
