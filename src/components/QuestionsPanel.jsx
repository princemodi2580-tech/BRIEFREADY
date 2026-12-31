import { useMemo, useState } from 'react';
import { buildClientMessage } from '../utils/briefBuilder.js';
import { OnboardingTip } from './OnboardingTip.jsx';
import { CheckCircleIcon, CopyIcon, EditIcon, PlusIcon } from './Icons.jsx';

export function QuestionsPanel({
  review,
  onToggleQuestion,
  onBulkSelectQuestions,
  onEditQuestion,
  onAddCustomQuestion,
  onResolveFromQuestion,
  onCopy,
}) {
  const [tone, setTone] = useState('email');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');
  const [replyingId, setReplyingId] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [customQ, setCustomQ] = useState('');

  // Map linked findings so questions automatically reflect dismissed or client-resolved state
  const findingMap = useMemo(() => {
    const map = new Map();
    for (const u of review.unclear || []) map.set(u.id, { ...u, status: 'unclear' });
    for (const m of review.missing || []) map.set(m.id, { ...m, status: 'missing' });
    return map;
  }, [review.unclear, review.missing]);

  const enrichedQuestions = useMemo(() => {
    return (review.questions || [])
      .map((q) => {
        const linked = q.linkedFindingId ? findingMap.get(q.linkedFindingId) : null;
        return {
          ...q,
          linkedDismissed: Boolean(linked?.dismissed),
          linkedResolved: Boolean(linked?.resolvedAnswer?.trim()),
          linkedAnswer: linked?.resolvedAnswer || '',
          linkedStatus: linked?.status || null,
          isSelected: q.selected !== false,
        };
      })
      .filter((q) => !q.linkedDismissed);
  }, [review.questions, findingMap]);

  const visibleQuestions = useMemo(() => {
    if (priorityFilter === 'all') return enrichedQuestions;
    return enrichedQuestions.filter((q) => q.priority === priorityFilter);
  }, [enrichedQuestions, priorityFilter]);

  const selectedOpenQuestions = useMemo(
    () => enrichedQuestions.filter((q) => q.isSelected && !q.linkedResolved),
    [enrichedQuestions],
  );

  const messagePreview = useMemo(
    () => buildClientMessage(review, selectedOpenQuestions, tone),
    [review, selectedOpenQuestions, tone],
  );

  const handleAddCustom = (e) => {
    e.preventDefault();
    if (!customQ.trim()) return;
    onAddCustomQuestion(customQ.trim());
    setCustomQ('');
  };

  const handleSaveReply = (q) => {
    onResolveFromQuestion(q, replyText.trim());
    setReplyingId(null);
    setReplyText('');
  };

  return (
    <div className="panel-body">
      <OnboardingTip id="questions">
        Pick a tone (Email, WhatsApp, or Bullets), copy the message, and send it. When the client answers, click <strong>Log client reply</strong> to update everything at once.
      </OnboardingTip>
      <div className="panel-toolbar">
        <div className="filter-pills" role="group" aria-label="Filter questions by priority">
          {[
            { id: 'all', label: `All (${enrichedQuestions.length})` },
            { id: 'high', label: `P1 High (${enrichedQuestions.filter((q) => q.priority === 'high').length})` },
            { id: 'medium', label: `P2 Medium (${enrichedQuestions.filter((q) => q.priority === 'medium').length})` },
            { id: 'low', label: `P3 Low (${enrichedQuestions.filter((q) => q.priority === 'low').length})` },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`pill-btn ${priorityFilter === opt.id ? 'pill-btn--active' : ''}`}
              onClick={() => setPriorityFilter(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="inline-action-row">
          <span className="muted">
            <strong>{selectedOpenQuestions.length}</strong> selected
          </span>
          {onBulkSelectQuestions && (
            <>
              <button
                type="button"
                className="btn btn--subtle btn--sm"
                onClick={() => onBulkSelectQuestions('all')}
              >
                Select all
              </button>
              <button
                type="button"
                className="btn btn--subtle btn--sm"
                onClick={() => onBulkSelectQuestions('high')}
              >
                High only
              </button>
              <button
                type="button"
                className="btn btn--subtle btn--sm"
                onClick={() => onBulkSelectQuestions('none')}
              >
                Clear
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Ready-to-Send Composer */}
      <section className="composer-preview-box" aria-label="Ready to send client message">
        <div className="composer-preview-box__head">
          <div className="hl-toggles" role="group" aria-label="Message format">
            {[
              { id: 'email', label: 'Email' },
              { id: 'chat', label: 'WhatsApp / Slack' },
              { id: 'bullets', label: 'Bullets Only' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                className={`hl-toggle ${tone === t.id ? 'hl-toggle--active' : ''}`}
                onClick={() => setTone(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="inline-action-row">
            {tone === 'email' && selectedOpenQuestions.length > 0 && (
              <button
                type="button"
                className="btn btn--sm"
                onClick={() =>
                  onCopy(
                    `Quick questions to confirm scope: ${review.projectTitle || 'your project'}`,
                    'Email subject line copied',
                  )
                }
              >
                Copy subject
              </button>
            )}
            <button
              type="button"
              className="btn btn--primary btn--sm"
              disabled={selectedOpenQuestions.length === 0}
              onClick={() => onCopy(messagePreview, `Copied ${selectedOpenQuestions.length} client question(s)`)}
            >
              <CopyIcon size={13} />
              Copy Message
            </button>
          </div>
        </div>
        {selectedOpenQuestions.length === 0 ? (
          <div style={{ padding: '14px' }} className="muted">
            Select at least one open question below to compose your client message.
          </div>
        ) : (
          <pre>{messagePreview}</pre>
        )}
      </section>

      {/* Prioritised Questions List */}
      <section className="findings-group" aria-label="Prioritised questions list">
        <div className="findings-group__header">
          <strong style={{ fontSize: '13.5px' }}>Prioritised Client Questions</strong>
          <span className="muted">Ordered by impact on scope, cost, schedule &amp; delivery</span>
        </div>

        {visibleQuestions.map((q) => (
          <div
            key={q.id}
            className={`question-card ${q.linkedResolved ? 'question-card--resolved' : q.isSelected ? 'question-card--selected' : ''}`}
          >
            <input
              type="checkbox"
              checked={q.isSelected && !q.linkedResolved}
              disabled={q.linkedResolved}
              onChange={() => onToggleQuestion(q.id)}
              aria-label={`Include question: ${q.text}`}
            />

            <div className="stack-sm" style={{ flex: 1, minWidth: 0 }}>
              <div className="row-wrap">
                <span className={`badge badge--${q.priority}`}>
                  {q.priority === 'high' ? 'P1 · High' : q.priority === 'low' ? 'P3 · Low' : 'P2 · Medium'}
                </span>
                {(q.impacts || []).map((imp) => (
                  <span key={imp} className="badge badge--neutral">
                    {imp}
                  </span>
                ))}
                {q.custom && <span className="badge badge--neutral">Custom</span>}
                {q.linkedResolved && <span className="badge badge--followup">Answered</span>}
              </div>

              {editingId === q.id ? (
                <div className="inline-form">
                  <textarea
                    className="field-textarea"
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    aria-label="Edit question text"
                  />
                  <div className="inline-action-row">
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={() => {
                        if (editText.trim()) onEditQuestion(q.id, editText.trim());
                        setEditingId(null);
                      }}
                    >
                      Save
                    </button>
                    <button type="button" className="btn btn--subtle btn--sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--ink)' }}>{q.text}</div>
              )}

              {q.whyItMatters && <p className="muted">Why it matters: {q.whyItMatters}</p>}

              {q.linkedResolved && (
                <div style={{ fontSize: '13px', color: 'var(--followup)' }}>
                  <strong>Client replied:</strong> {q.linkedAnswer}
                </div>
              )}

              {replyingId === q.id && (
                <div className="inline-form">
                  <textarea
                    className="field-textarea"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Paste or type what the client confirmed…"
                    aria-label="Record client reply"
                  />
                  <div className="inline-action-row">
                    <button type="button" className="btn btn--primary btn--sm" onClick={() => handleSaveReply(q)}>
                      Save &amp; update brief
                    </button>
                    <button
                      type="button"
                      className="btn btn--subtle btn--sm"
                      onClick={() => {
                        setReplyingId(null);
                        setReplyText('');
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="inline-action-row">
                {editingId !== q.id && !q.linkedResolved && (
                  <button
                    type="button"
                    className="btn btn--subtle btn--sm"
                    onClick={() => {
                      setEditingId(q.id);
                      setEditText(q.text);
                    }}
                  >
                    <EditIcon size={12} />
                    Edit wording
                  </button>
                )}
                {q.linkedFindingId && replyingId !== q.id && (
                  <button
                    type="button"
                    className="btn btn--subtle btn--sm"
                    style={{ color: 'var(--followup)' }}
                    onClick={() => {
                      setReplyingId(q.id);
                      setReplyText(q.linkedAnswer || '');
                    }}
                  >
                    <CheckCircleIcon size={12} />
                    {q.linkedResolved ? 'Edit client reply' : 'Log client reply'}
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </section>

      <form className="inline-action-row" onSubmit={handleAddCustom}>
        <input
          type="text"
          className="field-input"
          style={{ flex: 1, minWidth: '200px' }}
          placeholder="Add a custom question for your client…"
          value={customQ}
          onChange={(e) => setCustomQ(e.target.value)}
          aria-label="Add custom client question"
        />
        <button type="submit" className="btn btn--sm" disabled={!customQ.trim()}>
          <PlusIcon size={13} />
          Add question
        </button>
      </form>
    </div>
  );
}
