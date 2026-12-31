/**
 * BriefReady Express API Server.
 *
 * Responsibilities:
 *  - Input validation & request length caps
 *  - Basic security headers (no stack traces leaked)
 *  - Coordinates Python NLP analysis + verbatim quote validation gate
 *  - Exposes optional MongoDB drafts API (with transparent local fallback)
 *  - Serves built React frontend in production (`npm run build && npm start`)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { analyzeClientRequest, getEngineStatus, verifyEvidenceGate } from './analyzerBridge.js';
import { SAMPLE_REQUESTS } from './sampleRequests.js';
import { closeStorage, deleteDraft, getStorageStatus, initStorage, listDrafts, saveDraft } from './storage.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const MAX_REQUEST_CHARS = 20000;
const MIN_REQUEST_CHARS = 8;
const PORT = Number(process.env.PORT || 3001);

const app = express();

// Security headers (lightweight built-in equivalent to essential helmet defaults)
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(express.json({ limit: '512kb' }));

// Health & transparency status endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'BriefReady API',
    maxRequestChars: MAX_REQUEST_CHARS,
    minRequestChars: MIN_REQUEST_CHARS,
    engine: getEngineStatus(),
    storage: getStorageStatus(),
  });
});

// Anonymised sample requests
app.get('/api/samples', (_req, res) => {
  res.json({ samples: SAMPLE_REQUESTS });
});

// Main evidence-grounded analysis endpoint
app.post('/api/analyze', async (req, res) => {
  const rawText = req.body?.text;
  if (typeof rawText !== 'string') {
    return res.status(400).json({ error: 'Please provide a text field containing the client request.' });
  }

  const trimmed = rawText.trim();
  if (trimmed.length < MIN_REQUEST_CHARS) {
    return res.status(400).json({
      error: `Please paste at least ${MIN_REQUEST_CHARS} characters so there is enough wording to review.`,
    });
  }
  if (rawText.length > MAX_REQUEST_CHARS) {
    return res.status(400).json({
      error: `Request exceeds the ${MAX_REQUEST_CHARS.toLocaleString()} character safety limit. Please trim signatures or unrelated threads.`,
    });
  }

  try {
    const startedAt = Date.now();
    const analysis = await analyzeClientRequest(rawText, {
      allowLlm: req.body?.useOptionalLlm !== false,
    });
    res.json({
      ...analysis,
      processingMs: Date.now() - startedAt,
      storageMode: getStorageStatus().mode,
    });
  } catch (err) {
    console.error('[analyze error]', err?.message || err);
    res.status(500).json({
      error: 'Analysis could not be completed. Please try again.',
    });
  }
});

// Live transparent benchmark endpoint over anonymised samples + hallucination-rejection demo
app.get('/api/benchmark', async (_req, res) => {
  try {
    const results = [];
    for (const sample of SAMPLE_REQUESTS) {
      const analysis = await analyzeClientRequest(sample.text, { allowLlm: false });
      results.push({
        id: sample.id,
        title: sample.title,
        tag: sample.tag,
        confirmed: analysis.metrics.totalConfirmed,
        unclear: analysis.metrics.totalUnclear,
        missing: analysis.metrics.totalMissing,
        tensions: analysis.metrics.totalTensions,
        questions: analysis.metrics.totalQuestions,
        traceabilityPercent: analysis.metrics.traceabilityPercent,
        unsupportedFactsInConfirmed: analysis.metrics.unsupportedFactsInConfirmed,
        readinessLabel: analysis.metrics.readinessLabel,
      });
    }

    // Also demonstrate the quote gate catching a fabricated claim live
    const gateDemoText = 'Build a 3-page landing page for our bakery by June 10.';
    const gateDemo = await verifyEvidenceGate(gateDemoText, {
      confirmed: [
        { id: 'd-1', fieldKey: 'page_count', category: 'constraint', summary: '3 pages', sourceQuote: '3-page landing page' },
        { id: 'd-2', fieldKey: 'fabricated_budget', category: 'budget', summary: 'Budget is $5,000', sourceQuote: '$5,000 budget' },
      ],
      unclear: [],
      missing: [{ id: 'dm-1', fieldKey: 'budget', category: 'budget', summary: 'Budget range', value: '$5,000', briefValue: '$5,000' }],
      questions: [],
      briefFields: {},
    });

    res.json({
      samples: results,
      gateTest: {
        input: gateDemoText,
        attemptedClaims: 2,
        acceptedConfirmed: gateDemo.confirmed.length,
        rejectedClaims: gateDemo.rejectedFindings,
        missingScrubbedTo: gateDemo.missing[0]?.briefValue,
      },
    });
  } catch (err) {
    console.error('[benchmark error]', err?.message || err);
    res.status(500).json({ error: 'Could not run sample benchmark.' });
  }
});

// Optional MongoDB drafts endpoints (return 503 with clear mode info when running local-only)
app.get('/api/drafts', async (_req, res) => {
  const status = getStorageStatus();
  if (!status.connected) {
    return res.json({ mode: status.mode, drafts: [] });
  }
  try {
    const drafts = await listDrafts();
    res.json({ mode: status.mode, drafts });
  } catch (err) {
    console.error('[drafts list error]', err?.message || err);
    res.status(500).json({ error: 'Could not load saved drafts.' });
  }
});

app.post('/api/drafts', async (req, res) => {
  const status = getStorageStatus();
  if (!status.connected) {
    return res.status(200).json({ mode: status.mode, persistedServer: false });
  }
  try {
    const draft = req.body?.draft;
    if (!draft || typeof draft !== 'object' || typeof draft.originalText !== 'string') {
      return res.status(400).json({ error: 'Invalid draft payload.' });
    }
    const saved = await saveDraft(draft);
    res.json({ mode: status.mode, persistedServer: true, draft: saved });
  } catch (err) {
    console.error('[drafts save error]', err?.message || err);
    res.status(500).json({ error: 'Could not save draft.' });
  }
});

app.delete('/api/drafts/:id', async (req, res) => {
  const status = getStorageStatus();
  if (!status.connected) {
    return res.status(200).json({ mode: status.mode, deleted: false });
  }
  try {
    const deleted = await deleteDraft(req.params.id);
    res.json({ mode: status.mode, deleted });
  } catch (err) {
    console.error('[drafts delete error]', err?.message || err);
    res.status(500).json({ error: 'Could not delete draft.' });
  }
});

// Unknown API routes return clean JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve built static frontend if `dist/` exists
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  // Express 5 wildcard syntax
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// Global error fallback (never leak stack trace)
app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON request body.' });
  }
  console.error('[server error]', err?.message || err);
  res.status(500).json({ error: 'Unexpected server error.' });
});

async function start() {
  const storage = await initStorage();
  const server = app.listen(PORT, '127.0.0.1', () => {
    console.log(`BriefReady API running at http://127.0.0.1:${PORT}`);
    console.log(`Storage: ${storage.mode} — ${storage.message}`);
    console.log(`Engine: ${getEngineStatus().deterministicEngine} (LLM optional: ${getEngineStatus().llmConfigured ? 'enabled' : 'off'})`);
  });

  const shutdown = async () => {
    server.close();
    await closeStorage();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();
