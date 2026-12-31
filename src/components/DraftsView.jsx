import { useRef, useState } from 'react';
import { computeLiveStats } from '../utils/briefBuilder.js';
import { downloadFile, formatRelativeDate } from '../utils/storage.js';
import { DownloadIcon, FolderIcon, PlusIcon, SearchIcon, TrashIcon, UploadIcon } from './Icons.jsx';

export function DraftsView({
  drafts,
  storageStatus,
  onOpenDraft,
  onDuplicateDraft,
  onDeleteDraft,
  onClearAllDrafts,
  onImportDrafts,
  onStartNew,
}) {
  const [query, setQuery] = useState('');
  const fileInputRef = useRef(null);
  const isMongo = storageStatus?.mode === 'mongodb' && storageStatus?.connected;

  const filtered = drafts.filter((d) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      (d.projectTitle || '').toLowerCase().includes(q) ||
      (d.originalText || '').toLowerCase().includes(q)
    );
  });

  const handleExportAll = () => {
    downloadFile(
      'briefready-drafts-backup.json',
      JSON.stringify({ exportedAt: new Date().toISOString(), drafts }, null, 2),
      'application/json;charset=utf-8',
    );
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.drafts)
          ? parsed.drafts
          : parsed?.originalText
            ? [parsed]
            : [];
      if (list.length > 0) onImportDrafts(list);
    } catch {
      onImportDrafts(null);
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1>Saved Drafts</h1>
        <p>
          {isMongo
            ? 'Your saved brief reviews are mirrored to MongoDB and cached in this browser.'
            : 'Saved locally in your browser with no account required. Export a JSON backup anytime.'}
        </p>
      </div>

      <div className="card" style={{ padding: '12px 16px' }}>
        <div className="panel-toolbar">
          <div style={{ position: 'relative', flex: 1, minWidth: '220px', maxWidth: '380px' }}>
            <SearchIcon
              size={14}
              style={{
                position: 'absolute',
                left: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--ink-muted)',
              }}
            />
            <input
              type="search"
              className="field-input"
              style={{ paddingLeft: '32px' }}
              placeholder="Search drafts by title or request wording…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search saved drafts"
            />
          </div>

          <div className="inline-action-row">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              className="sr-only"
              onChange={handleImportFile}
            />
            <button type="button" className="btn btn--sm" onClick={() => fileInputRef.current?.click()}>
              <UploadIcon size={13} />
              Import JSON
            </button>
            {drafts.length > 0 && (
              <>
                <button type="button" className="btn btn--sm" onClick={handleExportAll}>
                  <DownloadIcon size={13} />
                  Export backup
                </button>
                <button
                  type="button"
                  className="btn btn--danger btn--sm"
                  onClick={() => {
                    if (window.confirm('Delete all saved drafts from this browser?')) {
                      onClearAllDrafts();
                    }
                  }}
                >
                  <TrashIcon size={13} />
                  Clear all
                </button>
              </>
            )}
            <button type="button" className="btn btn--primary btn--sm" onClick={onStartNew}>
              <PlusIcon size={13} />
              New review
            </button>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card empty-state">
          <FolderIcon size={28} />
          <h3>{drafts.length === 0 ? 'No saved drafts yet' : 'No matching drafts'}</h3>
          <p>
            {drafts.length === 0
              ? 'Analyze a client request in the workspace and click “Save draft” to revisit it later.'
              : 'Try a different search keyword.'}
          </p>
          {drafts.length === 0 && (
            <button type="button" className="btn btn--primary btn--sm" onClick={onStartNew}>
              Paste your first request
            </button>
          )}
        </div>
      ) : (
        <div className="drafts-grid">
          {filtered.map((draft) => {
            const stats = computeLiveStats(draft);
            return (
              <article key={draft.id} className="card draft-card">
                <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div className="draft-card__title">{draft.projectTitle || 'Untitled draft'}</div>
                  {draft.reviewedByHuman && <span className="badge badge--confirmed">Reviewed</span>}
                </div>

                <p className="draft-card__excerpt">{draft.originalText}</p>

                <div className="draft-card__counts">
                  <span className="badge badge--confirmed">{stats.confirmedCount} Confirmed</span>
                  <span className="badge badge--unclear">{stats.unclearCount} Unclear</span>
                  <span className="badge badge--missing">{stats.missingCount} Missing</span>
                </div>

                <div className="draft-card__footer">
                  <span className="muted">{formatRelativeDate(draft.updatedAt || draft.createdAt)}</span>
                  <div className="inline-action-row">
                    <button type="button" className="btn btn--subtle btn--sm" onClick={() => onDuplicateDraft(draft.id)}>
                      Duplicate
                    </button>
                    <button
                      type="button"
                      className="btn btn--subtle btn--sm"
                      style={{ color: 'var(--missing)' }}
                      onClick={() => onDeleteDraft(draft.id)}
                      aria-label={`Delete ${draft.projectTitle || 'draft'}`}
                    >
                      <TrashIcon size={13} />
                    </button>
                    <button type="button" className="btn btn--primary btn--sm" onClick={() => onOpenDraft(draft.id)}>
                      Open
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
