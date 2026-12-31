/**
 * End-to-end verification script for BriefReady's analyzer bridge & evidence gate.
 * Run via: npm run test:verify
 */

import assert from 'node:assert/strict';
import { analyzeClientRequest, verifyEvidenceGate } from './analyzerBridge.js';
import { SAMPLE_REQUESTS } from './sampleRequests.js';

async function main() {
  console.log('Verifying BriefReady Node ↔ Python bridge & evidence gate...\n');

  for (const sample of SAMPLE_REQUESTS) {
    const res = await analyzeClientRequest(sample.text, { allowLlm: false });
    assert.equal(res.originalText, sample.text, `${sample.id}: originalText altered`);
    assert.equal(res.metrics.traceabilityPercent, 100, `${sample.id}: traceability < 100%`);
    assert.equal(res.metrics.unsupportedFactsInConfirmed, 0, `${sample.id}: unsupported facts > 0`);

    for (const item of [...res.confirmed, ...res.unclear]) {
      const sliced = sample.text.slice(item.startOffset, item.endOffset);
      assert.equal(sliced, item.sourceQuote, `${sample.id}: quote mismatch on ${item.id}`);
    }

    for (const m of res.missing) {
      assert.equal(m.value, null, `${sample.id}: missing item has non-null value`);
      assert.equal(m.briefValue, 'To be confirmed', `${sample.id}: missing item briefValue not TBC`);
    }

    console.log(
      `  ✓ ${sample.title.padEnd(28)} C=${res.metrics.totalConfirmed} U=${res.metrics.totalUnclear} M=${res.metrics.totalMissing} T=${res.metrics.totalTensions} Q=${res.metrics.totalQuestions} [${res.metrics.traceabilityPercent}% quoted]`,
    );
  }

  // Test evidence gate actively rejecting fabricated claims
  const testText = 'Need a 2-page landing page for our yoga studio by July 4.';
  const gated = await verifyEvidenceGate(testText, {
    confirmed: [
      { id: 'c1', fieldKey: 'page_count', category: 'constraint', summary: '2 pages', sourceQuote: '2-page landing page' },
      { id: 'c2', fieldKey: 'fake_pay', category: 'feature', summary: 'Accepts Stripe', sourceQuote: 'Stripe payments' },
    ],
    unclear: [],
    missing: [{ id: 'm1', fieldKey: 'budget', category: 'budget', summary: 'Budget', value: '$9,000', briefValue: '$9,000' }],
    questions: [],
    briefFields: {},
  });

  assert.equal(gated.confirmed.length, 1, 'Gate should keep verified claim');
  assert.equal(gated.rejectedFindings.length, 1, 'Gate should reject hallucinated claim');
  assert.equal(gated.missing[0].briefValue, 'To be confirmed', 'Gate should scrub missing value');
  console.log('\n  ✓ Evidence gate blocked 1 fabricated quote and scrubbed 1 assumed missing value.');
  console.log('\nAll verification checks passed!');
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
