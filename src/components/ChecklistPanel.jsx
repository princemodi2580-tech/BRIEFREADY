import { useMemo, useState } from 'react';
import { buildChecklistMarkdown } from '../utils/briefBuilder.js';
import { OnboardingTip } from './OnboardingTip.jsx';
import { CheckCircleIcon, CopyIcon, HelpCircleIcon, PlusIcon, QuoteIcon, TrashIcon } from './Icons.jsx';

export function ChecklistPanel({
  review,
  onToggleChecklistItem,
  onAddManualChecklistItem,
  onDeleteChecklistItem,
  onSelectFinding,
  onCopy,
}) {
  const [newTask, setNewTask] = useState('');

  // Keep confirmed checklist strictly synchronized with non-dismissed confirmed items + manual user items
  const confirmedItems = useMemo(() => {
    const activeConfirmedIds = new Set((review.confirmed || []).filter((c) => !c.dismissed).map((c) => c.id));
    const list = (review.checklist?.confirmed || []).filter((it) => {
      if (it.origin === 'manual') return true;
      return !it.linkedFindingId || activeConfirmedIds.has(it.linkedFindingId);
    });
    // Include any newly added/reclassified confirmed deliverables/features not yet in checklist
    const presentLinked = new Set(list.map((it) => it.linkedFindingId).filter(Boolean));
    for (const c of review.confirmed || []) {
      if (
        !c.dismissed &&
        (c.isDeliverable || c.category === 'deliverable' || c.category === 'feature') &&
        !presentLinked.has(c.id)
      ) {
        list.push({
          id: `auto-${c.id}`,
          text: c.summary,
          sourceQuote: c.sourceQuote,
          linkedFindingId: c.id,
          origin: 'confirmed_request',
          checked: false,
        });
      }
    }
    return list;
  }, [review.checklist, review.confirmed]);

  // Blocked / unresolved items stay strictly separate so unconfirmed scope is never mixed in
  const unresolvedItems = useMemo(() => {
    const missingOpen = (review.missing || []).filter((m) => !m.dismissed && !m.resolvedAnswer?.trim());
    const unclearOpen = (review.unclear || []).filter(
      (u) => !u.dismissed && !u.resolvedAnswer?.trim() && (u.category === 'hedging' || u.category === 'tension'),
    );
    return [
      ...missingOpen.map((m) => ({
        id: m.id,
        text: `${m.summary} — To be confirmed`,
        priority: m.priority,
        kind: 'Missing decision',
      })),
      ...unclearOpen.map((u) => ({
        id: u.id,
        text: `${u.summary} — clarify before adding`,
        priority: u.priority,
        kind: u.category === 'tension' ? 'Scope tension' : 'Tentative / optional',
      })),
    ];
  }, [review.missing, review.unclear]);

  const doneCount = confirmedItems.filter((it) => it.checked).length;
  const pct = confirmedItems.length > 0 ? Math.round((doneCount / confirmedItems.length) * 100) : 0;

  const handleAdd = (e) => {
    e.preventDefault();
    if (!newTask.trim()) return;
    onAddManualChecklistItem(newTask.trim());
    setNewTask('');
  };

  return (
    <div className="panel-body">
      <OnboardingTip id="checklist">
        Keep confirmed work separate from open gaps. Items in <strong>Unresolved / Blocked Scope</strong> automatically clear once you log a client answer.
      </OnboardingTip>
      <div className="panel-toolbar">
        <div>
          <strong style={{ fontSize: '14px' }}>Deliverables &amp; Readiness Checklist</strong>
          <p className="muted">Confirmed deliverables only — unresolved scope is isolated below.</p>
        </div>
        <button
          type="button"
          className="btn btn--sm"
          onClick={() => onCopy(buildChecklistMarkdown(confirmedItems, unresolvedItems), 'Checklist copied as Markdown')}
        >
          <CopyIcon size={13} />
          Copy Checklist
        </button>
      </div>

      {confirmedItems.length > 0 && (
        <div className="progress-wrap">
          <div className="progress-meta">
            <span>Confirmed items completed</span>
            <span className="mono">
              {doneCount}/{confirmedItems.length} ({pct}%)
            </span>
          </div>
          <div className="progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      <section className="findings-group" aria-label="Confirmed deliverables checklist">
        <div className="findings-group__header">
          <div className="findings-group__title" style={{ color: 'var(--confirmed)' }}>
            <CheckCircleIcon size={16} />
            Confirmed Deliverables &amp; Features ({confirmedItems.length})
          </div>
        </div>

        {confirmedItems.length === 0 ? (
          <div className="muted" style={{ padding: '8px 2px' }}>
            No confirmed deliverables yet. Confirm scope with the client before starting delivery tasks.
          </div>
        ) : (
          confirmedItems.map((item) => (
            <div key={item.id} className={`checklist-row ${item.checked ? 'checklist-row--done' : ''}`}>
              <input
                type="checkbox"
                checked={Boolean(item.checked)}
                onChange={() => onToggleChecklistItem(item.id, item)}
                aria-label={`Mark "${item.text}" complete`}
              />
              <div className="checklist-row__content">
                <span className="checklist-row__text">{item.text}</span>
                <div className="row-wrap">
                  {item.origin === 'manual' ? (
                    <span className="badge badge--neutral">Added manually by reviewer</span>
                  ) : item.sourceQuote ? (
                    <button
                      type="button"
                      className="quote-chip"
                      style={{ fontSize: '11.5px', padding: '2px 8px' }}
                      onClick={() => item.linkedFindingId && onSelectFinding(item.linkedFindingId)}
                    >
                      <QuoteIcon size={10} />“{item.sourceQuote}”
                    </button>
                  ) : null}
                </div>
              </div>
              {item.origin === 'manual' && (
                <button
                  type="button"
                  className="btn btn--subtle btn--sm"
                  onClick={() => onDeleteChecklistItem(item.id)}
                  aria-label={`Remove "${item.text}"`}
                >
                  <TrashIcon size={13} />
                </button>
              )}
            </div>
          ))
        )}

        <form className="inline-action-row" style={{ marginTop: '4px' }} onSubmit={handleAdd}>
          <input
            type="text"
            className="field-input"
            style={{ flex: 1, minWidth: '190px' }}
            placeholder="Add a custom delivery task (labelled manual)…"
            value={newTask}
            onChange={(e) => setNewTask(e.target.value)}
            aria-label="Add custom checklist task"
          />
          <button type="submit" className="btn btn--sm" disabled={!newTask.trim()}>
            <PlusIcon size={13} />
            Add task
          </button>
        </form>
      </section>

      <section className="findings-group" aria-label="Unresolved or blocked scope">
        <div className="findings-group__header">
          <div className="findings-group__title" style={{ color: 'var(--missing)' }}>
            <HelpCircleIcon size={16} />
            Unresolved / Blocked Scope ({unresolvedItems.length})
          </div>
          <span className="muted">Do NOT start until client confirms</span>
        </div>

        {unresolvedItems.length === 0 ? (
          <div className="muted" style={{ padding: '8px 2px' }}>
            All flagged scope gaps have been resolved.
          </div>
        ) : (
          unresolvedItems.map((item) => (
            <div key={item.id} className="checklist-row checklist-row--blocked">
              <div className="checklist-row__content">
                <span className="checklist-row__text" style={{ color: 'var(--missing)' }}>
                  {item.text}
                </span>
                <div className="row-wrap">
                  <span className="badge badge--missing">{item.kind}</span>
                  {item.priority && <span className={`badge badge--${item.priority}`}>{item.priority}</span>}
                </div>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
