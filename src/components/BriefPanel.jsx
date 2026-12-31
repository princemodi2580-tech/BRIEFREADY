import { useMemo, useState } from 'react';
import { buildBriefMarkdown, buildBriefPlainText, deriveBriefFields } from '../utils/briefBuilder.js';
import { downloadFile, slugifyFilename } from '../utils/storage.js';
import { OnboardingTip } from './OnboardingTip.jsx';
import { CopyIcon, DownloadIcon, EditIcon, PrinterIcon, QuoteIcon, RotateCcwIcon } from './Icons.jsx';

export function BriefPanel({
  review,
  onOverrideBriefField,
  onResetBriefField,
  onToggleReviewed,
  onCopy,
  onSelectFinding,
}) {
  const [editingKey, setEditingKey] = useState(null);
  const [draftVal, setDraftVal] = useState('');
  const [mode, setMode] = useState('structured');

  const rows = useMemo(() => deriveBriefFields(review), [review]);
  const openUnclear = useMemo(
    () => (review.unclear || []).filter((u) => !u.dismissed && !u.resolvedAnswer?.trim()),
    [review.unclear],
  );
  const openMissing = useMemo(
    () => (review.missing || []).filter((m) => !m.dismissed && !m.resolvedAnswer?.trim()),
    [review.missing],
  );
  const tbcCount = rows.filter((r) => r.status === 'tbc').length;

  const markdown = useMemo(() => buildBriefMarkdown(review, rows), [review, rows]);
  const plainText = useMemo(() => buildBriefPlainText(review, rows), [review, rows]);

  const startEdit = (row) => {
    setEditingKey(row.key);
    setDraftVal(row.value);
  };

  const saveEdit = (key) => {
    onOverrideBriefField(key, draftVal);
    setEditingKey(null);
  };

  const handleDownloadMd = () => {
    downloadFile(`${slugifyFilename(review.projectTitle)}-brief.md`, markdown, 'text/markdown;charset=utf-8');
  };

  const handleDownloadJson = () => {
    downloadFile(
      `${slugifyFilename(review.projectTitle)}-review.json`,
      JSON.stringify({ ...review, generatedBriefRows: rows }, null, 2),
      'application/json;charset=utf-8',
    );
  };

  return (
    <div className="panel-body">
      <OnboardingTip id="brief">
        Only confirmed facts appear here — unresolved items stay <strong>“To be confirmed”</strong> until the client answers. Click <strong>Edit</strong> on any row or copy as Markdown.
      </OnboardingTip>
      <div className="panel-toolbar no-print">
        <div className="hl-toggles" role="group" aria-label="Brief display mode">
          <button
            type="button"
            className={`hl-toggle ${mode === 'structured' ? 'hl-toggle--active' : ''}`}
            onClick={() => setMode('structured')}
          >
            Editable Brief
          </button>
          <button
            type="button"
            className={`hl-toggle ${mode === 'markdown' ? 'hl-toggle--active' : ''}`}
            onClick={() => setMode('markdown')}
          >
            Markdown Preview
          </button>
        </div>

        <div className="inline-action-row">
          <button type="button" className="btn btn--primary btn--sm" onClick={() => onCopy(markdown, 'Brief copied as Markdown')}>
            <CopyIcon size={13} />
            Copy Markdown
          </button>
          <button type="button" className="btn btn--sm" onClick={() => onCopy(plainText, 'Brief copied as plain text')}>
            Copy Text
          </button>
          <button type="button" className="btn btn--sm" onClick={handleDownloadMd}>
            <DownloadIcon size={13} />
            .md
          </button>
          <button type="button" className="btn btn--sm" onClick={handleDownloadJson} title="Download full auditable JSON record">
            .json
          </button>
          <button type="button" className="btn btn--sm" onClick={() => window.print()}>
            <PrinterIcon size={13} />
            Print / PDF
          </button>
        </div>
      </div>

      <div className={`signoff-box no-print ${review.reviewedByHuman ? 'signoff-box--done' : ''}`}>
        <label className="signoff-label">
          <input
            type="checkbox"
            checked={Boolean(review.reviewedByHuman)}
            onChange={(e) => onToggleReviewed(e.target.checked)}
          />
          <span>
            {review.reviewedByHuman
              ? 'Reviewed — verified draft before sharing with client'
              : 'I have reviewed this draft and confirmed no assumptions were added'}
          </span>
        </label>
        <span className="badge badge--tbc">{tbcCount} field(s) “To be confirmed”</span>
      </div>

      {mode === 'markdown' ? (
        <div className="composer-preview-box">
          <div className="composer-preview-box__head">
            <strong style={{ fontSize: '13px' }}>Raw Markdown Output</strong>
            <span className="muted">Unresolved fields explicitly stay “To be confirmed”</span>
          </div>
          <pre style={{ maxHeight: '560px', fontFamily: 'var(--font-mono)', fontSize: '12.5px' }}>{markdown}</pre>
        </div>
      ) : (
        <div className="brief-doc">
          {rows.map((row) => (
            <section
              key={row.key}
              className={`brief-section ${row.status === 'tbc' ? 'brief-section--tbc' : ''}`}
            >
              <div className="brief-section__head">
                <span className="brief-section__label">{row.label}</span>
                <div className="inline-action-row no-print">
                  {row.status === 'confirmed' && <span className="badge badge--confirmed">Confirmed</span>}
                  {row.status === 'followup' && <span className="badge badge--followup">Follow-up confirmed</span>}
                  {row.status === 'edited' && <span className="badge badge--neutral">Edited by user</span>}
                  {row.status === 'tbc' && <span className="badge badge--tbc">To be confirmed</span>}

                  {editingKey !== row.key && (
                    <button
                      type="button"
                      className="btn btn--subtle btn--sm"
                      onClick={() => startEdit(row)}
                      aria-label={`Edit ${row.label}`}
                    >
                      <EditIcon size={12} />
                      Edit
                    </button>
                  )}
                  {row.isOverridden && (
                    <button
                      type="button"
                      className="btn btn--subtle btn--sm"
                      onClick={() => onResetBriefField(row.key)}
                      title="Revert to evidence-generated value"
                    >
                      <RotateCcwIcon size={12} />
                      Reset
                    </button>
                  )}
                </div>
              </div>

              {editingKey === row.key ? (
                <div className="inline-form">
                  <textarea
                    className="field-textarea"
                    value={draftVal}
                    onChange={(e) => setDraftVal(e.target.value)}
                    aria-label={`Edit value for ${row.label}`}
                  />
                  <div className="inline-action-row">
                    <button type="button" className="btn btn--primary btn--sm" onClick={() => saveEdit(row.key)}>
                      Save field
                    </button>
                    <button type="button" className="btn btn--subtle btn--sm" onClick={() => setEditingKey(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="brief-section__value">{row.value}</div>
              )}

              {row.quotes?.length > 0 && (
                <div className="row-wrap no-print" style={{ marginTop: '2px' }}>
                  {row.quotes.slice(0, 3).map((q, i) => (
                    <button
                      key={i}
                      type="button"
                      className="quote-chip"
                      style={{ fontSize: '11.5px', padding: '2px 8px' }}
                      onClick={() => {
                        const match = (review.confirmed || []).find((c) => c.sourceQuote === q);
                        if (match) onSelectFinding(match.id);
                      }}
                    >
                      <QuoteIcon size={10} />“{q}”
                    </button>
                  ))}
                </div>
              )}
            </section>
          ))}

          <section className="brief-section">
            <div className="brief-section__head">
              <span className="brief-section__label">Open Unclear Points ({openUnclear.length})</span>
              <span className="badge badge--unclear">Needs clarification</span>
            </div>
            {openUnclear.length === 0 ? (
              <div className="muted">No open ambiguous items.</div>
            ) : (
              <ul style={{ margin: '2px 0 0', paddingLeft: '18px', fontSize: '13.5px' }}>
                {openUnclear.map((u) => (
                  <li key={u.id} style={{ marginBottom: '4px' }}>
                    <strong>“{u.sourceQuote}”</strong> — {u.openDecision}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="brief-section brief-section--tbc">
            <div className="brief-section__head">
              <span className="brief-section__label">Open Missing Decisions ({openMissing.length})</span>
              <span className="badge badge--missing">Do not assume</span>
            </div>
            {openMissing.length === 0 ? (
              <div className="muted">All identified gaps are resolved or dismissed.</div>
            ) : (
              <ul style={{ margin: '2px 0 0', paddingLeft: '18px', fontSize: '13.5px' }}>
                {openMissing.map((m) => (
                  <li key={m.id} style={{ marginBottom: '4px' }}>
                    {m.summary} — <strong>To be confirmed</strong>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
