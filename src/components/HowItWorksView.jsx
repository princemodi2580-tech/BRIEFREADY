import { useState } from 'react';
import { ArrowRightIcon, CheckCircleIcon, ShieldCheckIcon } from './Icons.jsx';

const PIPELINE = [
  { num: '01', title: 'Paste', desc: 'Original wording is preserved verbatim with zero rewriting or truncation.' },
  { num: '02', title: 'Analyze', desc: 'Python NLP module extracts deliverables, features, constraints, exclusions, vague phrases & tensions.' },
  { num: '03', title: 'Verify Gate', desc: 'Strict validator proves every Confirmed/Unclear quote exists verbatim at exact character offsets.' },
  { num: '04', title: 'Refine', desc: 'Human reviewer edits, reclassifies, dismisses, selects text manually, or logs client replies.' },
  { num: '05', title: 'Send & Ship', desc: 'Copy an evidence-backed draft brief, confirmed-only checklist, or prioritised questions.' },
];

export function HowItWorksView({ onStartWorkspace }) {
  const [benchmark, setBenchmark] = useState(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  const runLiveVerification = async () => {
    setRunning(true);
    setError('');
    try {
      const res = await fetch('/api/benchmark');
      if (!res.ok) throw new Error('Could not reach benchmark endpoint.');
      const data = await res.json();
      setBenchmark(data);
    } catch (err) {
      setError(err.message || 'Verification failed. Ensure the API server is running.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1>How BriefReady Works</h1>
        <p>
          BriefReady is not a text summariser that invents confident-sounding specs. It is an{' '}
          <strong>evidence-first requirement clarification workbench</strong> designed to make uncertainty visible before
          estimation or coding begins.
        </p>
      </div>

      <section className="stack-sm">
        <strong style={{ fontSize: '14px' }}>End-to-End Architecture Pipeline</strong>
        <div className="pipeline-grid">
          {PIPELINE.map((step) => (
            <div key={step.num} className="pipeline-step">
              <span className="pipeline-step__num">STEP {step.num}</span>
              <span className="pipeline-step__title">{step.title}</span>
              <p>{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
          <div className="stack-sm" style={{ gap: '2px' }}>
            <div className="row-wrap">
              <ShieldCheckIcon size={18} style={{ color: 'var(--accent)' }} />
              <h2 style={{ fontSize: '16px' }}>The Hardest Technical Challenge: Evidence Gate</h2>
            </div>
            <p className="muted" style={{ fontSize: '13.5px' }}>
              Test the live quote verifier across all 5 anonymised sample requests—plus watch it block a fabricated
              “$5,000 budget” claim and scrub an assumed missing field back to “To be confirmed”.
            </p>
          </div>
          <button
            type="button"
            className="btn btn--primary"
            onClick={runLiveVerification}
            disabled={running}
          >
            {running ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Running checks…
              </>
            ) : (
              <>
                Run Live Verification
                <ArrowRightIcon size={15} />
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="composer-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        {benchmark && (
          <div className="stack-md" style={{ marginTop: '4px' }}>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Sample Request</th>
                    <th>Confirmed</th>
                    <th>Unclear</th>
                    <th>Missing</th>
                    <th>Tensions</th>
                    <th>Traceability</th>
                    <th>Unsupported Facts</th>
                    <th>Readiness</th>
                  </tr>
                </thead>
                <tbody>
                  {benchmark.samples.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.title}</strong>
                        <div className="muted">{row.tag}</div>
                      </td>
                      <td className="mono">{row.confirmed}</td>
                      <td className="mono">{row.unclear}</td>
                      <td className="mono">{row.missing}</td>
                      <td className="mono">{row.tensions}</td>
                      <td>
                        <span className="badge badge--confirmed">{row.traceabilityPercent}% quoted</span>
                      </td>
                      <td className="mono">{row.unsupportedFactsInConfirmed}</td>
                      <td style={{ fontSize: '12.5px' }}>{row.readinessLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="card" style={{ padding: '14px', background: 'var(--bg)' }}>
              <div className="row-wrap" style={{ marginBottom: '6px' }}>
                <CheckCircleIcon size={15} style={{ color: 'var(--confirmed)' }} />
                <strong style={{ fontSize: '13.5px' }}>Live Hallucination-Rejection Test Passed</strong>
              </div>
              <p className="muted" style={{ fontSize: '13px', marginBottom: '6px' }}>
                Input: <span className="mono">“{benchmark.gateTest.input}”</span>
              </p>
              <p style={{ fontSize: '13px' }}>
                Attempted <strong>{benchmark.gateTest.attemptedClaims}</strong> confirmed claims →{' '}
                <strong>{benchmark.gateTest.acceptedConfirmed}</strong> accepted (verified exact quote),{' '}
                <strong>{benchmark.gateTest.rejectedClaims.length}</strong> blocked:{' '}
                <span className="mono">
                  {benchmark.gateTest.rejectedClaims.map((r) => `"${r.attemptedQuote}"`).join(', ')}
                </span>
                . Fabricated missing field value was scrubbed back to{' '}
                <strong>“{benchmark.gateTest.missingScrubbedTo}”</strong>.
              </p>
            </div>
          </div>
        )}
      </section>

      <section className="stack-sm">
        <strong style={{ fontSize: '14px' }}>Evaluation Metrics &amp; What We Measure</strong>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Measure</th>
                <th>How BriefReady Enforces / Assesses It</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Requirement traceability</strong></td>
                <td>Percentage of Confirmed &amp; Unclear findings carrying a valid exact character-span quote from the original request (target: 100%, enforced programmatically).</td>
              </tr>
              <tr>
                <td><strong>Unsupported assumptions</strong></td>
                <td>Count of generated facts inside Confirmed not backed by the source text (target: 0; unverified claims are dropped by the gate).</td>
              </tr>
              <tr>
                <td><strong>Question usefulness</strong></td>
                <td>Questions skip already-confirmed and explicitly excluded decisions, and rank P1–P3 by impact on Scope, Cost, Schedule, Delivery, and Risk.</td>
              </tr>
              <tr>
                <td><strong>Human-in-the-loop control</strong></td>
                <td>Users can reclassify, edit, dismiss, highlight-to-add findings, record follow-up client answers separately, and check a review sign-off gate before sharing.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div>
        <button type="button" className="btn btn--primary btn--lg" onClick={onStartWorkspace}>
          Open the Workspace
          <ArrowRightIcon size={16} />
        </button>
      </div>
    </div>
  );
}
