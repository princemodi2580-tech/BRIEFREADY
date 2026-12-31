import { useCallback, useEffect, useRef, useState } from 'react';
import { DraftsView } from './components/DraftsView.jsx';
import { Footer } from './components/Footer.jsx';
import { Header } from './components/Header.jsx';
import { HowItWorksView } from './components/HowItWorksView.jsx';
import { InputView } from './components/InputView.jsx';
import { ReviewWorkbench } from './components/ReviewWorkbench.jsx';
import { ShortcutsModal } from './components/ShortcutsModal.jsx';
import { Toast } from './components/Toast.jsx';
import { TrustPrivacyView } from './components/TrustPrivacyView.jsx';
import { SAMPLE_REQUESTS as FALLBACK_SAMPLES } from './utils/samples.js';
import {
  clearLocalDrafts,
  deleteDraftOnServer,
  loadInputDraft,
  loadLocalDrafts,
  loadTheme,
  saveInputDraft,
  saveLocalDrafts,
  saveTheme,
  syncDraftToServer,
} from './utils/storage.js';

function makeId(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const [page, setPage] = useState('workspace'); // 'workspace' | 'drafts' | 'how' | 'trust'
  const [theme, setTheme] = useState(loadTheme);
  const [samples, setSamples] = useState(FALLBACK_SAMPLES);
  const [storageStatus, setStorageStatus] = useState({ mode: 'local_only', connected: false });
  const [engineStatus, setEngineStatus] = useState(null);

  const [requestText, setRequestText] = useState(loadInputDraft);
  const [review, setReview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savedIndicator, setSavedIndicator] = useState('');

  const [drafts, setDrafts] = useState(loadLocalDrafts);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const autosaveTimerRef = useRef(null);
  const lastAutosavedRef = useRef(null);

  // Apply theme to document
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  // Fetch API health & samples on startup (gracefully degrades if server offline)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [healthRes, samplesRes] = await Promise.all([
          fetch('/api/health'),
          fetch('/api/samples'),
        ]);
        if (!cancelled && healthRes.ok) {
          const health = await healthRes.json();
          if (health.storage) setStorageStatus(health.storage);
          if (health.engine) setEngineStatus(health.engine);
        }
        if (!cancelled && samplesRes.ok) {
          const data = await samplesRes.json();
          if (Array.isArray(data?.samples) && data.samples.length > 0) {
            setSamples(data.samples);
          }
        }
      } catch {
        // Fallback samples remain available
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist drafts array whenever it changes
  useEffect(() => {
    saveLocalDrafts(drafts);
  }, [drafts]);

  // Persist in-progress pasted request text so accidental refreshes never lose work
  useEffect(() => {
    const t = setTimeout(() => saveInputDraft(requestText), 300);
    return () => clearTimeout(t);
  }, [requestText]);

  // Auto-save active review into local Drafts (debounced 900ms after edits)
  useEffect(() => {
    if (!review) return;
    if (lastAutosavedRef.current === review.updatedAt) return;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      lastAutosavedRef.current = review.updatedAt;
      setDrafts((prev) => {
        const exists = prev.some((d) => d.id === review.id);
        return exists
          ? [review, ...prev.filter((d) => d.id !== review.id)]
          : [review, ...prev];
      });
      setSavedIndicator('Auto-saved locally');
    }, 900);
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [review]);

  const showToast = useCallback((message, actionLabel = null, onAction = null) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, actionLabel, onAction });
    toastTimerRef.current = setTimeout(() => setToast(null), actionLabel ? 5000 : 2800);
  }, []);

  const handleCopy = useCallback(
    async (text, successMsg = 'Copied to clipboard') => {
      try {
        await navigator.clipboard.writeText(text);
        showToast(successMsg);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        showToast(successMsg);
      }
    },
    [showToast],
  );

  // Main Analyze Action (accepts optional override text for instant one-click demo)
  const handleAnalyze = async (overrideText) => {
    const textToAnalyze = typeof overrideText === 'string' ? overrideText : requestText;
    const trimmed = textToAnalyze.trim();
    if (trimmed.length < 8) {
      setError('Please paste at least 8 characters describing the project request.');
      return;
    }
    if (typeof overrideText === 'string') {
      setRequestText(overrideText);
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: textToAnalyze }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not analyse this request. Please try again.');
        return;
      }

      const now = new Date().toISOString();
      const newReview = {
        ...data,
        id: makeId('draft'),
        createdAt: now,
        updatedAt: now,
        reviewedByHuman: false,
        briefOverrides: {},
      };
      setReview(newReview);
      setSavedIndicator('Auto-saving…');
      setPage('workspace');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setError('Unable to reach the BriefReady analysis API. Check that the server is running and try again.');
    } finally {
      setLoading(false);
    }
  };

  // Helper to update current review safely and mark dirty
  const updateReview = useCallback((updater) => {
    setReview((prev) => {
      if (!prev) return prev;
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return { ...next, updatedAt: new Date().toISOString() };
    });
    setSavedIndicator('Unsaved changes');
  }, []);

  // Keyboard shortcuts: '?' toggles help modal, Esc closes it, Ctrl+S saves active draft
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && shortcutsOpen) {
        setShortcutsOpen(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && review) {
        e.preventDefault();
        handleSaveDraft();
        return;
      }
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Drafts Management
  const handleSaveDraft = async () => {
    if (!review) return;
    const now = new Date().toISOString();
    const record = { ...review, updatedAt: now, createdAt: review.createdAt || now };
    setDrafts((prev) => {
      const exists = prev.some((d) => d.id === record.id);
      return exists
        ? [record, ...prev.filter((d) => d.id !== record.id)]
        : [record, ...prev];
    });
    const serverRes = await syncDraftToServer(record);
    setSavedIndicator(serverRes.persistedServer ? 'Saved to MongoDB & browser' : 'Saved locally');
    showToast(serverRes.persistedServer ? 'Draft saved to MongoDB & browser' : 'Draft saved locally in your browser');
  };

  const handleOpenDraft = (id) => {
    const found = drafts.find((d) => d.id === id);
    if (!found) return;
    lastAutosavedRef.current = found.updatedAt;
    setReview(found);
    setRequestText(found.originalText || '');
    setSavedIndicator('Auto-saved locally');
    setPage('workspace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDuplicateDraft = (id) => {
    const found = drafts.find((d) => d.id === id);
    if (!found) return;
    const now = new Date().toISOString();
    const copy = {
      ...structuredClone(found),
      id: makeId('draft'),
      projectTitle: `${found.projectTitle || 'Draft'} (copy)`,
      createdAt: now,
      updatedAt: now,
    };
    setDrafts((prev) => [copy, ...prev]);
    showToast('Draft duplicated');
  };

  const handleDeleteDraft = (id) => {
    const target = drafts.find((d) => d.id === id);
    if (!target) return;
    setDrafts((prev) => prev.filter((d) => d.id !== id));
    deleteDraftOnServer(id);
    showToast('Draft deleted', 'Undo', () => {
      setDrafts((prev) => [target, ...prev]);
    });
  };

  const handleClearAllDrafts = () => {
    setDrafts([]);
    clearLocalDrafts();
    showToast('All local drafts cleared');
  };

  const handleImportDrafts = (list) => {
    if (!list) {
      showToast('Could not read JSON file — check format');
      return;
    }
    const sanitized = list
      .filter((d) => d && typeof d.originalText === 'string')
      .map((d) => ({
        ...d,
        id: d.id || makeId('draft'),
        updatedAt: d.updatedAt || new Date().toISOString(),
      }));
    if (sanitized.length === 0) {
      showToast('No valid BriefReady drafts found in file');
      return;
    }
    setDrafts((prev) => {
      const existingIds = new Set(prev.map((p) => p.id));
      const fresh = sanitized.filter((s) => !existingIds.has(s.id));
      return [...fresh, ...prev];
    });
    showToast(`Imported ${sanitized.length} draft(s)`);
  };

  // Review Mutation Handlers (Human Oversight!)
  const handleAddManualQuoteFinding = (status, quote, startOffset, endOffset) => {
    const newId = makeId(status === 'confirmed' ? 'mc' : 'mu');
    updateReview((prev) => {
      if (status === 'confirmed') {
        const entry = {
          id: newId,
          fieldKey: `manual_${newId}`,
          category: 'feature',
          summary: quote.length > 68 ? `${quote.slice(0, 68)}…` : quote,
          detail: 'Added manually from the original request by human reviewer.',
          sourceQuote: quote,
          startOffset,
          endOffset,
          verifiedQuote: true,
          isDeliverable: false,
          origin: 'original_request',
        };
        return { ...prev, confirmed: [entry, ...(prev.confirmed || [])] };
      }
      const entry = {
        id: newId,
        fieldKey: `manual_${newId}`,
        category: 'vague_scope',
        summary: `Needs clarification: "${quote.length > 48 ? `${quote.slice(0, 48)}…` : quote}"`,
        openDecision: 'Flagged manually by human reviewer for client confirmation.',
        sourceQuote: quote,
        startOffset,
        endOffset,
        verifiedQuote: true,
        priority: 'medium',
        impacts: ['Scope'],
        origin: 'original_request',
      };
      const newQ = {
        id: makeId('mq'),
        linkedFindingId: newId,
        fieldKey: entry.fieldKey,
        text: `Could you clarify what you meant by "${quote}"?`,
        whyItMatters: entry.openDecision,
        priority: 'medium',
        impacts: ['Scope'],
        impactScore: 65,
        custom: true,
        selected: true,
      };
      return {
        ...prev,
        unclear: [entry, ...(prev.unclear || [])],
        questions: [newQ, ...(prev.questions || [])],
      };
    });
    showToast(`Added "${quote.slice(0, 28)}${quote.length > 28 ? '…' : ''}" to ${status === 'confirmed' ? 'Confirmed' : 'Unclear'}`);
  };

  const handleUpdateFinding = (status, id, updates) => {
    updateReview((prev) => ({
      ...prev,
      [status]: (prev[status] || []).map((it) => (it.id === id ? { ...it, ...updates } : it)),
    }));
  };

  const handleReclassifyFinding = (fromStatus, toStatus, id) => {
    updateReview((prev) => {
      const target = (prev[fromStatus] || []).find((it) => it.id === id);
      if (!target) return prev;
      const converted =
        toStatus === 'confirmed'
          ? {
              ...target,
              status: 'confirmed',
              category: target.category === 'tension' ? 'constraint' : 'feature',
              detail: target.openDecision || target.detail || 'Confirmed by human reviewer.',
            }
          : {
              ...target,
              status: 'unclear',
              category: 'vague_scope',
              openDecision: target.detail || target.openDecision || 'Reclassified as unclear by reviewer.',
              priority: target.priority || 'medium',
              impacts: target.impacts || ['Scope'],
            };
      return {
        ...prev,
        [fromStatus]: (prev[fromStatus] || []).filter((it) => it.id !== id),
        [toStatus]: [converted, ...(prev[toStatus] || [])],
      };
    });
    showToast(`Moved item to ${toStatus === 'confirmed' ? 'Confirmed' : 'Unclear'}`);
  };

  const handleDismissToggle = (status, id) => {
    const current = (review?.[status] || []).find((it) => it.id === id);
    const nextDismissed = !current?.dismissed;
    updateReview((prev) => ({
      ...prev,
      [status]: (prev[status] || []).map((it) => (it.id === id ? { ...it, dismissed: nextDismissed } : it)),
    }));
    if (nextDismissed) {
      showToast('Finding dismissed', 'Undo', () => {
        updateReview((prev) => ({
          ...prev,
          [status]: (prev[status] || []).map((it) => (it.id === id ? { ...it, dismissed: false } : it)),
        }));
      });
    }
  };

  const handleResolveWithAnswer = (status, id, answer) => {
    updateReview((prev) => ({
      ...prev,
      [status]: (prev[status] || []).map((it) =>
        it.id === id ? { ...it, resolvedAnswer: answer } : it,
      ),
    }));
    showToast(answer ? 'Follow-up answer recorded & brief updated' : 'Cleared follow-up answer');
  };

  const handleAddMissingItem = ({ summary, whyItMatters, priority }) => {
    const mid = makeId('mm');
    const qid = makeId('mq');
    updateReview((prev) => ({
      ...prev,
      missing: [
        {
          id: mid,
          fieldKey: `custom_${mid}`,
          category: 'scope',
          summary: summary.trim(),
          whyItMatters: whyItMatters.trim() || 'Added manually during scope review.',
          priority,
          impacts: ['Scope'],
          status: 'missing',
          sourceQuote: null,
          value: null,
          briefValue: 'To be confirmed',
          origin: 'manual_gap',
        },
        ...(prev.missing || []),
      ],
      questions: [
        {
          id: qid,
          linkedFindingId: mid,
          fieldKey: `custom_${mid}`,
          text: `Could you clarify: ${summary.trim()}?`,
          whyItMatters: whyItMatters.trim() || 'Added manually during scope review.',
          priority,
          impacts: ['Scope'],
          impactScore: priority === 'high' ? 88 : priority === 'low' ? 40 : 65,
          custom: true,
          selected: true,
        },
        ...(prev.questions || []),
      ],
    }));
    showToast('Added missing decision and client question');
  };

  const handleOverrideBriefField = (key, value) => {
    updateReview((prev) => ({
      ...prev,
      briefOverrides: { ...(prev.briefOverrides || {}), [key]: value },
    }));
    showToast('Brief field updated');
  };

  const handleResetBriefField = (key) => {
    updateReview((prev) => {
      const nextOverrides = { ...(prev.briefOverrides || {}) };
      delete nextOverrides[key];
      return { ...prev, briefOverrides: nextOverrides };
    });
    showToast('Reverted field to evidence-generated text');
  };

  const handleToggleChecklistItem = (id, itemObj) => {
    updateReview((prev) => {
      const existing = prev.checklist?.confirmed || [];
      const found = existing.some((it) => it.id === id);
      const nextConfirmed = found
        ? existing.map((it) => (it.id === id ? { ...it, checked: !it.checked } : it))
        : [...existing, { ...itemObj, checked: true }];
      return {
        ...prev,
        checklist: { ...(prev.checklist || {}), confirmed: nextConfirmed },
      };
    });
  };

  const handleAddManualChecklistItem = (text) => {
    updateReview((prev) => ({
      ...prev,
      checklist: {
        ...(prev.checklist || {}),
        confirmed: [
          ...(prev.checklist?.confirmed || []),
          { id: makeId('mchk'), text, sourceQuote: null, origin: 'manual', checked: false },
        ],
      },
    }));
  };

  const handleDeleteChecklistItem = (id) => {
    updateReview((prev) => ({
      ...prev,
      checklist: {
        ...(prev.checklist || {}),
        confirmed: (prev.checklist?.confirmed || []).filter((it) => it.id !== id),
      },
    }));
  };

  const handleToggleQuestion = (id) => {
    updateReview((prev) => ({
      ...prev,
      questions: (prev.questions || []).map((q) =>
        q.id === id ? { ...q, selected: q.selected === false ? true : false } : q,
      ),
    }));
  };

  const handleBulkSelectQuestions = (mode) => {
    updateReview((prev) => ({
      ...prev,
      questions: (prev.questions || []).map((q) => {
        if (mode === 'all') return { ...q, selected: true };
        if (mode === 'none') return { ...q, selected: false };
        if (mode === 'high') return { ...q, selected: q.priority === 'high' };
        return q;
      }),
    }));
  };

  const handleEditQuestion = (id, text) => {
    updateReview((prev) => ({
      ...prev,
      questions: (prev.questions || []).map((q) => (q.id === id ? { ...q, text } : q)),
    }));
  };

  const handleAddCustomQuestion = (text) => {
    updateReview((prev) => ({
      ...prev,
      questions: [
        ...(prev.questions || []),
        {
          id: makeId('cq'),
          text,
          whyItMatters: 'Added manually by reviewer.',
          priority: 'medium',
          impacts: ['Scope'],
          custom: true,
          selected: true,
        },
      ],
    }));
    showToast('Custom question added');
  };

  const handleResolveFromQuestion = (q, answer) => {
    if (!q.linkedFindingId) return;
    const isMissing = (review?.missing || []).some((m) => m.id === q.linkedFindingId);
    handleResolveWithAnswer(isMissing ? 'missing' : 'unclear', q.linkedFindingId, answer);
  };

  const isWideWorkbench = page === 'workspace' && Boolean(review);

  return (
    <div className="app-shell">
      <Header
        page={page}
        onNavigate={(next) => {
          setPage(next);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        draftsCount={drafts.length}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        storageStatus={storageStatus}
      />

      <main id="main-content" className={`main-content ${isWideWorkbench ? 'main-content--wide' : ''}`}>
        {page === 'workspace' && !review && (
          <InputView
            requestText={requestText}
            onChangeText={(val) => {
              setRequestText(val);
              if (error) setError('');
            }}
            onAnalyze={() => handleAnalyze()}
            onTryDemo={(sampleText) => handleAnalyze(sampleText)}
            loading={loading}
            error={error}
            samples={samples}
            recentDrafts={drafts}
            onOpenDraft={handleOpenDraft}
            onGoDrafts={() => setPage('drafts')}
          />
        )}

        {page === 'workspace' && review && (
          <ReviewWorkbench
            review={review}
            onUpdateReview={updateReview}
            onSaveDraft={handleSaveDraft}
            onEditOriginal={() => {
              setRequestText(review.originalText || '');
              setReview(null);
            }}
            onNewRequest={() => {
              setReview(null);
              setRequestText('');
              setError('');
            }}
            onCopy={handleCopy}
            onAddManualQuoteFinding={handleAddManualQuoteFinding}
            onDismissToggle={handleDismissToggle}
            onUpdateFinding={handleUpdateFinding}
            onReclassifyFinding={handleReclassifyFinding}
            onResolveWithAnswer={handleResolveWithAnswer}
            onAddMissingItem={handleAddMissingItem}
            onOverrideBriefField={handleOverrideBriefField}
            onResetBriefField={handleResetBriefField}
            onToggleChecklistItem={handleToggleChecklistItem}
            onAddManualChecklistItem={handleAddManualChecklistItem}
            onDeleteChecklistItem={handleDeleteChecklistItem}
            onToggleQuestion={handleToggleQuestion}
            onBulkSelectQuestions={handleBulkSelectQuestions}
            onEditQuestion={handleEditQuestion}
            onAddCustomQuestion={handleAddCustomQuestion}
            onResolveFromQuestion={handleResolveFromQuestion}
            savedIndicator={savedIndicator}
          />
        )}

        {page === 'drafts' && (
          <DraftsView
            drafts={drafts}
            storageStatus={storageStatus}
            onOpenDraft={handleOpenDraft}
            onDuplicateDraft={handleDuplicateDraft}
            onDeleteDraft={handleDeleteDraft}
            onClearAllDrafts={handleClearAllDrafts}
            onImportDrafts={handleImportDrafts}
            onStartNew={() => {
              setReview(null);
              setPage('workspace');
            }}
          />
        )}

        {page === 'how' && (
          <HowItWorksView
            onStartWorkspace={() => {
              setPage('workspace');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {page === 'trust' && (
          <TrustPrivacyView engineStatus={engineStatus} storageStatus={storageStatus} />
        )}
      </main>

      <Footer onNavigate={(next) => setPage(next)} />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
