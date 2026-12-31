# BriefReady

**Evidence-grounded project brief reviewer** — built for **Team REXORA** (Prince Kumar Modi · ABES Engineering College) at CodeAtScale National Hackathon.

Freelancers and small teams routinely receive informal client requests over WhatsApp, Slack, or email that omit critical decisions (page count, payment methods, content ownership, deadlines, acceptance criteria). BriefReady turns one pasted request into:

1. **Evidence-Grounded Findings**: separates **Confirmed** (verbatim quote verified), **Unclear** (vague wording, hedging, underspecified features, and cross-clause tensions), and **Missing** (unstated decisions—never silently guessed).
2. **Editable Draft Brief**: uses confirmed facts only; marks unresolved fields explicitly as **`To be confirmed`**, with human sign-off gate, Markdown/text copy, `.md`/`.json` downloads, and print-ready PDF styling.
3. **Deliverables Checklist**: confirmed deliverables/features only, with unresolved/blocked scope kept strictly isolated so teams never accidentally build unconfirmed features.
4. **Prioritised Client Questions**: ranked P1–P3 by impact on Scope, Cost, Schedule, Delivery, and Risk, formatted for **Email**, **WhatsApp / Slack**, or **Bullets Only**, plus inline **Log client reply** workflow to record follow-up confirmations without altering the original pasted request.

---

## Quick Start

**Requirements:** Node.js `>= 18` and Python `>= 3.9` (pure standard library — no `pip install` needed).

```bash
npm install
npm run dev
```

- Frontend dev server: `http://127.0.0.1:5173` (proxies `/api` to Express)
- Backend API server: `http://127.0.0.1:3001`

### Production Build & Single-Server Run

```bash
npm run build
npm start
```

Open `http://127.0.0.1:3001`.

---

## Automated Tests & Verification

```bash
npm run test:python   # 11 Python unit tests (verbatim spans, negations, hedging, tensions, hallucination gate)
npm run test:verify   # End-to-end Node ↔ Python bridge & evidence gate verification across all samples
npm test              # Runs both suites
```

You can also run the **Live Verification Benchmark** directly inside the app under **How It Works → Run Live Verification**.

---

## Architecture

```text
React 19 + Vite (JSX)
  └── POST /api/analyze
        └── Express 5 API (input validation, length cap, security headers)
              └── analyzer/analyze.py  (Pure Python 3 NLP rules engine)
                    ├── Span-preserving extraction (deliverables, features, goals, constraints, exclusions)
                    ├── Negation & hedging scope detection ("no login", "maybe add a blog later")
                    ├── Vagueness, underspecified-feature & contradiction/tension detection
                    └── Conditional domain-aware missing-decision checks
              └── analyzer/validator.py (Evidence Verification Gate)
                    ├── Verifies exact verbatim quote matches originalText[startOffset:endOffset]
                    ├── Rejects/logs unverifiable claims before they can enter Confirmed
                    └── Scrubs any Missing item values back to null / "To be confirmed"
              └── Defense-in-depth quote re-check in server/analyzerBridge.js
```

### Optional Configuration (`.env.example`)

Everything works zero-config out of the box with no API keys or database required. Optional server-side extensions:

- **MongoDB persistence:** set `MONGODB_URI` (and optional `MONGODB_DB`) and run `npm install mongodb`. When unset or unreachable, BriefReady transparently runs in browser-local (`localStorage`) mode.
- **Optional Gemini LLM enrichment:** set `GEMINI_API_KEY` (and optional `GEMINI_MODEL`). Every candidate finding returned by the LLM still passes through the exact same Python verbatim quote validator gate so hallucinated claims are blocked.

---

## Responsible Design, Security & Limitations

- **Privacy:** Core analysis runs locally between your browser and the Express/Python server; built-in samples are anonymised illustrative text; drafts save only in browser `localStorage` unless MongoDB is explicitly configured.
- **Security:** 20,000-character input cap, basic HTTP security headers, no stack traces exposed, parameterized `execFile` invocation (zero shell concatenation), no `dangerouslySetInnerHTML`, optional API keys kept server-side only.
- **Human Oversight:** Every output is framed as a draft. Reviewers can edit wording, reclassify Confirmed ↔ Unclear, dismiss findings with Undo, highlight any text manually to classify it, log follow-up client replies separately from the original message, and check a sign-off box before sharing.
- **Disclosure:** Built with React 19, Vite 6, Express 5, and Python 3 standard library (`re`, `json`, `unittest`). External AI API calls are off by default.
- **Known Limitations:** Designed for single English-language pasted requests. Subtle implied meaning or unusual phrasing may require manual text-selection classification or human editing.
