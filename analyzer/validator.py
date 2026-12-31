"""
Evidence-Grounded Validation & Quote Verification Gate for BriefReady.

Every Confirmed and Unclear finding MUST contain an exact verbatim quote
that exists inside the original pasted client request. Unverifiable items
are rejected rather than silently admitted as facts.

Missing items MUST NOT contain fabricated/assumed values.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple


def locate_exact_quote(
    original_text: str,
    candidate_quote: str,
    preferred_start: Optional[int] = None,
) -> Optional[Tuple[int, int, str]]:
    """
    Verify that candidate_quote exists verbatim in original_text.

    Returns (start_offset, end_offset, exact_original_substring) or None.
    Always returns the *original* substring from original_text so casing
    and punctuation remain 100% faithful to the client's wording.
    """
    if not original_text or not candidate_quote:
        return None

    quote = candidate_quote.strip()
    if not quote:
        return None

    # 1. Preferred exact offset check (fast path when analyzer already computed span)
    if (
        preferred_start is not None
        and 0 <= preferred_start <= len(original_text) - len(quote)
    ):
        slice_text = original_text[preferred_start : preferred_start + len(quote)]
        if slice_text == quote:
            return (preferred_start, preferred_start + len(quote), slice_text)
        if slice_text.lower() == quote.lower():
            return (preferred_start, preferred_start + len(quote), slice_text)

    # 2. Exact substring search
    idx = original_text.find(quote)
    if idx != -1:
        return (idx, idx + len(quote), original_text[idx : idx + len(quote)])

    # 3. Case-insensitive exact substring search
    idx = original_text.lower().find(quote.lower())
    if idx != -1:
        return (idx, idx + len(quote), original_text[idx : idx + len(quote)])

    # 4. Flexible internal whitespace match (still returns verbatim original slice)
    tokens = [re.escape(part) for part in quote.split()]
    if tokens:
        pattern = r"\s+".join(tokens)
        match = re.search(pattern, original_text, flags=re.IGNORECASE)
        if match:
            start, end = match.span()
            return (start, end, original_text[start:end])

    return None


def _dedupe_findings(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Remove duplicate findings pointing to the same normalized summary & span."""
    seen: set[Tuple[str, int, int]] = set()
    seen_semantic: set[Tuple[str, str]] = set()
    result: List[Dict[str, Any]] = []

    for item in items:
        key_span = (
            item.get("fieldKey", ""),
            int(item.get("startOffset", -1)),
            int(item.get("endOffset", -1)),
        )
        semantic_key = (
            item.get("fieldKey", ""),
            re.sub(r"\s+", " ", item.get("summary", "").strip().lower()),
        )
        if key_span in seen or semantic_key in seen_semantic:
            continue
        seen.add(key_span)
        seen_semantic.add(semantic_key)
        result.append(item)
    return result


def validate_analysis_result(
    original_text: str,
    raw_result: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Validate and sanitize a structured analysis payload against original_text.

    Guarantees:
    - Every item in `confirmed` and `unclear` has a verified exact `sourceQuote`
      matching `original_text[startOffset:endOffset]`.
    - Any candidate item whose quote cannot be found is moved to `rejectedFindings`.
    - Every item in `missing` has `value: None` and `briefValue: "To be confirmed"`.
    - Metrics accurately reflect quote traceability and rejected unsupported claims.
    """
    rejected: List[Dict[str, Any]] = []

    valid_confirmed: List[Dict[str, Any]] = []
    for raw_item in raw_result.get("confirmed", []):
        quote = str(raw_item.get("sourceQuote", "")).strip()
        pref_start = raw_item.get("startOffset")
        found = locate_exact_quote(
            original_text,
            quote,
            int(pref_start) if isinstance(pref_start, int) else None,
        )
        if not found:
            rejected.append(
                {
                    "originalStatus": "confirmed",
                    "summary": str(raw_item.get("summary", "")).strip(),
                    "attemptedQuote": quote,
                    "reason": "Source quote could not be verified verbatim in the original request.",
                }
            )
            continue

        start, end, exact_quote = found
        valid_confirmed.append(
            {
                **raw_item,
                "status": "confirmed",
                "sourceQuote": exact_quote,
                "startOffset": start,
                "endOffset": end,
                "verifiedQuote": True,
                "origin": "original_request",
            }
        )

    valid_confirmed = _dedupe_findings(valid_confirmed)

    valid_unclear: List[Dict[str, Any]] = []
    for raw_item in raw_result.get("unclear", []):
        quote = str(raw_item.get("sourceQuote", "")).strip()
        pref_start = raw_item.get("startOffset")
        found = locate_exact_quote(
            original_text,
            quote,
            int(pref_start) if isinstance(pref_start, int) else None,
        )
        if not found:
            rejected.append(
                {
                    "originalStatus": "unclear",
                    "summary": str(raw_item.get("summary", "")).strip(),
                    "attemptedQuote": quote,
                    "reason": "Unclear phrase could not be verified verbatim in the original request.",
                }
            )
            continue

        start, end, exact_quote = found

        # Validate optional secondary quote (used for tension/contradiction findings)
        secondary_verified = None
        sec = raw_item.get("secondaryQuote")
        if isinstance(sec, str) and sec.strip():
            sec_found = locate_exact_quote(original_text, sec.strip())
            if sec_found:
                secondary_verified = {
                    "text": sec_found[2],
                    "startOffset": sec_found[0],
                    "endOffset": sec_found[1],
                }

        valid_unclear.append(
            {
                **raw_item,
                "status": "unclear",
                "sourceQuote": exact_quote,
                "startOffset": start,
                "endOffset": end,
                "secondaryEvidence": secondary_verified,
                "verifiedQuote": True,
                "origin": "original_request",
            }
        )

    valid_unclear = _dedupe_findings(valid_unclear)

    # Validate Missing items: never allow fabricated values
    valid_missing: List[Dict[str, Any]] = []
    seen_missing_keys: set[str] = set()
    for raw_item in raw_result.get("missing", []):
        field_key = str(raw_item.get("fieldKey", "")).strip()
        if field_key and field_key in seen_missing_keys:
            continue
        if field_key:
            seen_missing_keys.add(field_key)
        valid_missing.append(
            {
                **raw_item,
                "status": "missing",
                "sourceQuote": None,
                "startOffset": None,
                "endOffset": None,
                "value": None,
                "briefValue": "To be confirmed",
                "verifiedQuote": False,
                "origin": "gap_check",
            }
        )

    # Validate Questions: must map to an active missing/unclear item or clear decision gap
    active_ids = {item["id"] for item in valid_unclear} | {item["id"] for item in valid_missing}
    confirmed_field_keys_solid = {
        item.get("fieldKey")
        for item in valid_confirmed
        if item.get("resolvesField") is True
    }
    valid_questions: List[Dict[str, Any]] = []
    seen_q_texts: set[str] = set()
    for q in raw_result.get("questions", []):
        q_text = str(q.get("text", "")).strip()
        if not q_text:
            continue
        norm_q = re.sub(r"\s+", " ", q_text.lower())
        if norm_q in seen_q_texts:
            continue
        linked_id = q.get("linkedFindingId")
        if linked_id and linked_id not in active_ids:
            continue
        if q.get("fieldKey") in confirmed_field_keys_solid and not q.get("allowDespiteConfirmed"):
            continue
        seen_q_texts.add(norm_q)
        valid_questions.append({**q, "text": q_text})

    # Re-sort questions by priority rank then impact score descending
    priority_rank = {"high": 0, "medium": 1, "low": 2}
    valid_questions.sort(
        key=lambda x: (
            priority_rank.get(str(x.get("priority", "medium")).lower(), 1),
            -int(x.get("impactScore", 50)),
        )
    )

    quoted_total = len(valid_confirmed) + len(valid_unclear)
    verified_total = sum(1 for item in valid_confirmed if item["verifiedQuote"]) + sum(
        1 for item in valid_unclear if item["verifiedQuote"]
    )
    traceability_percent = (
        round((verified_total / quoted_total) * 100) if quoted_total > 0 else 100
    )

    high_missing = sum(1 for m in valid_missing if m.get("priority") == "high")
    tensions_count = sum(1 for u in valid_unclear if u.get("category") == "tension")

    if len(valid_confirmed) == 0 and len(valid_unclear) == 0:
        readiness = "Insufficient detail"
    elif high_missing >= 3 or len(valid_confirmed) <= 1:
        readiness = "Too vague to estimate"
    elif high_missing > 0 or len(valid_unclear) > 0:
        readiness = "Needs clarification"
    else:
        readiness = "Ready for scoping"

    brief_fields = raw_result.get("briefFields", {})
    unresolved_brief_count = sum(
        1
        for field in brief_fields.values()
        if isinstance(field, dict) and field.get("status") in ("tbc", "missing", "unclear")
    )

    return {
        **raw_result,
        "originalText": original_text,
        "confirmed": valid_confirmed,
        "unclear": valid_unclear,
        "missing": valid_missing,
        "questions": valid_questions,
        "rejectedFindings": rejected,
        "metrics": {
            "totalConfirmed": len(valid_confirmed),
            "totalUnclear": len(valid_unclear),
            "totalMissing": len(valid_missing),
            "totalQuestions": len(valid_questions),
            "totalTensions": tensions_count,
            "traceabilityPercent": traceability_percent,
            "unsupportedFactsInConfirmed": 0,
            "rejectedByGateCount": len(rejected),
            "unresolvedBriefFields": unresolved_brief_count,
            "readinessLabel": readiness,
        },
    }
