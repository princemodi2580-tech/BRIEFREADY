"""
Automated test suite for BriefReady's Python NLP analyzer and evidence gate.

Verifies:
- 100% verbatim source quote traceability across diverse real-world requests
- Zero fabricated facts inside Confirmed or Missing items
- Proposal illustrative example behaves accurately
- Negations / exclusions are never turned into confirmed features or redundant questions
- Contradictions & scope/timeline tensions are caught
- Validator actively rejects hallucinated/paraphrased quotes (LLM safety gate)
- Edge cases (empty, ultra-short, detailed, symbols/unicode)
"""

from __future__ import annotations

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from analyze import analyze_request  # noqa: E402
from validator import locate_exact_quote, validate_analysis_result  # noqa: E402


def assert_all_quotes_verbatim(tc: unittest.TestCase, text: str, result: dict) -> None:
    """Assert every Confirmed and Unclear item quotes text[start:end] verbatim."""
    for bucket in ("confirmed", "unclear"):
        for item in result[bucket]:
            start = item["startOffset"]
            end = item["endOffset"]
            quote = item["sourceQuote"]
            tc.assertIsInstance(start, int, f"Missing startOffset on {item}")
            tc.assertIsInstance(end, int, f"Missing endOffset on {item}")
            tc.assertEqual(
                text[start:end],
                quote,
                f"Quote mismatch for {item['id']}: expected exact slice {text[start:end]!r}, got {quote!r}",
            )
            tc.assertTrue(item["verifiedQuote"])

    for m in result["missing"]:
        tc.assertIsNone(m["value"])
        tc.assertEqual(m["briefValue"], "To be confirmed")

    tc.assertEqual(result["metrics"]["traceabilityPercent"], 100)
    tc.assertEqual(result["metrics"]["unsupportedFactsInConfirmed"], 0)


class TestBriefReadyAnalyzer(unittest.TestCase):
    def test_proposal_clothing_example(self):
        req = "Build a modern website quickly for my clothing business so customers can see products and buy them."
        res = analyze_request(req)
        assert_all_quotes_verbatim(self, req, res)

        confirmed_keys = {c["fieldKey"] for c in res["confirmed"]}
        self.assertIn("deliverable_website", confirmed_keys)
        self.assertIn("domain_ecommerce", confirmed_keys)
        self.assertIn("feature_product_browsing", confirmed_keys)
        self.assertIn("feature_purchasing", confirmed_keys)

        unclear_quotes = {u["sourceQuote"].lower() for u in res["unclear"]}
        self.assertIn("modern", unclear_quotes)
        self.assertIn("quickly", unclear_quotes)

        missing_keys = {m["fieldKey"] for m in res["missing"]}
        for expected in ("page_count", "payment_methods", "content_ownership", "shipping_fulfillment", "deadline", "acceptance_criteria"):
            self.assertIn(expected, missing_keys)

        # Brief must mark unresolved fields "To be confirmed"
        self.assertEqual(res["briefFields"]["timeline"]["value"], "To be confirmed")
        self.assertEqual(res["briefFields"]["budget"]["value"], "To be confirmed")
        self.assertEqual(res["briefFields"]["acceptance"]["value"], "To be confirmed")

        # High-priority payment question must appear
        q_texts = " ".join(q["text"].lower() for q in res["questions"])
        self.assertIn("payment", q_texts)

    def test_negation_prevents_false_positive_and_question(self):
        req = "Need a 4-page portfolio website for my architecture studio. No payment needed, no login, and no backend. I will provide all photos and text copy. Budget is $1,800 and deadline is May 15, 2026."
        res = analyze_request(req)
        assert_all_quotes_verbatim(self, req, res)

        confirmed_keys = {c["fieldKey"] for c in res["confirmed"]}
        self.assertNotIn("feature_payments", confirmed_keys)
        self.assertNotIn("feature_auth", confirmed_keys)
        self.assertIn("page_count", confirmed_keys)
        self.assertIn("budget", confirmed_keys)
        self.assertIn("timeline", confirmed_keys)
        self.assertIn("content_ownership", confirmed_keys)

        missing_keys = {m["fieldKey"] for m in res["missing"]}
        self.assertNotIn("page_count", missing_keys)
        self.assertNotIn("budget", missing_keys)
        self.assertNotIn("deadline", missing_keys)
        self.assertNotIn("content_ownership", missing_keys)
        self.assertNotIn("payment_methods", missing_keys)

        # Questions should NOT ask about budget or deadline that were explicitly supplied
        for q in res["questions"]:
            self.assertNotIn(q["fieldKey"], ("budget", "deadline", "page_count", "content_ownership"))

    def test_contradiction_static_vs_dynamic_detected(self):
        req = "Build a simple static website with no backend, but customers need to log in and pay online ASAP."
        res = analyze_request(req)
        assert_all_quotes_verbatim(self, req, res)

        unclear_keys = {u["fieldKey"] for u in res["unclear"]}
        self.assertIn("tension_static_vs_dynamic", unclear_keys)
        self.assertTrue(res["metrics"]["totalTensions"] >= 1)

    def test_clinic_booking_domain(self):
        req = "Hi, we run a dental clinic and want a clean booking website where patients can schedule appointments, get automated reminders, and pay online. Maybe add a blog too. Needs to be mobile friendly."
        res = analyze_request(req)
        assert_all_quotes_verbatim(self, req, res)

        missing_keys = {m["fieldKey"] for m in res["missing"]}
        self.assertIn("booking_rules", missing_keys)
        # Reminders mentioned without email/SMS/WhatsApp channel -> flagged Unclear
        unclear_keys = {u["fieldKey"] for u in res["unclear"]}
        self.assertIn("notification_channel_unclear", unclear_keys)
        self.assertIn("payment_methods_unclear", unclear_keys)
        # Booking clinic should NOT trigger e-commerce shipping/catalog questions!
        self.assertNotIn("shipping_fulfillment", missing_keys)
        self.assertNotIn("catalog_size", missing_keys)
        # "Maybe add a blog later" must be in UNCLEAR (tentative), NOT Confirmed!
        confirmed_keys = {c["fieldKey"] for c in res["confirmed"]}
        self.assertNotIn("deliverable_blog", confirmed_keys)
        self.assertTrue(any(u["fieldKey"] == "tentative_deliverable_blog" for u in res["unclear"]))
        # Responsive already confirmed -> shouldn't ask device compatibility
        self.assertNotIn("device_compatibility", missing_keys)

    def test_saas_dashboard_with_scope_tension(self):
        req = "We need a full analytics dashboard and mobile app with user login, role-based access, Stripe billing, live chat, and inventory tracking. Launch within 1 week on a tight budget."
        res = analyze_request(req)
        assert_all_quotes_verbatim(self, req, res)

        unclear_keys = {u["fieldKey"] for u in res["unclear"]}
        self.assertIn("tension_timeline_vs_scope", unclear_keys)
        # Stripe was explicitly named -> payment_methods should NOT be asked as missing
        missing_keys = {m["fieldKey"] for m in res["missing"]}
        self.assertNotIn("payment_methods", missing_keys)

    def test_validator_rejects_hallucinated_quotes(self):
        req = "Build a 3-page landing page for our bakery by June 10."
        fake_payload = {
            "confirmed": [
                {
                    "id": "c-1",
                    "fieldKey": "page_count",
                    "category": "constraint",
                    "summary": "3 pages",
                    "sourceQuote": "3-page landing page",
                },
                {
                    "id": "c-2",
                    "fieldKey": "fake_budget",
                    "category": "budget",
                    "summary": "Budget is $5,000",
                    "sourceQuote": "$5,000 budget",  # Hallucinated! Not in request!
                },
            ],
            "unclear": [
                {
                    "id": "u-1",
                    "fieldKey": "fake_vague",
                    "category": "subjective_style",
                    "summary": "Modern style",
                    "sourceQuote": "modern luxury",  # Hallucinated!
                }
            ],
            "missing": [
                {
                    "id": "m-1",
                    "fieldKey": "budget",
                    "category": "budget",
                    "summary": "Budget range",
                    "value": "$5,000",  # Should be scrubbed to None!
                    "briefValue": "$5,000",  # Should be scrubbed to "To be confirmed"!
                }
            ],
            "questions": [],
            "briefFields": {},
        }
        validated = validate_analysis_result(req, fake_payload)
        self.assertEqual(len(validated["confirmed"]), 1)
        self.assertEqual(len(validated["unclear"]), 0)
        self.assertEqual(len(validated["rejectedFindings"]), 2)
        self.assertEqual(validated["metrics"]["rejectedByGateCount"], 2)
        self.assertEqual(validated["metrics"]["unsupportedFactsInConfirmed"], 0)
        self.assertEqual(validated["metrics"]["traceabilityPercent"], 100)
        self.assertIsNone(validated["missing"][0]["value"])
        self.assertEqual(validated["missing"][0]["briefValue"], "To be confirmed")

    def test_case_insensitive_quote_returns_original_casing(self):
        req = "Please build a MODERN WebSite soon."
        found = locate_exact_quote(req, "modern website")
        self.assertIsNotNone(found)
        start, end, exact = found  # type: ignore[misc]
        self.assertEqual(exact, "MODERN WebSite")
        self.assertEqual(req[start:end], exact)

    def test_minimal_and_empty_inputs(self):
        empty_res = analyze_request("")
        self.assertEqual(empty_res["metrics"]["totalConfirmed"], 0)
        self.assertEqual(empty_res["metrics"]["readinessLabel"], "Insufficient detail")

        tiny_req = "Make an app ASAP"
        tiny_res = analyze_request(tiny_req)
        assert_all_quotes_verbatim(self, tiny_req, tiny_res)
        self.assertTrue(any(u["fieldKey"] == "platform_type" for u in tiny_res["unclear"]))
        self.assertEqual(tiny_res["metrics"]["readinessLabel"], "Too vague to estimate")

    def test_inr_budget_and_upi_recognition(self):
        req = "Build a Shopify store for my skincare brand with around 60 products. Accept UPI and Cash on Delivery. Budget ₹45,000, launch before August 20."
        res = analyze_request(req)
        assert_all_quotes_verbatim(self, req, res)

        confirmed_keys = {c["fieldKey"] for c in res["confirmed"]}
        self.assertIn("budget", confirmed_keys)
        self.assertIn("timeline", confirmed_keys)
        self.assertIn("feature_payment_methods_explicit", confirmed_keys)

        missing_keys = {m["fieldKey"] for m in res["missing"]}
        self.assertNotIn("budget", missing_keys)
        self.assertNotIn("deadline", missing_keys)
        self.assertNotIn("payment_methods", missing_keys)
        self.assertNotIn("catalog_size", missing_keys)

    def test_checklist_excludes_unconfirmed_items(self):
        req = "Need a landing page for our SaaS startup with a waitlist form."
        res = analyze_request(req)
        assert_all_quotes_verbatim(self, req, res)

        # Every confirmed checklist item must point to a real quote in the request
        for item in res["checklist"]["confirmed"]:
            self.assertIn(item["sourceQuote"], req)
            self.assertEqual(item["origin"], "confirmed_request")

        # Missing items stay cleanly isolated in unresolved checklist
        self.assertGreater(len(res["checklist"]["unresolved"]), 0)
        for item in res["checklist"]["unresolved"]:
            self.assertIn("To be confirmed", item["text"])

    def test_existing_redesign_url_recognized(self):
        req = "Revamp our existing website https://example-studio.com to add a contact form and SEO setup. You write the copy. Budget $3,000–$4,500."
        res = analyze_request(req)
        assert_all_quotes_verbatim(self, req, res)
        confirmed_keys = {c["fieldKey"] for c in res["confirmed"]}
        self.assertIn("existing_url", confirmed_keys)
        self.assertIn("content_ownership_builder", confirmed_keys)
        self.assertIn("budget", confirmed_keys)
        missing_keys = {m["fieldKey"] for m in res["missing"]}
        self.assertNotIn("existing_system", missing_keys)
        self.assertNotIn("content_ownership", missing_keys)
        self.assertNotIn("budget", missing_keys)


if __name__ == "__main__":
    unittest.main()
