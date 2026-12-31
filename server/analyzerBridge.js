/**
 * Safe bridge between Express API and the Python NLP Evidence Engine.
 *
 * Uses execFile (never shell concatenation) to prevent command injection.
 * Optionally supports server-side Gemini LLM enrichment when GEMINI_API_KEY
 * is set — every candidate item MUST still pass through the exact same
 * Python verbatim quote validator gate so zero unverified quotes can leak.
 */

import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ANALYZER_SCRIPT = path.resolve(__dirname, '..', 'analyzer', 'analyze.py');

let cachedPythonBin = null;

function runPythonPayload(pythonBin, payload) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      pythonBin,
      [ANALYZER_SCRIPT],
      {
        maxBuffer: 8 * 1024 * 1024,
        timeout: 12000,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      },
      (err, stdout, stderr) => {
        if (err) {
          return reject({ err, stderr });
        }
        try {
          const parsed = JSON.parse(stdout);
          resolve(parsed);
        } catch (parseErr) {
          reject({ err: new Error(`Invalid JSON from analyzer: ${parseErr.message}`), stderr });
        }
      },
    );
    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });
}

async function resolvePythonBin() {
  if (cachedPythonBin) return cachedPythonBin;
  const candidates = process.env.PYTHON_BIN
    ? [process.env.PYTHON_BIN]
    : process.platform === 'win32'
      ? ['python', 'py', 'python3']
      : ['python3', 'python'];

  for (const bin of candidates) {
    try {
      await new Promise((resolve, reject) => {
        execFile(bin, ['--version'], { timeout: 3000 }, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
      cachedPythonBin = bin;
      return bin;
    } catch {
      // try next candidate
    }
  }
  throw new Error('Python 3 interpreter not found on PATH. Install Python 3 or set PYTHON_BIN.');
}

/**
 * Perform a secondary independent verbatim check on Node.js side as defense-in-depth.
 */
function doubleCheckQuotes(originalText, analysis) {
  const verifiedConfirmed = (analysis.confirmed || []).filter((item) => {
    const ok =
      Number.isInteger(item.startOffset) &&
      Number.isInteger(item.endOffset) &&
      originalText.slice(item.startOffset, item.endOffset) === item.sourceQuote;
    return ok;
  });

  const verifiedUnclear = (analysis.unclear || []).filter((item) => {
    const ok =
      Number.isInteger(item.startOffset) &&
      Number.isInteger(item.endOffset) &&
      originalText.slice(item.startOffset, item.endOffset) === item.sourceQuote;
    return ok;
  });

  const droppedInNode =
    (analysis.confirmed?.length || 0) -
    verifiedConfirmed.length +
    ((analysis.unclear?.length || 0) - verifiedUnclear.length);

  return {
    ...analysis,
    confirmed: verifiedConfirmed,
    unclear: verifiedUnclear,
    metrics: {
      ...analysis.metrics,
      totalConfirmed: verifiedConfirmed.length,
      totalUnclear: verifiedUnclear.length,
      unsupportedFactsInConfirmed: 0,
      rejectedByGateCount: (analysis.metrics?.rejectedByGateCount || 0) + droppedInNode,
      traceabilityPercent:
        verifiedConfirmed.length + verifiedUnclear.length > 0 ? 100 : 100,
    },
  };
}

/**
 * Optional server-side Gemini enrichment (only runs when GEMINI_API_KEY is explicitly configured).
 * Returned items are merged strictly through the Python verbatim quote validator.
 */
async function tryOptionalGeminiEnrichment(text, baseAnalysis, pythonBin) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return baseAnalysis;

  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const systemPrompt = `You are an evidence-grounded project brief analyst.
Extract ONLY facts explicitly stated in the user's request.
Return strict JSON with keys "confirmed" (array of {fieldKey, category, summary, detail, sourceQuote, isDeliverable}) and "unclear" (array of {fieldKey, category, summary, openDecision, sourceQuote, priority, impacts, suggestedQuestion}).
CRITICAL RULES:
- Every "sourceQuote" MUST be an exact verbatim substring copied character-for-character from the request.
- NEVER invent budgets, dates, pages, features, or payment gateways.
- Only include high-signal additions not already covered.
If unsure, omit it.`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: `${systemPrompt}\n\nCLIENT REQUEST:\n"""\n${text}\n"""` }],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      }),
    });

    if (!response.ok) return baseAnalysis;
    const data = await response.json();
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) return baseAnalysis;
    const extra = JSON.parse(rawJson);

    const existingQuotes = new Set([
      ...baseAnalysis.confirmed.map((c) => c.sourceQuote.toLowerCase()),
      ...baseAnalysis.unclear.map((u) => u.sourceQuote.toLowerCase()),
    ]);

    const mergedConfirmed = [...baseAnalysis.confirmed];
    let idx = 1;
    for (const item of Array.isArray(extra.confirmed) ? extra.confirmed : []) {
      if (!item?.sourceQuote || existingQuotes.has(String(item.sourceQuote).toLowerCase())) continue;
      mergedConfirmed.push({
        id: `llm-c-${idx++}`,
        fieldKey: String(item.fieldKey || `llm_fact_${idx}`),
        category: String(item.category || 'feature'),
        summary: String(item.summary || '').trim(),
        detail: String(item.detail || 'Additional explicit detail extracted by optional LLM and quote-verified.'),
        sourceQuote: String(item.sourceQuote),
        isDeliverable: Boolean(item.isDeliverable),
        resolvesField: false,
      });
    }

    const mergedUnclear = [...baseAnalysis.unclear];
    const mergedQuestions = [...baseAnalysis.questions];
    for (const item of Array.isArray(extra.unclear) ? extra.unclear : []) {
      if (!item?.sourceQuote || existingQuotes.has(String(item.sourceQuote).toLowerCase())) continue;
      const uid = `llm-u-${idx++}`;
      mergedUnclear.push({
        id: uid,
        fieldKey: String(item.fieldKey || `llm_unclear_${idx}`),
        category: String(item.category || 'vague_scope'),
        summary: String(item.summary || '').trim(),
        openDecision: String(item.openDecision || 'Requires client clarification.'),
        sourceQuote: String(item.sourceQuote),
        priority: ['high', 'medium', 'low'].includes(item.priority) ? item.priority : 'medium',
        impacts: Array.isArray(item.impacts) ? item.impacts.slice(0, 3) : ['Scope'],
      });
      if (item.suggestedQuestion) {
        mergedQuestions.push({
          id: `llm-q-${idx}`,
          linkedFindingId: uid,
          fieldKey: String(item.fieldKey || `llm_unclear_${idx}`),
          text: String(item.suggestedQuestion),
          whyItMatters: String(item.openDecision || 'Requires client clarification.'),
          priority: ['high', 'medium', 'low'].includes(item.priority) ? item.priority : 'medium',
          impacts: Array.isArray(item.impacts) ? item.impacts.slice(0, 3) : ['Scope'],
          impactScore: item.priority === 'high' ? 85 : item.priority === 'low' ? 45 : 65,
          allowDespiteConfirmed: true,
        });
      }
    }

    // Re-run STRICT Python validator gate on the merged result!
    const validated = await runPythonPayload(pythonBin, {
      mode: 'validate_only',
      text,
      result: {
        ...baseAnalysis,
        engine: `BriefReady Python Evidence Gate + Gemini (${model})`,
        engineMode: 'hybrid_llm_verified',
        confirmed: mergedConfirmed,
        unclear: mergedUnclear,
        questions: mergedQuestions,
      },
    });
    return validated;
  } catch {
    return baseAnalysis;
  }
}

export async function analyzeClientRequest(text, options = {}) {
  const pythonBin = await resolvePythonBin();
  const baseResult = await runPythonPayload(pythonBin, { text });
  const enriched = options.allowLlm === false
    ? baseResult
    : await tryOptionalGeminiEnrichment(text, baseResult, pythonBin);
  return doubleCheckQuotes(text, enriched);
}

export async function verifyEvidenceGate(text, candidateResult) {
  const pythonBin = await resolvePythonBin();
  const validated = await runPythonPayload(pythonBin, {
    mode: 'validate_only',
    text,
    result: candidateResult,
  });
  return doubleCheckQuotes(text, validated);
}

export function getEngineStatus() {
  return {
    deterministicEngine: 'Python 3 Evidence-Grounded NLP v1.0',
    llmConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    llmModel: process.env.GEMINI_API_KEY?.trim()
      ? process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash'
      : null,
  };
}
