import { useEffect, useMemo, useState } from 'react';
import { computeLiveStats } from '../utils/briefBuilder.js';
import { BriefPanel } from './BriefPanel.jsx';
import { ChecklistPanel } from './ChecklistPanel.jsx';
import { FindingsPanel } from './FindingsPanel.jsx';
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  BookmarkIcon,
  CheckCircleIcon,
  ChecklistIcon,
  FileTextIcon,
  HelpCircleIcon,
  MessageSquareIcon,
  ShieldCheckIcon,
} from './Icons.jsx';
import { OriginalRequestPane } from './OriginalRequestPane.jsx';
import { QuestionsPanel } from './QuestionsPanel.jsx';

export function ReviewWorkbench({
  review,
  onUpdateReview,
  onSaveDraft,
  onEditOriginal,
  onNewRequest,
  onCopy,
  onAddManualQuoteFinding,
  onDismissToggle,
  onUpdateFinding,
  onReclassifyFinding,
  onResolveWithAnswer,
  onAddMissingItem,
  onOverrideBriefField,
  onResetBriefField,
  onToggleChecklistItem,
  onAddManualChecklistItem,
  onDeleteChecklistItem,
  onToggleQuestion,
  onBulkSelectQuestions,
  onEditQuestion,
  onAddCustomQuestion,
  onResolveFromQuestion,
  savedIndicator,
}) {
  const [activeTab, setActiveTab] = useState('findings');
  const [mobilePane, setMobilePane] = useState('review'); // 'source' | 'review'
  const [activeFindingId, setActiveFindingId] = useState(null);

  // Number keys 1-4 switch review tabs when not typing inside a form field
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
      const map = { '1': 'findings', '2': 'brief', '3': 'checklist', '4': 'questions' };
      if (map[e.key]) {
        setActiveTab(map[e.key]);
        setMobilePane('review');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const stats = useMemo(() => computeLiveStats(review), [review]);
  const selectedQuestionsCount = (review.questions || []).filter((q) => q.selected !== false).length;
  const checklistDoneCount = (review.checklist?.confirmed || []).filter((c) => c.checked).length;

  const workflowSteps = [
    { id: 'findings', num: 1, title: 'Inspect Findings', hint: `${stats.confirmedCount} quoted · ${stats.missingCount} missing`, done: activeTab !== 'findings' },
    { id: 'brief', num: 2, title: 'Review Brief', hint: review.reviewedByHuman ? 'Signed off' : `${stats.unresolvedBriefCount} TBC fields`, done: Boolean(review.reviewedByHuman) },
    { id: 'checklist', num: 3, title: 'Check Deliverables', hint: checklistDoneCount > 0 ? `${checklistDoneCount} checked` : 'Confirmed only', done: checklistDoneCount > 0 },
    { id: 'questions', num: 4, title: 'Send Questions', hint: `${selectedQuestionsCount} ready to copy`, done: stats.followUpCount > 0 },
  ];

  const handleSelectFinding = (findingId) => {
    setActiveFindingId(findingId);
    if (activeTab !== 'findings') setActiveTab('findings');
  };

  const readinessTone =
    stats.readiness === 'Ready for scoping'
      ? 'badge--confirmed'
      : stats.readiness === 'Needs clarification'
        ? 'badge--unclear'
        : 'badge--missing';

  return (
    <div className="workbench">
      {/* Top Action Bar */}
      <div className="card wb-topbar no-print">
        <div className="wb-title-block">
          <div className="wb-title-row">
            <input
              type="text"
              className="wb-title-input"
              value={review.projectTitle || ''}
              onChange={(e) => onUpdateReview((prev) => ({ ...prev, projectTitle: e.target.value }))}
              aria-label="Project draft title"
              placeholder="Untitled project brief"
            />
            <span className={`badge ${readinessTone}`}>{stats.readiness}</span>
            {stats.tensionsCount > 0 && (
              <span className="badge badge--tension">
                {stats.tensionsCount} tension{stats.tensionsCount > 1 ? 's' : ''} detected
              </span>
            )}
          </div>
          <div className="wb-meta-row">
            <span className="mono">{review.engine || 'BriefReady Evidence Engine'}</span>
            {review.processingMs != null && <span className="mono wb-meta-sep">{review.processingMs}ms</span>}
            {savedIndicator && <span className="wb-meta-sep">{savedIndicator}</span>}
          </div>
        </div>

        <div className="wb-actions">
          <button type="button" className="btn btn--sm" onClick={onEditOriginal}>
            <ArrowLeftIcon size={13} />
            Edit request
          </button>
          <button type="button" className="btn btn--sm" onClick={onNewRequest}>
            New request
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={onSaveDraft}>
            <BookmarkIcon size={13} />
            Save draft
          </button>
        </div>
      </div>

      {/* Guided 4-step workflow stepper */}
      <nav className="stepper-bar no-print" aria-label="Review workflow steps">
        {workflowSteps.map((step) => {
          const isCurrent = activeTab === step.id;
          return (
            <button
              key={step.id}
              type="button"
              className={`stepper-item ${isCurrent ? 'stepper-item--active' : ''} ${step.done && !isCurrent ? 'stepper-item--done' : ''}`}
              onClick={() => {
                setActiveTab(step.id);
                setMobilePane('review');
              }}
              aria-current={isCurrent ? 'step' : undefined}
            >
              <span className="stepper-item__num">{step.done && !isCurrent ? '✓' : step.num}</span>
              <span className="stepper-item__text">
                <strong>{step.title}</strong>
                <small>{step.hint}</small>
              </span>
            </button>
          );
        })}
      </nav>

      {/* Transparent Evidence Metrics Strip (matches proposal Round 3 measures!) */}
      <div className="metrics-strip no-print" role="region" aria-label="Review evidence summary">
        <div className="metric-box metric-box--confirmed">
          <span className="metric-box__label">
            <CheckCircleIcon size={13} />
            Confirmed
          </span>
          <span className="metric-box__value">{stats.confirmedCount}</span>
          <span className="metric-box__sub">verbatim quote backed</span>
        </div>

        <div className="metric-box metric-box--unclear">
          <span className="metric-box__label">
            <AlertTriangleIcon size={13} />
            Unclear
          </span>
          <span className="metric-box__value">{stats.unclearCount}</span>
          <span className="metric-box__sub">vague terms &amp; tensions</span>
        </div>

        <div className="metric-box metric-box--missing">
          <span className="metric-box__label">
            <HelpCircleIcon size={13} />
            Missing
          </span>
          <span className="metric-box__value">{stats.missingCount}</span>
          <span className="metric-box__sub">
            {stats.followUpCount > 0 ? `${stats.followUpCount} resolved via reply` : 'kept “To be confirmed”'}
          </span>
        </div>

        <div className="metric-box metric-box--verified">
          <span className="metric-box__label">
            <ShieldCheckIcon size={13} />
            Quote traceability
          </span>
          <span className="metric-box__value">{stats.traceabilityPercent}%</span>
          <span className="metric-box__sub">{stats.unsupportedFacts} unsupported facts</span>
        </div>

        <div className="metric-box">
          <span className="metric-box__label">Unresolved in brief</span>
          <span className="metric-box__value">{stats.unresolvedBriefCount}</span>
          <span className="metric-box__sub">fields marked TBC</span>
        </div>
      </div>

      {/* Mobile Pane Switcher */}
      <div className="mobile-pane-switch no-print" role="tablist" aria-label="Switch workbench pane">
        <button
          type="button"
          className={`btn btn--sm ${mobilePane === 'review' ? 'btn--primary' : ''}`}
          style={{ flex: 1 }}
          onClick={() => setMobilePane('review')}
        >
          Review Workspace
        </button>
        <button
          type="button"
          className={`btn btn--sm ${mobilePane === 'source' ? 'btn--primary' : ''}`}
          style={{ flex: 1 }}
          onClick={() => setMobilePane('source')}
        >
          Original Request
        </button>
      </div>

      {/* Split-View Workbench */}
      <div className="wb-split">
        <OriginalRequestPane
          originalText={review.originalText}
          confirmed={review.confirmed}
          unclear={review.unclear}
          activeFindingId={activeFindingId}
          onSelectFinding={(id) => {
            handleSelectFinding(id);
            setMobilePane('review');
          }}
          onAddManualQuoteFinding={onAddManualQuoteFinding}
          isHiddenMobile={mobilePane !== 'review' ? false : true}
        />

        <section
          className={`card right-pane ${mobilePane === 'source' ? 'wb-pane--hidden-mobile' : ''}`}
          aria-label="Structured review workspace"
        >
          <div className="tabs-bar no-print" role="tablist" aria-label="Workspace sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'findings'}
              className={`tab-btn ${activeTab === 'findings' ? 'tab-btn--active' : ''}`}
              onClick={() => setActiveTab('findings')}
            >
              <CheckCircleIcon size={15} />
              Findings
              <span className="tab-badge">{stats.confirmedCount + stats.unclearCount + stats.missingCount}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'brief'}
              className={`tab-btn ${activeTab === 'brief' ? 'tab-btn--active' : ''}`}
              onClick={() => setActiveTab('brief')}
            >
              <FileTextIcon size={15} />
              Project Brief
              {stats.unresolvedBriefCount > 0 && <span className="tab-badge">{stats.unresolvedBriefCount} TBC</span>}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'checklist'}
              className={`tab-btn ${activeTab === 'checklist' ? 'tab-btn--active' : ''}`}
              onClick={() => setActiveTab('checklist')}
            >
              <ChecklistIcon size={15} />
              Checklist
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'questions'}
              className={`tab-btn ${activeTab === 'questions' ? 'tab-btn--active' : ''}`}
              onClick={() => setActiveTab('questions')}
            >
              <MessageSquareIcon size={15} />
              Client Questions
              <span className="tab-badge">
                {(review.questions || []).filter((q) => q.selected !== false).length}
              </span>
            </button>
          </div>

          <div role="tabpanel">
            {activeTab === 'findings' && (
              <FindingsPanel
                review={review}
                activeFindingId={activeFindingId}
                onSelectFinding={(id) => {
                  setActiveFindingId(id);
                  if (window.innerWidth <= 1024) setMobilePane('source');
                }}
                onUpdateFinding={onUpdateFinding}
                onReclassifyFinding={onReclassifyFinding}
                onDismissToggle={onDismissToggle}
                onResolveWithAnswer={onResolveWithAnswer}
                onAddMissingItem={onAddMissingItem}
              />
            )}

            {activeTab === 'brief' && (
              <BriefPanel
                review={review}
                onOverrideBriefField={onOverrideBriefField}
                onResetBriefField={onResetBriefField}
                onToggleReviewed={(checked) =>
                  onUpdateReview((prev) => ({ ...prev, reviewedByHuman: checked }))
                }
                onCopy={onCopy}
                onSelectFinding={(id) => {
                  handleSelectFinding(id);
                  if (window.innerWidth <= 1024) setMobilePane('source');
                }}
              />
            )}

            {activeTab === 'checklist' && (
              <ChecklistPanel
                review={review}
                onToggleChecklistItem={onToggleChecklistItem}
                onAddManualChecklistItem={onAddManualChecklistItem}
                onDeleteChecklistItem={onDeleteChecklistItem}
                onSelectFinding={(id) => {
                  handleSelectFinding(id);
                  if (window.innerWidth <= 1024) setMobilePane('source');
                }}
                onCopy={onCopy}
              />
            )}

            {activeTab === 'questions' && (
              <QuestionsPanel
                review={review}
                onToggleQuestion={onToggleQuestion}
                onBulkSelectQuestions={onBulkSelectQuestions}
                onEditQuestion={onEditQuestion}
                onAddCustomQuestion={onAddCustomQuestion}
                onResolveFromQuestion={onResolveFromQuestion}
                onCopy={onCopy}
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
