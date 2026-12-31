import { useEffect, useState } from 'react';
import { OnboardingTip } from './OnboardingTip.jsx';
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  EditIcon,
  HelpCircleIcon,
  PlusIcon,
  QuoteIcon,
  RotateCcwIcon,
  SearchIcon,
  TrashIcon,
} from './Icons.jsx';

export function FindingsPanel({
  review,
  activeFindingId,
  onSelectFinding,
  onUpdateFinding,
  onReclassifyFinding,
  onDismissToggle,
  onResolveWithAnswer,
  onAddMissingItem,
}) {
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [showDismissed, setShowDismissed] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({ summary: '', note: '' });
  const [resolvingId, setResolvingId] = useState(null);
  const [resolveDraft, setResolveDraft] = useState('');
  const [addingMissing, setAddingMissing] = useState(false);
  const [newMissing, setNewMissing] = useState({ summary: '', whyItMatters: '', priority: 'medium' });

  useEffect(() => {
    if (!activeFindingId) return;
    const el = document.getElementById(`finding-card-${activeFindingId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeFindingId]);

  const matchesSearchAndPriority = (item) => {
    const q = searchQuery.trim().toLowerCase();
    if (priorityFilter !== 'all' && (item.priority || 'none') !== priorityFilter) {
      return false;
    }
    if (!q) return true;
    return [item.summary, item.detail, item.openDecision, item.whyItMatters, item.sourceQuote, item.resolvedAnswer]
      .filter(Boolean)
      .some((field) => String(field).toLowerCase().includes(q));
  };

  const hasActiveSearchOrPriority = Boolean(searchQuery.trim()) || priorityFilter !== 'all';

  const confirmed = (review.confirmed || []).filter((c) => (showDismissed || !c.dismissed) && matchesSearchAndPriority(c));
  const unclear = (review.unclear || []).filter((u) => (showDismissed || !u.dismissed) && matchesSearchAndPriority(u));
  const missing = (review.missing || []).filter((m) => (showDismissed || !m.dismissed) && matchesSearchAndPriority(m));
  const confirmedActiveCount = (review.confirmed || []).filter((c) => !c.dismissed).length;
  const unclearOpenCount = (review.unclear || []).filter((u) => !u.dismissed && !u.resolvedAnswer?.trim()).length;
  const missingOpenCount = (review.missing || []).filter((m) => !m.dismissed && !m.resolvedAnswer?.trim()).length;
  const followUpCount =
    (review.unclear || []).filter((u) => !u.dismissed && u.resolvedAnswer?.trim()).length +
    (review.missing || []).filter((m) => !m.dismissed && m.resolvedAnswer?.trim()).length;
  const dismissedCount =
    (review.confirmed || []).filter((c) => c.dismissed).length +
    (review.unclear || []).filter((u) => u.dismissed).length +
    (review.missing || []).filter((m) => m.dismissed).length;

  const startEdit = (item, status) => {
    setEditingId(item.id);
    setEditDraft({
      summary: item.summary || '',
      note: item.detail || item.openDecision || item.whyItMatters || '',
      status,
    });
  };

  const saveEdit = (item, status) => {
    if (!editDraft.summary.trim()) return;
    const detailField = status === 'confirmed' ? 'detail' : status === 'unclear' ? 'openDecision' : 'whyItMatters';
    onUpdateFinding(status, item.id, {
      summary: editDraft.summary.trim(),
      [detailField]: editDraft.note.trim(),
    });
    setEditingId(null);
  };

  const submitResolve = (status, itemId) => {
    onResolveWithAnswer(status, itemId, resolveDraft.trim());
    setResolvingId(null);
    setResolveDraft('');
  };

  const submitNewMissing = (e) => {
    e.preventDefault();
    if (!newMissing.summary.trim()) return;
    onAddMissingItem(newMissing);
    setNewMissing({ summary: '', whyItMatters: '', priority: 'medium' });
    setAddingMissing(false);
  };

  const renderCard = (item, status) => {
    const isResolved = Boolean(item.resolvedAnswer?.trim());
    const isTension = item.category === 'tension';
    const isActive = activeFindingId === item.id;
    const cardTone = item.dismissed
      ? 'finding-card--dismissed'
      : isResolved
        ? 'finding-card--followup'
        : isTension
          ? 'finding-card--tension'
          : `finding-card--${status}`;

    return (
      <article
        key={item.id}
        id={`finding-card-${item.id}`}
        className={`finding-card ${cardTone} ${isActive ? 'finding-card--active' : ''}`}
      >
        <div className="finding-card__top">
          <div className="finding-card__summary">{item.summary}</div>
          <div className="finding-card__badges">
            {isTension && <span className="badge badge--tension">Tension</span>}
            {status === 'confirmed' && !item.dismissed && (
              <span className="badge badge--confirmed">
                {item.category === 'exclusion' ? 'Excluded' : item.origin === 'manual_quote' ? 'Confirmed (manual)' : 'Confirmed'}
              </span>
            )}
            {status === 'unclear' && !isResolved && !item.dismissed && (
              <span className="badge badge--unclear">Unclear</span>
            )}
            {status === 'missing' && !isResolved && !item.dismissed && (
              <span className="badge badge--missing">Not stated</span>
            )}
            {isResolved && <span className="badge badge--followup">Follow-up confirmed</span>}
            {item.priority && !isResolved && (
              <span className={`badge badge--${item.priority}`}>{item.priority}</span>
            )}
            {item.dismissed && <span className="badge badge--neutral">Dismissed</span>}
          </div>
        </div>

        {editingId === item.id ? (
          <div className="inline-form">
            <input
              type="text"
              className="field-input"
              value={editDraft.summary}
              onChange={(e) => setEditDraft((prev) => ({ ...prev, summary: e.target.value }))}
              aria-label="Edit finding summary"
            />
            <textarea
              className="field-textarea"
              value={editDraft.note}
              onChange={(e) => setEditDraft((prev) => ({ ...prev, note: e.target.value }))}
              placeholder="Optional explanation or reviewer note"
              aria-label="Edit finding explanation"
            />
            <div className="inline-action-row">
              <button type="button" className="btn btn--primary btn--sm" onClick={() => saveEdit(item, status)}>
                Save
              </button>
              <button type="button" className="btn btn--subtle btn--sm" onClick={() => setEditingId(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            {(item.detail || item.openDecision || item.whyItMatters) && (
              <p className="finding-card__desc">{item.detail || item.openDecision || item.whyItMatters}</p>
            )}

            {item.sourceQuote ? (
              <button
                type="button"
                className="quote-chip"
                onClick={() => onSelectFinding(item.id)}
                title="Highlight this exact quote in the original request"
              >
                <QuoteIcon size={12} />
                <span>“{item.sourceQuote}”</span>
                {Number.isInteger(item.startOffset) && (
                  <span className="quote-chip__offset">
                    [{item.startOffset}–{item.endOffset}]
                  </span>
                )}
              </button>
            ) : (
              <div className="row-wrap">
                <span className="badge badge--tbc">
                  Brief value: {isResolved ? 'Updated via follow-up' : 'To be confirmed'}
                </span>
              </div>
            )}

            {item.secondaryEvidence?.text && (
              <p className="muted">
                Related clause in request: <span className="mono">“{item.secondaryEvidence.text}”</span>
              </p>
            )}

            {isResolved && (
              <div className="inline-form" style={{ borderColor: 'var(--followup-border)', background: 'var(--followup-bg)' }}>
                <div style={{ fontSize: '12.5px', color: 'var(--followup)', fontWeight: 700 }}>
                  Confirmed client follow-up (kept separate from original message):
                </div>
                <div style={{ fontSize: '13.5px' }}>{item.resolvedAnswer}</div>
              </div>
            )}
          </>
        )}

        {resolvingId === item.id && (
          <div className="inline-form">
            <label className="muted" htmlFor={`resolve-${item.id}`} style={{ fontWeight: 600 }}>
              Record the client’s confirmed answer (updates brief &amp; checklist without altering original text):
            </label>
            <textarea
              id={`resolve-${item.id}`}
              className="field-textarea"
              value={resolveDraft}
              onChange={(e) => setResolveDraft(e.target.value)}
              placeholder='e.g. "UPI, Visa/Mastercard via Razorpay; INR only"'
            />
            <div className="inline-action-row">
              <button type="button" className="btn btn--primary btn--sm" onClick={() => submitResolve(status, item.id)}>
                Save client answer
              </button>
              <button
                type="button"
                className="btn btn--subtle btn--sm"
                onClick={() => {
                  setResolvingId(null);
                  setResolveDraft('');
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="finding-card__actions">
          <div className="inline-action-row">
            {!item.dismissed && editingId !== item.id && (
              <button type="button" className="btn btn--subtle btn--sm" onClick={() => startEdit(item, status)}>
                <EditIcon size={12} />
                Edit
              </button>
            )}
            {!item.dismissed && status === 'confirmed' && (
              <button
                type="button"
                className="btn btn--subtle btn--sm"
                onClick={() => onReclassifyFinding('confirmed', 'unclear', item.id)}
              >
                Mark unclear
              </button>
            )}
            {!item.dismissed && status === 'unclear' && !isResolved && (
              <button
                type="button"
                className="btn btn--subtle btn--sm"
                onClick={() => onReclassifyFinding('unclear', 'confirmed', item.id)}
              >
                Mark confirmed
              </button>
            )}
            {!item.dismissed && (status === 'missing' || status === 'unclear') && resolvingId !== item.id && (
              <button
                type="button"
                className="btn btn--subtle btn--sm"
                style={{ color: 'var(--followup)' }}
                onClick={() => {
                  setResolvingId(item.id);
                  setResolveDraft(item.resolvedAnswer || '');
                }}
              >
                <CheckCircleIcon size={12} />
                {isResolved ? 'Edit answer' : 'Log client reply'}
              </button>
            )}
          </div>

          <button
            type="button"
            className="btn btn--subtle btn--sm"
            onClick={() => onDismissToggle(status, item.id)}
          >
            {item.dismissed ? (
              <>
                <RotateCcwIcon size={12} />
                Restore
              </>
            ) : (
              <>
                <TrashIcon size={12} />
                Dismiss
              </>
            )}
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="panel-body">
      <OnboardingTip id="findings">
        Click any <strong>quote chip</strong> to spotlight it on the left. You can also <strong>select text</strong> in the original message to add a finding manually.
      </OnboardingTip>
      <div className="panel-toolbar">
        <div className="filter-pills" role="group" aria-label="Filter findings by category">
          {[
            { id: 'all', label: `Open (${confirmedActiveCount + unclearOpenCount + missingOpenCount})` },
            { id: 'confirmed', label: `Confirmed (${confirmedActiveCount})` },
            { id: 'unclear', label: `Unclear (${unclearOpenCount})` },
            { id: 'missing', label: `Missing (${missingOpenCount})` },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`pill-btn ${filter === opt.id ? 'pill-btn--active' : ''}`}
              onClick={() => setFilter(opt.id)}
            >
              {opt.label}
            </button>
          ))}
          {followUpCount > 0 && (
            <span className="badge badge--followup">{followUpCount} answered via reply</span>
          )}
        </div>

        <div className="inline-action-row">
          {dismissedCount > 0 && (
            <button
              type="button"
              className="btn btn--subtle btn--sm"
              onClick={() => setShowDismissed((v) => !v)}
            >
              {showDismissed ? 'Hide dismissed' : `Show dismissed (${dismissedCount})`}
            </button>
          )}
          <button type="button" className="btn btn--sm" onClick={() => setAddingMissing((v) => !v)}>
            <PlusIcon size={13} />
            Add missing decision
          </button>
        </div>
      </div>

      <div className="findings-search-row">
        <div className="search-input-wrap">
          <SearchIcon size={14} className="search-input-icon" />
          <input
            type="search"
            className="field-input"
            style={{ paddingLeft: '32px' }}
            placeholder="Search findings, quotes, or missing items…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search findings"
          />
        </div>
        <select
          className="field-select"
          style={{ width: 'auto', minWidth: '132px' }}
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          aria-label="Filter findings by priority"
        >
          <option value="all">All priorities</option>
          <option value="high">High priority</option>
          <option value="medium">Medium priority</option>
          <option value="low">Low priority</option>
        </select>
        {hasActiveSearchOrPriority && (
          <button
            type="button"
            className="btn btn--subtle btn--sm"
            onClick={() => {
              setSearchQuery('');
              setPriorityFilter('all');
            }}
          >
            Clear filters
          </button>
        )}
      </div>

      {addingMissing && (
        <form className="inline-form" onSubmit={submitNewMissing}>
          <strong style={{ fontSize: '13px' }}>Add a missing decision manually</strong>
          <input
            type="text"
            className="field-input"
            placeholder="e.g. Refund & return policy"
            value={newMissing.summary}
            onChange={(e) => setNewMissing((p) => ({ ...p, summary: e.target.value }))}
            required
          />
          <textarea
            className="field-textarea"
            placeholder="Why does this matter before starting work?"
            value={newMissing.whyItMatters}
            onChange={(e) => setNewMissing((p) => ({ ...p, whyItMatters: e.target.value }))}
          />
          <div className="inline-action-row">
            <select
              className="field-select"
              style={{ width: 'auto' }}
              value={newMissing.priority}
              onChange={(e) => setNewMissing((p) => ({ ...p, priority: e.target.value }))}
              aria-label="Priority"
            >
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </select>
            <button type="submit" className="btn btn--primary btn--sm">
              Add to Missing &amp; Questions
            </button>
            <button type="button" className="btn btn--subtle btn--sm" onClick={() => setAddingMissing(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {(filter === 'all' || filter === 'confirmed') && (
        <section className="findings-group" aria-label="Confirmed findings">
          <div className="findings-group__header">
            <div className="findings-group__title" style={{ color: 'var(--confirmed)' }}>
              <CheckCircleIcon size={16} />
              Confirmed ({confirmed.length})
            </div>
            <span className="muted">100% backed by verbatim quotes</span>
          </div>
          {confirmed.length === 0 ? (
            <p className="muted" style={{ padding: '6px 2px' }}>
              No explicit requirements extracted. Select any phrase in the original message to add one manually.
            </p>
          ) : (
            confirmed.map((item) => renderCard(item, 'confirmed'))
          )}
        </section>
      )}

      {(filter === 'all' || filter === 'unclear') && (
        <section className="findings-group" aria-label="Unclear findings">
          <div className="findings-group__header">
            <div className="findings-group__title" style={{ color: 'var(--unclear)' }}>
              <AlertTriangleIcon size={16} />
              Unclear &amp; Ambiguous ({unclear.length})
            </div>
            <span className="muted">Present in wording, decision left open</span>
          </div>
          {unclear.length === 0 ? (
            <p className="muted" style={{ padding: '6px 2px' }}>
              No vague phrases or scope tensions flagged.
            </p>
          ) : (
            unclear.map((item) => renderCard(item, 'unclear'))
          )}
        </section>
      )}

      {(filter === 'all' || filter === 'missing') && (
        <section className="findings-group" aria-label="Missing decisions">
          <div className="findings-group__header">
            <div className="findings-group__title" style={{ color: 'var(--missing)' }}>
              <HelpCircleIcon size={16} />
              Missing Decisions ({missingOpenCount} open{missing.length > missingOpenCount ? `, ${missing.length - missingOpenCount} answered/dismissed` : ''})
            </div>
            <span className="muted">Not stated — remains “To be confirmed”</span>
          </div>
          {missing.length === 0 ? (
            <p className="muted" style={{ padding: '6px 2px' }}>
              {hasActiveSearchOrPriority ? 'No missing decisions match your filter.' : 'No major missing decisions flagged.'}
            </p>
          ) : (
            missing.map((item) => renderCard(item, 'missing'))
          )}
        </section>
      )}

      {hasActiveSearchOrPriority && confirmed.length === 0 && unclear.length === 0 && missing.length === 0 && (
        <div className="card empty-state" style={{ padding: '24px' }}>
          <h3>No findings match “{searchQuery || priorityFilter}”</h3>
          <p>Try a shorter keyword or reset your priority filter.</p>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => {
              setSearchQuery('');
              setPriorityFilter('all');
              setFilter('all');
            }}
          >
            Clear all filters
          </button>
        </div>
      )}

      {review.rejectedFindings?.length > 0 && (
        <details className="card" style={{ padding: '12px 14px' }}>
          <summary style={{ cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>
            Evidence Gate Audit: {review.rejectedFindings.length} unverified candidate claim(s) blocked
          </summary>
          <div className="stack-sm" style={{ marginTop: '10px' }}>
            {review.rejectedFindings.map((rf, i) => (
              <div key={i} className="muted">
                Blocked <strong>{rf.summary}</strong> (attempted quote: “{rf.attemptedQuote}”) — {rf.reason}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
