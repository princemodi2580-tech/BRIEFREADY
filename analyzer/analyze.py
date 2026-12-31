"""
BriefReady Evidence-Grounded NLP Analysis Engine (Pure Python 3 Stdlib).

Takes a single pasted client project request and extracts:
  - Confirmed items (explicitly stated, strictly anchored to verbatim quotes)
  - Unclear items   (vague wording, hedging, underspecified concepts, tensions)
  - Missing items   (important domain-aware decisions not stated — never guessed)
  - Structured brief fields (confirmed facts only; unresolved = "To be confirmed")
  - Deliverables checklist  (explicit confirmed deliverables only; unresolved separate)
  - Prioritised questions   (scored by impact on Scope, Cost, Schedule, Delivery, Risk)

Every output passes through validator.validate_analysis_result() to guarantee
100% verbatim source quote traceability and zero unsupported assumptions.
"""

from __future__ import annotations

import json
import re
import sys
from typing import Any, Dict, List, Optional, Set, Tuple

from validator import validate_analysis_result


# ---------------------------------------------------------------------------
# Helpers: Span-preserving segmentation & negation detection
# ---------------------------------------------------------------------------

CLAUSE_SPLIT_RE = re.compile(r"(?:\r?\n+|[.!?;]+|\s+(?:but|however|although|except|while)\s+)", re.IGNORECASE)
NEGATION_PREFIX_RE = re.compile(
    r"\b(?:no|not|without|don'?t\s+need|do\s+not\s+need|don'?t\s+want|do\s+not\s+want|"
    r"doesn'?t\s+need|exclude|excluding|skip|avoid|none|zero|no\s+need\s+for|won'?t\s+need|"
    r"will\s+not\s+need|not\s+requiring|not\s+required)\b",
    re.IGNORECASE,
)


def split_clauses_with_spans(text: str) -> List[Tuple[int, int, str]]:
    """Split text into sentence/clause spans while preserving exact character offsets."""
    spans: List[Tuple[int, int, str]] = []
    pos = 0
    for match in CLAUSE_SPLIT_RE.finditer(text):
        seg_start, seg_end = pos, match.start()
        segment = text[seg_start:seg_end]
        if segment.strip():
            leading = len(segment) - len(segment.lstrip())
            trailing = len(segment) - len(segment.rstrip())
            spans.append((seg_start + leading, seg_end - trailing, segment.strip()))
        pos = match.end()
    if pos < len(text):
        segment = text[pos:]
        if segment.strip():
            leading = len(segment) - len(segment.lstrip())
            trailing = len(segment) - len(segment.rstrip())
            spans.append((pos + leading, len(text) - trailing, segment.strip()))
    return spans


def is_negated_at(text: str, match_start: int, match_end: int) -> Optional[Tuple[int, int, str]]:
    """
    Check if a match is negated earlier within the same local clause.
    Returns (neg_clause_start, match_end, exact_span_text) if negated, else None.
    """
    # Look back up to 52 characters, stopping at sentence/comma boundaries
    window_start = max(0, match_start - 52)
    prefix = text[window_start:match_start]
    # Trim prefix after the most recent hard boundary
    boundary = max(
        prefix.rfind("."),
        prefix.rfind("!"),
        prefix.rfind("?"),
        prefix.rfind(";"),
        prefix.rfind("\n"),
        prefix.rfind(","),
    )
    if boundary != -1:
        window_start = window_start + boundary + 1
        prefix = text[window_start:match_start]

    # Stop at contrastive words so "No blog, we need payments" doesn't negate payments
    neg_matches = list(NEGATION_PREFIX_RE.finditer(prefix))
    if not neg_matches:
        return None
    last_neg = neg_matches[-1]
    between = prefix[last_neg.end() :]
    # Ensure negation is reasonably close and not broken by "only" or "just" reversal
    if len(between) > 36 or re.search(r"\b(?:only|just|actually|instead)\b", between, re.I):
        return None
    # Special case: "not just X" is inclusive, not exclusion
    if re.search(r"\bnot\s+just\b", prefix[last_neg.start() :], re.I):
        return None
    abs_neg_start = window_start + last_neg.start()
    return (abs_neg_start, match_end, text[abs_neg_start:match_end])


HEDGE_PREFIX_RE = re.compile(
    r"\b(?:maybe|possibly|perhaps|might\s+(?:add|want|need|include)|could\s+(?:also\s+)?add|if\s+possible|"
    r"nice\s+to\s+have|later\s+(?:on|phase)|phase\s*2|optional(?:ly)?|not\s+sure(?:\s+about|\s+if)?)\b",
    re.IGNORECASE,
)


def is_hedged_at(text: str, match_start: int, match_end: int) -> Optional[Tuple[int, int, str]]:
    """Detect if a feature/deliverable is framed tentatively (e.g., 'maybe add a blog later')."""
    win_start = max(0, match_start - 40)
    win_end = min(len(text), match_end + 32)
    prefix = text[win_start:match_start]
    suffix = text[match_end:win_end]
    # Trim prefix/suffix to sentence boundary
    p_bound = max(prefix.rfind("."), prefix.rfind("!"), prefix.rfind("?"), prefix.rfind("\n"), prefix.rfind(";"))
    if p_bound != -1:
        win_start += p_bound + 1
        prefix = text[win_start:match_start]
    s_bound_candidates = [idx for idx in (suffix.find("."), suffix.find("!"), suffix.find("?"), suffix.find("\n"), suffix.find(";")) if idx != -1]
    if s_bound_candidates:
        suffix = suffix[: min(s_bound_candidates)]

    hm_pre = HEDGE_PREFIX_RE.search(prefix)
    if hm_pre:
        abs_s = win_start + hm_pre.start()
        return (abs_s, match_end, text[abs_s:match_end])
    hm_suf = HEDGE_PREFIX_RE.search(suffix)
    if hm_suf:
        abs_e = match_end + hm_suf.end()
        return (match_start, abs_e, text[match_start:abs_e])
    return None


def _clean_whitespace(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def _title_first(s: str) -> str:
    s = s.strip()
    if not s:
        return s
    return s[0].upper() + s[1:]


# ---------------------------------------------------------------------------
# Knowledge Rules (data-driven, transparent, easy to inspect & test)
# ---------------------------------------------------------------------------

# (fieldKey, label, domain_tag, pattern, is_deliverable, resolves_field)
DELIVERABLE_PATTERNS: List[Tuple[str, str, str, str, bool, bool]] = [
    ("deliverable_ecommerce", "Online store / e-commerce website", "ecommerce", r"\b(?:e[\-\s]?commerce\s+(?:site|website|store|platform)|online\s+(?:store|shop|marketplace)|web\s*store|shopify\s+store|woocommerce\s+store)\b", True, True),
    ("deliverable_landing", "Landing page", "marketing", r"\b(?:landing\s+page|sales\s+page|one[\-\s]?page\s+(?:site|website)|single[\-\s]?page\s+(?:site|website))\b", True, True),
    ("deliverable_portfolio", "Portfolio website", "portfolio", r"\b(?:portfolio\s+(?:site|website|page)?|personal\s+(?:site|website))\b", True, True),
    ("deliverable_website", "Website", "general_web", r"\b(?:web\s*site|web\s+portal|company\s+site|business\s+site)\b", True, True),
    ("deliverable_web_app", "Web application", "webapp", r"\b(?:web\s+app(?:lication)?|saas\s+(?:app|platform|product|tool)|browser[\-\s]?based\s+(?:app|tool))\b", True, True),
    ("deliverable_mobile_app", "Mobile application", "mobile", r"\b(?:mobile\s+app(?:lication)?|ios\s+(?:and|&)\s+android\s+app|android\s+app|ios\s+app|flutter\s+app|react\s+native\s+app)\b", True, True),
    ("deliverable_generic_app", "Application (platform unspecified)", "app_generic", r"(?<!web )(?<!mobile )(?<!ios )(?<!android )(?<!flutter )(?<!native )\bapp\b(?!\s+store)", True, False),
    ("deliverable_dashboard", "Admin / analytics dashboard", "dashboard", r"\b(?:admin\s+(?:panel|dashboard|portal)|analytics\s+dashboard|internal\s+dashboard|dashboard)\b", True, True),
    ("deliverable_api", "Backend API / service", "backend", r"\b(?:rest\s+api|graphql\s+api|backend\s+api|api\s+integration|backend\s+service|api\s+server)\b", True, True),
    ("deliverable_redesign", "Website / product redesign", "redesign", r"\b(?:re[\-\s]?design|revamp|refresh|rebuild|rework|migrate|migration)\b", True, True),
    ("deliverable_blog", "Blog / content site", "content", r"\b(?:blog|news\s+site|magazine\s+site|content\s+hub|knowledge\s+base|documentation\s+site)\b", True, True),
    ("deliverable_marketplace", "Two-sided marketplace", "marketplace", r"\b(?:marketplace|multi[\-\s]?vendor\s+(?:store|platform|site))\b", True, True),
    ("deliverable_booking_platform", "Booking / scheduling system", "booking", r"\b(?:booking\s+(?:system|platform|site|website|app)|appointment\s+(?:system|platform|portal|site)|reservation\s+system)\b", True, True),
    ("deliverable_crm", "CRM / internal management tool", "internal", r"\b(?:crm|inventory\s+(?:system|tracker|app)|erp|internal\s+tool|management\s+(?:system|portal|tool))\b", True, True),
    ("deliverable_lms", "Learning / course platform", "education", r"\b(?:lms|course\s+platform|learning\s+platform|e[\-\s]?learning\s+(?:site|platform|portal))\b", True, True),
    ("deliverable_chatbot", "Chatbot / AI assistant", "ai", r"\b(?:chat\s*bot|ai\s+assistant|virtual\s+assistant)\b", True, True),
    ("deliverable_design", "UI/UX design / prototype", "design", r"\b(?:ui\s*/?\s*ux\s+design|figma\s+(?:design|mockups?|prototype)|wireframes?|clickable\s+prototype)\b", True, True),
    ("deliverable_branding", "Logo / brand identity", "branding", r"\b(?:logo\s+design|brand\s+identity|branding\s+package|style\s+guide)\b", True, True),
]

# Feature patterns: (fieldKey, summary, domain_triggers, pattern, resolves_field)
FEATURE_PATTERNS: List[Tuple[str, str, Set[str], str, bool]] = [
    ("feature_product_browsing", "Users can browse or view products", {"ecommerce"}, r"\b(?:see|view|browse|display|showcase|list|explore)\s+(?:our\s+|the\s+|all\s+)?(?:products?|items?|catalog(?:ue)?|collection|clothing|clothes|menu|courses?|listings?)\b|\bproduct\s+(?:catalog(?:ue)?|gallery|listings?|pages?)\b", False),
    ("feature_purchasing", "Online purchasing / buying flow", {"ecommerce"}, r"\b(?:buy\s+them|buy\s+(?:products?|items?|online|clothes|tickets?|courses?)|purchase\s+(?:products?|items?|online)?|place\s+(?:an\s+)?orders?|order\s+online|checkout|shopping\s+cart|add\s+to\s+cart|\bcart\b)\b", False),
    ("feature_payments", "Payment collection / online payments", {"payments"}, r"\b(?:payments?|pay\s+online|accept\s+payments?|stripe|razorpay|paypal|upi|credit\s*/?\s*debit\s+cards?|card\s+payments?|cash\s+on\s+delivery|\bcod\b|subscriptions?|billing|invoic(?:e|ing)|net\s*banking)\b", False),
    ("feature_payment_methods_explicit", "Explicit payment method(s) specified", {"payments_resolved"}, r"\b(?:stripe|razorpay|paypal|upi|credit\s+(?:and\s+debit\s+)?cards?|debit\s+cards?|cash\s+on\s+delivery|\bcod\b|apple\s+pay|google\s+pay|net\s*banking|bank\s+transfer|paytm|square)\b", True),
    ("feature_auth", "User accounts / login & signup", {"auth"}, r"\b(?:log\s*in|sign\s*in|sign\s*up|register|registration|user\s+accounts?|customer\s+accounts?|patient\s+accounts?|member\s+accounts?|authentication|\bauth\b|profile\s+page|password\s+reset)\b", False),
    ("feature_auth_method_explicit", "Explicit authentication method specified", {"auth_resolved"}, r"\b(?:google\s+(?:login|sign[\-\s]?in|oauth|sso)|sso|single\s+sign[\-\s]?on|oauth|magic\s+link|otp|sms\s+otp|email\s+(?:and\s+|/\s*)?password|2fa|two[\-\s]?factor|mfa)\b", True),
    ("feature_roles", "Role-based access / multiple user types", {"roles"}, r"\b(?:user\s+roles?|role[\-\s]?based|permissions?|admin\s+and\s+staff|doctors?\s+and\s+patients?|buyers?\s+and\s+sellers?|vendors?\s+and\s+customers?|teachers?\s+and\s+students?|rbac)\b", False),
    ("feature_booking", "Appointment / booking / scheduling", {"booking"}, r"\b(?:book\s+(?:appointments?|slots?|tables?|sessions?|rooms?|classes?)|booking\s+(?:flow|calendar|widget|form)?|schedule\s+(?:appointments?|calls?|demos?|visits?)|calendar\s+(?:view|booking|integration)|reservations?|time\s+slots?)\b", False),
    ("feature_search_filter", "Search, filtering, or sorting", {"search"}, r"\b(?:search\s+(?:bar|functionality|box|feature)?|filter(?:s|ing)?(?:\s+by\s+\w+)?|sort(?:ing)?(?:\s+by\s+\w+)?)\b", False),
    ("feature_notifications", "Automated notifications / alerts", {"notifications"}, r"\b(?:notifications?|email\s+alerts?|sms\s+(?:alerts?|reminders?|notifications?)|whatsapp\s+(?:alerts?|reminders?|messages?|updates?)|push\s+notifications?|automated\s+reminders?|reminders?|confirmation\s+emails?)\b", False),
    ("feature_chat", "Messaging / live chat", {"chat"}, r"\b(?:live\s+chat|in[\-\s]?app\s+chat|messaging|direct\s+messages?|support\s+chat|whatsapp\s+chat\s+button)\b", False),
    ("feature_reviews", "Reviews, ratings, or testimonials", {"reviews"}, r"\b(?:reviews?\s+(?:and\s+ratings?|section)?|star\s+ratings?|ratings?|testimonials?|customer\s+feedback)\b", False),
    ("feature_analytics", "Analytics, reporting, or metrics", {"dashboard"}, r"\b(?:analytics|reports?|reporting|kpis?|metrics?|charts?|graphs?|sales\s+tracking|revenue\s+tracking|usage\s+stats?)\b", False),
    ("feature_export", "Data export (CSV / Excel / PDF)", {"export"}, r"\b(?:export\s+(?:to\s+)?(?:csv|excel|pdf|xlsx)|download\s+(?:as\s+)?(?:csv|pdf|report|invoice)|csv\s+export|pdf\s+generation)\b", False),
    ("feature_upload", "File / image / document uploads", {"uploads"}, r"\b(?:file\s+uploads?|image\s+uploads?|upload\s+(?:photos?|documents?|files?|pdfs?|resumes?)|media\s+gallery|photo\s+gallery|document\s+upload)\b", False),
    ("feature_forms", "Contact / inquiry / lead form", {"forms"}, r"\b(?:contact\s+form|inquiry\s+form|enquiry\s+form|lead\s+(?:form|capture)|quote\s+request\s+form|signup\s+form|waitlist\s+form|newsletter\s+(?:signup|form)|application\s+form)\b", False),
    ("feature_cms", "Content management / self-editing (CMS)", {"cms"}, r"\b(?:cms|edit\s+content|update\s+(?:pages?|products?|text|blog)\s+(?:myself|ourselves|easily)|manage\s+(?:blog|content|posts?|products?|menu|inventory)|headless\s+cms|strapi|sanity|contentful)\b", False),
    ("feature_maps", "Maps / location / tracking", {"maps"}, r"\b(?:google\s+maps?|interactive\s+map|store\s+locator|location\s+tracking|live\s+tracking|directions?\s+map|gps\s+tracking)\b", False),
    ("feature_multilang", "Multi-language / localization support", {"i18n"}, r"\b(?:multi[\-\s]?lang(?:uage)?|bilingual|multiple\s+languages?|english\s+and\s+(?:hindi|spanish|french|german|arabic|tamil|bengali)|i18n|locali[sz]ation|translations?)\b", False),
    ("feature_shipping", "Shipping / delivery fulfillment", {"shipping"}, r"\b(?:shipping|home\s+delivery|courier|dispatch|order\s+tracking|track\s+(?:their\s+)?orders?|delivery\s+options?|shiprocket|fedex|ups|dhl|pickup\s+(?:in[\-\s]?store|option))\b", False),
    ("feature_inventory", "Inventory / stock management", {"ecommerce", "inventory"}, r"\b(?:inventory(?:\s+management|\s+tracking)?|stock\s+(?:levels?|management|tracking|alerts?)|out[\-\s]?of[\-\s]?stock)\b", False),
    ("feature_wishlist_coupons", "Discounts / coupons / wishlist", {"ecommerce"}, r"\b(?:coupons?|discount\s+codes?|promo\s+codes?|wish\s*list|gift\s+cards?|loyalty\s+points?)\b", False),
    ("feature_dark_mode", "Dark mode / theme switching", {"ui"}, r"\b(?:dark\s+mode|light\s+and\s+dark\s+theme|theme\s+toggle)\b", False),
    ("feature_seo", "SEO setup / optimization", {"seo"}, r"\b(?:seo(?:\s+friendly|\s+optimi[sz]ation|\s+setup)?|search\s+engine\s+optimi[sz]ation|meta\s+tags?|google\s+search\s+visibility)\b", False),
    ("feature_responsive", "Mobile-responsive layout", {"responsive"}, r"\b(?:mobile[\-\s]?responsive|mobile[\-\s]?friendly|responsive\s+design|works?\s+(?:great\s+)?on\s+(?:mobile|phones?|tablets?)|desktop\s+and\s+mobile)\b", False),
    ("feature_accessibility", "Accessibility compliance", {"a11y"}, r"\b(?:wcag(?:\s+2\.[012]\s*aa?)?|accessibility|accessible\s+to\s+screen\s+readers?|ada\s+compliant|a11y)\b", False),
    ("feature_integrations", "Third-party tool / API integration", {"integrations"}, r"\b(?:integrat(?:e|ion|ions)\s+(?:with\s+)?[a-z0-9\s\.]{2,28}|sync\s+with\s+[a-z0-9\s\.]{2,24}|connect\s+(?:to|with)\s+[a-z0-9\s\.]{2,24}|google\s+calendar|slack|hubspot|salesforce|mailchimp|sendgrid|twilio|whatsapp\s+(?:business\s+)?api|zapier|airtable|google\s+sheets?|crm\s+integration|erp\s+integration)\b", False),
    ("feature_social", "Social media links / sharing", {"social"}, r"\b(?:social\s+media\s+(?:links?|feeds?|icons?|sharing)|instagram\s+feed|share\s+on\s+(?:whatsapp|twitter|linkedin|instagram))\b", False),
    ("feature_domain_hosting", "Domain / hosting / deployment setup", {"hosting_mentioned"}, r"\b(?:hosting|deploy(?:ment|ed)?\s+(?:to|on)\s+(?:vercel|netlify|aws|render|heroku|cpanel|hostinger|digitalocean|azure|gcp|our\s+server)|already\s+have\s+(?:a\s+)?domain|bought\s+(?:a\s+)?domain|domain\s+name|ssl\s+certificate)\b", False),
    ("feature_maintenance", "Ongoing maintenance / support", {"support"}, r"\b(?:maintenance|ongoing\s+support|post[\-\s]?launch\s+support|bug\s+fixes?\s+after\s+launch|retainer|monthly\s+support)\b", False),
    ("feature_performance", "Fast loading / performance requirement", {"perf"}, r"\b(?:fast[\-\s]?loading|load\s+in\s+under\s+\d+\s*(?:s|sec|seconds?)|lighthouse\s+(?:score\s+)?\d+|high\s+performance|page\s+speed)\b", False),
]

BUSINESS_DOMAINS: List[Tuple[str, str, str]] = [
    ("ecommerce", "clothing / fashion business", r"\b(?:clothing|apparel|fashion|boutique|garment|streetwear|sneaker|jewelry|jewellery|accessories)\s+(?:business|brand|store|shop|label)\b"),
    ("ecommerce", "retail / product business", r"\b(?:e[\-\s]?commerce|online\s+shop|online\s+store|retail\s+business|d2c\s+brand|product\s+business|furniture\s+store|flower\s+shop|book\s*store|skincare\s+brand|cosmetics\s+brand)\b"),
    ("restaurant", "restaurant / food business", r"\b(?:restaurant|cafe|café|bakery|catering|food\s+delivery|cloud\s+kitchen|pizzeria|bistro|coffee\s+shop)\b"),
    ("healthcare", "clinic / healthcare practice", r"\b(?:clinic|dental|dentist|hospital|doctor|medical|healthcare|therapy|therapist|pharmacy|physiotherapy|diagnostics?|lab\s+booking)\b"),
    ("fitness", "gym / fitness / wellness studio", r"\b(?:gym|fitness|yoga|pilates|wellness|spa|salon|barber\s*shop|beauty\s+studio|personal\s+train(?:er|ing))\b"),
    ("education", "education / coaching / school", r"\b(?:school|college|university|coaching|tutoring|academy|edtech|training\s+institute|online\s+courses?|students?)\b"),
    ("real_estate", "real estate / property", r"\b(?:real\s+estate|property\s+listings?|apartments?|brokerage|builders?|construction\s+company|interior\s+design)\b"),
    ("travel", "travel / hospitality", r"\b(?:hotel|resort|homestay|travel\s+agency|tour\s+operator|villa|hospitality|event\s+venue)\b"),
    ("saas", "B2B / SaaS product", r"\b(?:saas|b2b\s+(?:platform|app|tool|startup|company)|startup\s+mvp|subscription\s+platform)\b"),
    ("agency", "agency / consulting / services", r"\b(?:agency|consultancy|consulting\s+firm|law\s+firm|accounting\s+firm|architecture\s+studio|freelance\s+business|photographer|videographer|event\s+planner)\b"),
    ("nonprofit", "nonprofit / community organization", r"\b(?:non[\-\s]?profit|ngo|charity|foundation|community\s+group|club|society|donations?)\b"),
    ("logistics", "logistics / warehouse / operations", r"\b(?:logistics|warehouse|fleet|courier|supply\s+chain|operations\s+team|field\s+staff)\b"),
]

TECH_MENTIONS_RE = re.compile(
    r"\b(?:react(?:\.js)?|next\.?js|vue(?:\.js)?|angular|svelte|wordpress|webflow|shopify|woocommerce|wix|squarespace|"
    r"node(?:\.js)?|express|python|django|flask|fastapi|php|laravel|rails|mongodb|postgres(?:ql)?|mysql|firebase|supabase|"
    r"tailwind(?:\s+css)?|bootstrap|flutter|react\s+native|swift|kotlin|aws|vercel|netlify|heroku|digitalocean|cloudflare|"
    r"figma|hubspot|salesforce|stripe|razorpay|paypal|zapier|sanity|strapi|contentful)\b",
    re.IGNORECASE,
)

# Concrete numbers / constraints
BUDGET_RE = re.compile(
    r"(?:"
    r"(?:\$|₹|€|£|usd|inr|eur|gbp|rs\.?)\s*\d[\d,]*(?:\.\d+)?\s*(?:k|lakh|lakhs|cr|m)?"
    r"(?:\s*(?:[-–—to]+)\s*(?:\$|₹|€|£|usd|inr|eur|gbp|rs\.?)?\s*\d[\d,]*(?:\.\d+)?\s*(?:k|lakh|lakhs|cr|m)?)?"
    r"|\b\d[\d,]*(?:\.\d+)?\s*(?:k|lakh|lakhs)\s*(?:inr|usd|eur|gbp|rs\.?|budget|rupees|dollars)?\b"
    r"|\bbudget(?:\s+(?:is|of|around|under|max|up\s+to))?\s*(?:\$|₹|€|£|rs\.?|inr|usd)?\s*\d[\d,]*\s*(?:k|lakh|lakhs|dollars|rupees)?\b"
    r")",
    re.IGNORECASE,
)

MONTHS = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
CONCRETE_DATE_RE = re.compile(
    rf"\b(?:(?:by|before|on|deadline(?:\s+is)?|launch(?:\s+date)?(?:\s+is)?|due(?:\s+on)?|target(?:\s+is)?)\s+)?"
    rf"(?:"
    rf"{MONTHS}\s+\d{{1,2}}(?:st|nd|rd|th)?(?:,?\s+\d{{4}})?"
    rf"|\d{{1,2}}(?:st|nd|rd|th)?\s+{MONTHS}(?:,?\s+\d{{4}})?"
    rf"|\d{{4}}-\d{{2}}-\d{{2}}"
    rf"|\d{{1,2}}/\d{{1,2}}/\d{{2,4}}"
    rf"|(?:by|before|due)\s+(?:this\s+|next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|end\s+of\s+(?:the\s+)?(?:week|month|quarter|year)|eow|eom|q[1-4](?:\s+\d{{4}})?)"
    rf"|(?:in|within|over\s+the\s+next)\s+(?:\d+|one|two|three|four|five|six|seven|eight|ten|twelve)\s*(?:days?|weeks?|months?)"
    rf"|\b\d+[\-\s]?(?:day|week|month)\s+(?:deadline|timeline|sprint|turnaround)\b"
    rf")\b",
    re.IGNORECASE,
)

PAGE_COUNT_RE = re.compile(
    r"\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*[\-\s]?(?:pages?|screens?|views?|tabs?|sections?)\b"
    r"|\bsingle[\-\s]?page\b"
    r"|\bone[\-\s]?pager?\b",
    re.IGNORECASE,
)

QUANTITY_RE = re.compile(
    r"\b(?:~|around|about|up\s+to|over|at\s+least)?\s*\d[\d,]*\+?\s*(?:products?|items?|skus?|users?|customers?|members?|employees?|staff|doctors?|students?|courses?|vendors?|listings?|posts?|articles?|locations?|branches?|languages?)\b",
    re.IGNORECASE,
)

CONTENT_OWNER_CLIENT_RE = re.compile(
    r"\b(?:i|we|our\s+team|the\s+client)\s+(?:will|can|already|have|'ll|'ve)\s+(?:provide|supply|share|send|have|got|prepared|handle|write|own|give)(?:\s+[a-z]+){0,3}\s*(?:photos?|images?|pictures?|videos?|copy|content|text|logo|branding|brand\s+(?:assets?|guidelines?)|figma(?:\s+files?)?|designs?|product\s+(?:list|data|sheet|photos?|descriptions?|details?)|csv|spreadsheet|menu|assets?)\b",
    re.IGNORECASE,
)

CONTENT_OWNER_BUILDER_RE = re.compile(
    r"\b(?:you\s+(?:will\s+)?(?:write|create|source|design|provide|handle)|need\s+(?:you\s+to\s+)?(?:write|create|source)|include\s+(?:copywriting|stock\s+photos?|content\s+writing)|help\s+(?:us\s+)?with\s+(?:copy|content|writing|photos?|branding|logo))\b",
    re.IGNORECASE,
)

ACCEPTANCE_EXPLICIT_RE = re.compile(
    r"\b(?:acceptance\s+criteria|definition\s+of\s+done|done\s+when|ready\s+when|success\s+criteria|must\s+pass|lighthouse\s+(?:score\s+)?\d+|tested\s+on\s+(?:chrome|safari|ios|android|mobile\s+and\s+desktop)|deliver\s+(?:the\s+)?source\s+code|hand\s*over\s+(?:the\s+)?(?:repo|repository|source\s+code|codebase|documentation)|staging\s+(?:link|site|environment))\b",
    re.IGNORECASE,
)

GOAL_CLAUSE_RE = re.compile(
    r"\b(?:so\s+(?:that\s+)?(?:customers?|users?|visitors?|patients?|students?|clients?|staff|admins?|people|members?|buyers?|teams?)\s+can\s+[^.!?\n,;]+|"
    r"goal\s+is\s+to\s+[^.!?\n,;]+|"
    r"objective\s+is\s+to\s+[^.!?\n,;]+|"
    r"main\s+(?:goal|purpose|aim)\s+is\s+[^.!?\n,;]+|"
    r"allows?\s+(?:customers?|users?|visitors?|patients?|students?|clients?|staff|admins?|members?|teams?)\s+to\s+[^.!?\n,;]+)",
    re.IGNORECASE,
)

AUDIENCE_RE = re.compile(
    r"\b(?:target\s+audience\s+(?:is|:)\s*[^.!?\n,;]+|"
    r"for\s+(?:our|my|their)?\s*(?:customers?|b2b\s+clients?|b2c\s+customers?|students?|patients?|parents?|small\s+businesses?|freelancers?|internal\s+(?:team|staff)|sales\s+team|warehouse\s+staff|field\s+agents?|vendors?|subscribers?|members?|shoppers?|tourists?|diners?|local\s+clients?))\b",
    re.IGNORECASE,
)

# Vagueness / Ambiguity rules:
# (pattern, category, label, open_decision, suggested_question, priority, impacts, impact_score)
VAGUE_PATTERNS: List[Tuple[str, str, str, str, str, str, List[str], int]] = [
    # Aesthetic & subjective quality
    (r"\bmodern\b", "subjective_style", 'Subjective design term: "modern"', "Visual style, layout direction, typography, and brand tone are undefined.", "What does “modern” mean for your brand—can you share 2–3 reference websites you like?", "medium", ["Scope", "Delivery"], 68),
    (r"\bclean(?:\s+and\s+simple|\s+design|\s+ui|\s+look)?\b", "subjective_style", 'Subjective design term: "clean"', "Whitespace, visual density, and UI style preferences are open to interpretation.", "Could you share a couple of examples showing the “clean” visual feel you have in mind?", "low", ["Delivery"], 48),
    (r"\bminimal(?:ist)?\b", "subjective_style", 'Subjective design term: "minimal"', "How much content or feature set should be simplified vs hidden is unspecified.", "When you say “minimal”, should we pare back content/features or keep all info with sparse styling?", "low", ["Scope", "Delivery"], 50),
    (r"\bsimple\b", "subjective_scope", 'Vague complexity term: "simple"', "“Simple” could mean a single static page or a stripped-down interactive flow.", "What specifically should be kept “simple”—the design, the user workflow, or the number of features?", "medium", ["Scope", "Cost"], 70),
    (r"\b(?:sleek|stunning|attractive|eye[\-\s]?catching|catchy|fresh|vibrant|cool|nice|awesome|beautiful|polished|professional|premium|luxury|high[\-\s]?end|world[\-\s]?class)\b", "subjective_style", "Subjective quality adjective", "Design quality and aesthetic expectations vary widely between people.", "Do you have brand guidelines or 2–3 reference sites that reflect the look you want?", "medium", ["Delivery"], 55),
    (r"\b(?:user[\-\s]?friendly|intuitive|easy\s+to\s+use|seamless|smooth)\b", "subjective_quality", "Unmeasurable usability term", "No specific usability standard, target user skill level, or acceptance test is defined.", "Are there specific tasks users must complete easily (e.g., checkout in 2 steps or mobile-first flow)?", "low", ["Delivery", "Risk"], 46),
    (r"\b(?:fast|quick\s+loading|super\s+fast|blazing\s+fast)\b", "subjective_quality", "Unmeasured performance target", "No numeric speed target (e.g., load time or Core Web Vitals) is stated.", "Do you have a specific performance target (such as loading under 2 seconds on mobile) or Lighthouse benchmark?", "low", ["Risk", "Delivery"], 42),
    (r"\b(?:scalable|robust|enterprise[\-\s]?grade|future[\-\s]?proof|highly\s+secure|secure)\b", "subjective_quality", "Undefined non-functional requirement", "Scale targets (traffic/users) and security/compliance needs are not quantified.", "What expected user/traffic volume and security or compliance rules (e.g., GDPR, SOC 2, backups) should we plan for?", "high", ["Cost", "Risk", "Scope"], 80),
    (r"\b(?:like|similar\s+to|inspired\s+by|clone\s+of)\s+[A-Z]?[A-Za-z0-9]+(?:\.[A-Za-z]{2,})?\b", "subjective_reference", "Open-ended external reference", "It is unclear which exact features or visual elements to borrow versus leave out.", "Which specific parts of that reference should we match (layout, flow, features) and what should be different?", "medium", ["Scope", "Cost"], 72),

    # Vague timeline / urgency
    (r"\b(?:asap|as\s+soon\s+as\s+possible|right\s+away|immediately|urgent(?:ly)?|rush)\b", "vague_timeline", "Urgent but undated timeline", "No concrete calendar date, launch milestone, or review turnaround is specified.", "What is your exact target launch date, and is it tied to a fixed event or flexible?", "high", ["Schedule", "Cost", "Risk"], 96),
    (r"\b(?:quickly|quick\s+turnaround|soon|in\s+a\s+hurry|fast\s+turnaround|pretty\s+soon|very\s+soon)\b", "vague_timeline", "Vague urgency without deadline", "Delivery urgency is implied, but no actual target date or timeframe is given.", "What specific target date or number of weeks do you need this launched by?", "high", ["Schedule", "Cost"], 94),
    (r"\b(?:sometime(?:\s+soon)?|no\s+rush|whenever|flexible\s+timeline|later\s+(?:this|next)\s+(?:month|year|quarter)|early\s+next\s+(?:month|year)|next\s+quarter|before\s+(?:the\s+)?launch|before\s+(?:the\s+)?event)\b", "vague_timeline", "Unfixed schedule reference", "Timeline lacks a firm date or milestone schedule for feedback and sign-off.", "Could you confirm a realistic target launch date and any interim milestones we should hit?", "medium", ["Schedule"], 66),

    # Vague scope / quantity / hedging
    (r"\b(?:a\s+few|several|some|many|lots\s+of|a\s+couple\s+of|bunch\s+of|handful\s+of)\s+[a-z]+\b", "vague_scope", "Imprecise quantity / count", "Exact item, page, feature, or user counts directly change effort and cost.", "Could you give exact counts or ranges for those items/pages/features?", "medium", ["Scope", "Cost"], 74),
    (r"\b(?:etc\.?|and\s+more|and\s+so\s+on|and\s+stuff|things\s+like\s+that|and\s+similar)\b", "vague_scope", "Open-ended list terminator", "Additional unspecified items are implied and could cause scope creep.", "What specific items are covered by “etc.” / “and more”, so we lock down the exact list?", "medium", ["Scope", "Risk"], 76),
    (r"\b(?:everything|all\s+(?:the\s+)?features|full[\-\s]?featured|complete\s+(?:solution|system|platform|package|website)|standard\s+features|usual\s+features|typical\s+features|basic\s+(?:features|version|website|site|setup))\b", "vague_scope", "Broad bundled scope phrase", "Different stakeholders assume completely different feature lists for “basic” or “complete”.", "Which exact must-have features are included in v1, and which can wait for a later phase?", "high", ["Scope", "Cost", "Schedule"], 84),
    (r"\b(?:maybe|possibly|might\s+(?:want|need)|probably|if\s+possible|nice\s+to\s+have|we\s+think|not\s+sure(?:\s+yet)?|\btbd\b|to\s+be\s+decided|perhaps|optionally)\b", "hedging", "Tentative / undecided phrasing", "It is unclear whether this item belongs in the initial scope or a later phase.", "Should this be treated as a must-have for launch, a phase-2 option, or excluded for now?", "medium", ["Scope", "Cost"], 67),

    # Vague budget
    (r"\b(?:cheap|affordable|budget[\-\s]?friendly|low\s+cost|tight\s+budget|reasonable\s+(?:price|rate|budget)|not\s+too\s+expensive|good\s+deal|minimal\s+budget|limited\s+budget|small\s+budget|flexible\s+budget|fair\s+price|competitive\s+price)\b", "vague_budget", "Unquantified budget expectation", "Qualitative pricing terms do not define an actual budget range or ceiling.", "What approximate budget range (or ceiling) are you working with for this project?", "high", ["Cost", "Scope"], 90),

    # Underspecified technical / product phrases
    (r"\b(?:ai[\-\s]?powered|using\s+ai|with\s+ai|smart\s+(?:features?|recommendations?|search)|automated\s+workflow|automation)\b", "underspecified_feature", "Broad AI / automation claim", "The exact task, accuracy expectations, data source, and AI/API costs are undefined.", "What exact manual task should be automated/AI-powered, and is there an API cost budget or accuracy expectation?", "high", ["Scope", "Cost", "Risk"], 82),
    (r"\b(?:mobile\s+support|work\s+on\s+mobile|mobile\s+version)\b", "underspecified_feature", "Mobile format ambiguous", "It is unclear whether “mobile” means a responsive website, PWA, or native iOS/Android apps.", "Should mobile users use a responsive website in their browser, or do you need native iOS/Android apps?", "high", ["Scope", "Cost", "Schedule"], 85),
    (r"\b(?:small|big|large|medium)\s+(?:website|site|app|store|platform|system|project|business)\b", "vague_scope", "Relative size descriptor", "Size adjectives don't quantify pages, products, modules, or traffic.", "Roughly how many pages/screens, products, or active users should this handle at launch?", "medium", ["Scope", "Cost"], 62),
]

# Keywords that mean a general Missing decision has already been answered
def _is_field_resolved(field_key: str, resolved_flags: Set[str], text: str) -> bool:
    return field_key in resolved_flags


# ---------------------------------------------------------------------------
# Main Analyzer
# ---------------------------------------------------------------------------

def analyze_request(raw_text: str) -> Dict[str, Any]:
    """Analyze a single pasted project request with strict verbatim evidence."""
    text = raw_text if isinstance(raw_text, str) else ""
    confirmed: List[Dict[str, Any]] = []
    unclear: List[Dict[str, Any]] = []
    missing: List[Dict[str, Any]] = []
    questions: List[Dict[str, Any]] = []

    domains_detected: Set[str] = set()
    features_detected: Set[str] = set()
    exclusions_detected: Set[str] = set()
    resolved_flags: Set[str] = set()

    fid_counter = 1
    qid_counter = 1

    def next_fid(prefix: str) -> str:
        nonlocal fid_counter
        fid = f"{prefix}-{fid_counter}"
        fid_counter += 1
        return fid

    def next_qid() -> str:
        nonlocal qid_counter
        qid = f"q-{qid_counter}"
        qid_counter += 1
        return qid

    def add_confirmed(
        field_key: str,
        category: str,
        summary: str,
        quote: str,
        start: int,
        end: int,
        detail: str = "",
        is_deliverable: bool = False,
        resolves_field: bool = False,
    ) -> None:
        confirmed.append(
            {
                "id": next_fid("c"),
                "fieldKey": field_key,
                "category": category,
                "summary": summary,
                "detail": detail,
                "sourceQuote": quote,
                "startOffset": start,
                "endOffset": end,
                "isDeliverable": is_deliverable,
                "resolvesField": resolves_field,
            }
        )

    def add_unclear(
        field_key: str,
        category: str,
        summary: str,
        open_decision: str,
        quote: str,
        start: int,
        end: int,
        priority: str = "medium",
        impacts: Optional[List[str]] = None,
        suggested_question: Optional[str] = None,
        impact_score: int = 60,
        secondary_quote: Optional[str] = None,
    ) -> str:
        uid = next_fid("u")
        unclear.append(
            {
                "id": uid,
                "fieldKey": field_key,
                "category": category,
                "summary": summary,
                "openDecision": open_decision,
                "sourceQuote": quote,
                "startOffset": start,
                "endOffset": end,
                "secondaryQuote": secondary_quote,
                "priority": priority,
                "impacts": impacts or ["Scope"],
            }
        )
        if suggested_question:
            questions.append(
                {
                    "id": next_qid(),
                    "linkedFindingId": uid,
                    "fieldKey": field_key,
                    "text": suggested_question,
                    "whyItMatters": open_decision,
                    "priority": priority,
                    "impacts": impacts or ["Scope"],
                    "impactScore": impact_score,
                    "allowDespiteConfirmed": True,
                }
            )
        return uid

    def add_missing(
        field_key: str,
        category: str,
        summary: str,
        why_missing_matters: str,
        question_text: str,
        priority: str = "medium",
        impacts: Optional[List[str]] = None,
        impact_score: int = 65,
    ) -> None:
        mid = next_fid("m")
        missing.append(
            {
                "id": mid,
                "fieldKey": field_key,
                "category": category,
                "summary": summary,
                "whyItMatters": why_missing_matters,
                "priority": priority,
                "impacts": impacts or ["Scope"],
            }
        )
        questions.append(
            {
                "id": next_qid(),
                "linkedFindingId": mid,
                "fieldKey": field_key,
                "text": question_text,
                "whyItMatters": why_missing_matters,
                "priority": priority,
                "impacts": impacts or ["Scope"],
                "impactScore": impact_score,
            }
        )

    # ------------------------------------------------------------------
    # 1. Deliverables & Exclusions
    # ------------------------------------------------------------------
    seen_deliverable_keys: Set[str] = set()
    primary_deliverable_label: Optional[str] = None
    for fkey, label, dom, pattern, is_deliv, resolves in DELIVERABLE_PATTERNS:
        # Don't add generic "website" if a more specific site/store/portfolio/booking site already matches the exact same word
        for match in re.finditer(pattern, text, re.IGNORECASE):
            m_start, m_end = match.span()
            quote = text[m_start:m_end]
            neg = is_negated_at(text, m_start, m_end)
            if neg:
                n_start, n_end, n_quote = neg
                exclusions_detected.add(dom)
                add_confirmed(
                    field_key=f"excl_{dom}",
                    category="exclusion",
                    summary=f"Excluded / not needed: {label}",
                    quote=n_quote,
                    start=n_start,
                    end=n_end,
                    detail="Client explicitly stated this is not required.",
                    is_deliverable=False,
                    resolves_field=True,
                )
                break
            if fkey == "deliverable_website" and any(
                c["isDeliverable"] and c["startOffset"] <= m_start and m_end <= c["endOffset"]
                for c in confirmed
            ):
                continue
            if fkey == "deliverable_generic_app" and (
                "deliverable_mobile_app" in seen_deliverable_keys
                or "deliverable_web_app" in seen_deliverable_keys
            ):
                continue

            # Hedged deliverable (e.g., "Maybe add a blog later") goes to Unclear, NOT Confirmed!
            hedge = is_hedged_at(text, m_start, m_end)
            if hedge and fkey != "deliverable_generic_app":
                h_start, h_end, h_quote = hedge
                add_unclear(
                    field_key=f"tentative_{fkey}",
                    category="hedging",
                    summary=f'Tentative scope (not confirmed): {label}',
                    open_decision=f'Mentioned tentatively ("{h_quote}"). Do not assume it is in v1 scope or pricing without confirmation.',
                    quote=h_quote,
                    start=h_start,
                    end=h_end,
                    priority="medium",
                    impacts=["Scope", "Cost"],
                    suggested_question=f"Should {label.lower()} be included in the initial launch, or saved for a later phase?",
                    impact_score=64,
                )
                seen_deliverable_keys.add(fkey)
                break

            seen_deliverable_keys.add(fkey)
            domains_detected.add(dom)
            if not primary_deliverable_label:
                primary_deliverable_label = label

            if fkey == "deliverable_generic_app":
                add_unclear(
                    field_key="platform_type",
                    category="underspecified_feature",
                    summary='Platform type ambiguous: "app"',
                    open_decision="It is unclear whether “app” means a web app, iOS/Android mobile app, or desktop software.",
                    quote=quote,
                    start=m_start,
                    end=m_end,
                    priority="high",
                    impacts=["Scope", "Cost", "Schedule"],
                    suggested_question="Should this “app” be a web application, a native iOS/Android mobile app, or both?",
                    impact_score=92,
                )
            else:
                add_confirmed(
                    field_key=fkey,
                    category="deliverable",
                    summary=label,
                    quote=quote,
                    start=m_start,
                    end=m_end,
                    detail="Explicitly requested deliverable.",
                    is_deliverable=is_deliv,
                    resolves_field=resolves,
                )
            break

    # ------------------------------------------------------------------
    # 2. Business Domain Context
    # ------------------------------------------------------------------
    business_context_label: Optional[str] = None
    for dom, label, pattern in BUSINESS_DOMAINS:
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            domains_detected.add(dom)
            if not business_context_label:
                business_context_label = label
            add_confirmed(
                field_key=f"domain_{dom}",
                category="audience",
                summary=f"Business context: {label}",
                quote=text[match.start() : match.end()],
                start=match.start(),
                end=match.end(),
                detail="Domain stated explicitly in the client request.",
                resolves_field=True,
            )
            break

    # ------------------------------------------------------------------
    # 3. Features & Negated Features
    # ------------------------------------------------------------------
    for fkey, summary, dtriggers, pattern, resolves in FEATURE_PATTERNS:
        match = re.search(pattern, text, re.IGNORECASE)
        if not match:
            continue
        m_start, m_end = match.span()
        neg = is_negated_at(text, m_start, m_end)
        if neg:
            n_start, n_end, n_quote = neg
            exclusions_detected.update(dtriggers)
            if "payments" in dtriggers or "payments_resolved" in dtriggers:
                exclusions_detected.add("payments")
                resolved_flags.add("payment_methods")
            if "shipping" in dtriggers:
                exclusions_detected.add("shipping")
                resolved_flags.add("shipping_fulfillment")
            if "auth" in dtriggers:
                exclusions_detected.add("auth")
                resolved_flags.add("auth_method")
            if "cms" in dtriggers:
                resolved_flags.add("content_editing")
            add_confirmed(
                field_key=f"excl_{fkey}",
                category="exclusion",
                summary=f"Out of scope / excluded: {summary}",
                quote=n_quote,
                start=n_start,
                end=n_end,
                detail="Client explicitly ruled this out; excluded from checklist and questions.",
                is_deliverable=False,
                resolves_field=True,
            )
            continue

        # Skip duplicate generic feature span already captured by a more specific deliverable (e.g. "booking website" -> don't re-list "booking")
        if fkey == "feature_booking" and any(
            c["fieldKey"] == "deliverable_booking_platform" and c["startOffset"] <= m_start and m_end <= c["endOffset"]
            for c in confirmed
        ):
            continue

        # Hedged feature goes to Unclear rather than Confirmed!
        hedge = is_negated_at(text, m_start, m_end) is None and is_hedged_at(text, m_start, m_end)
        if hedge:
            h_start, h_end, h_quote = hedge
            add_unclear(
                field_key=f"tentative_{fkey}",
                category="hedging",
                summary=f"Tentative feature (not confirmed): {summary}",
                open_decision="Client phrased this tentatively, so it should be confirmed before adding to scope or estimate.",
                quote=h_quote,
                start=h_start,
                end=h_end,
                priority="medium",
                impacts=["Scope", "Cost"],
                suggested_question=f'Should "{summary}" be included in v1, or treated as optional/phase 2?',
                impact_score=63,
            )
            continue

        features_detected.add(fkey)
        domains_detected.update(dtriggers)
        if fkey == "feature_payment_methods_explicit":
            resolved_flags.add("payment_methods")
        if fkey == "feature_auth_method_explicit":
            resolved_flags.add("auth_method")
        if fkey == "feature_shipping":
            # Shipping mentioned, still check if details are vague
            pass
        if fkey == "feature_domain_hosting":
            resolved_flags.add("hosting_mentioned")
        if fkey == "feature_maintenance":
            resolved_flags.add("maintenance")
        if fkey == "feature_accessibility":
            resolved_flags.add("acceptance_partial")

        detail = "Explicitly mentioned requirement."
        if match.group(0).lower().strip() == "buy them":
            detail = "Explicit buying requirement (pronoun “them” refers to the items/products mentioned earlier)."

        add_confirmed(
            field_key=fkey,
            category="feature",
            summary=summary,
            quote=text[m_start:m_end],
            start=m_start,
            end=m_end,
            detail=detail,
            is_deliverable=False,
            resolves_field=resolves,
        )

    # Extra check: "so customers can X" or goal clauses
    for match in GOAL_CLAUSE_RE.finditer(text):
        g_quote = text[match.start() : match.end()].strip().rstrip(",;.")
        g_start = match.start()
        g_end = g_start + len(g_quote)
        if not is_negated_at(text, g_start, g_end):
            add_confirmed(
                field_key="project_goal",
                category="goal",
                summary="Stated user goal / outcome",
                quote=g_quote,
                start=g_start,
                end=g_end,
                detail="Outcome the client wants users to achieve.",
                resolves_field=True,
            )
            break

    # Audience mentions (if distinct from business context)
    for match in AUDIENCE_RE.finditer(text):
        a_quote = text[match.start() : match.end()].strip().rstrip(",;.")
        a_start = match.start()
        a_end = a_start + len(a_quote)
        if not any(c["category"] == "audience" and c["startOffset"] <= a_start and a_end <= c["endOffset"] for c in confirmed):
            if not is_negated_at(text, a_start, a_end):
                add_confirmed(
                    field_key="target_audience",
                    category="audience",
                    summary=f"Intended users: {_clean_whitespace(a_quote)}",
                    quote=a_quote,
                    start=a_start,
                    end=a_end,
                    detail="Target user group referenced in the request.",
                    resolves_field=True,
                )
                break

    # ------------------------------------------------------------------
    # 4. Concrete Constraints (Tech, Budget, Timeline, Page Count, Quantities, Ownership, Acceptance)
    # ------------------------------------------------------------------
    tech_found: List[str] = []
    for match in TECH_MENTIONS_RE.finditer(text):
        t_start, t_end = match.span()
        t_quote = text[t_start:t_end]
        if is_negated_at(text, t_start, t_end):
            add_confirmed(
                field_key=f"excl_tech_{t_quote.lower()}",
                category="exclusion",
                summary=f"Technology excluded: {t_quote}",
                quote=is_negated_at(text, t_start, t_end)[2],  # type: ignore[index]
                start=is_negated_at(text, t_start, t_end)[0],  # type: ignore[index]
                end=t_end,
                detail="Client excluded this technology.",
            )
            continue
        if t_quote.lower() not in tech_found:
            tech_found.append(t_quote.lower())
            add_confirmed(
                field_key=f"tech_{t_quote.lower()}",
                category="constraint",
                summary=f"Mentioned technology / platform: {t_quote}",
                quote=t_quote,
                start=t_start,
                end=t_end,
                detail="Explicit platform or tool preference stated in request.",
                resolves_field=False,
            )

    # Check if client explicitly ruled out backend ("no backend" / "static site")
    static_match = re.search(r"\b(?:static\s+(?:site|website|html|pages?)|no\s+backend(?:\s+needed)?|frontend\s+only)\b", text, re.IGNORECASE)
    if static_match:
        exclusions_detected.add("backend")
        add_confirmed(
            field_key="excl_backend",
            category="exclusion",
            summary="No backend / static frontend stated",
            quote=text[static_match.start() : static_match.end()],
            start=static_match.start(),
            end=static_match.end(),
            detail="Client requested a static or frontend-only scope.",
            resolves_field=True,
        )

    # Budget
    budget_match = BUDGET_RE.search(text)
    if budget_match:
        b_quote = text[budget_match.start() : budget_match.end()].strip()
        b_start = budget_match.start()
        b_end = b_start + len(b_quote)
        resolved_flags.add("budget")
        add_confirmed(
            field_key="budget",
            category="budget",
            summary=f"Budget stated: {b_quote}",
            quote=b_quote,
            start=b_start,
            end=b_end,
            detail="Explicit monetary figure stated in the request.",
            resolves_field=True,
        )

    # Concrete deadline / timeline
    date_match = CONCRETE_DATE_RE.search(text)
    if date_match:
        d_quote = text[date_match.start() : date_match.end()].strip()
        d_start = date_match.start()
        d_end = d_start + len(d_quote)
        # Ensure we didn't capture a bare word unrelated to deadline (our regex requires date/duration syntax)
        resolved_flags.add("deadline")
        add_confirmed(
            field_key="timeline",
            category="timeline",
            summary=f"Target timeline / deadline: {d_quote}",
            quote=d_quote,
            start=d_start,
            end=d_end,
            detail="Concrete timeframe or calendar date extracted from request.",
            resolves_field=True,
        )

    # Page / screen count
    page_match = PAGE_COUNT_RE.search(text)
    if page_match:
        p_quote = text[page_match.start() : page_match.end()].strip()
        p_start = page_match.start()
        p_end = p_start + len(p_quote)
        resolved_flags.add("page_count")
        add_confirmed(
            field_key="page_count",
            category="constraint",
            summary=f"Page / screen count stated: {p_quote}",
            quote=p_quote,
            start=p_start,
            end=p_end,
            detail="Explicit scope count stated in the request.",
            resolves_field=True,
        )

    # Quantities (e.g. 50 products, 200 users)
    qty_matches = list(QUANTITY_RE.finditer(text))
    for qm in qty_matches[:3]:
        q_quote = text[qm.start() : qm.end()].strip()
        q_start = qm.start()
        q_end = q_start + len(q_quote)
        if re.search(r"products?|items?|skus?", q_quote, re.I):
            resolved_flags.add("catalog_size")
        add_confirmed(
            field_key=f"qty_{_clean_whitespace(q_quote).lower()}",
            category="constraint",
            summary=f"Scale / quantity mentioned: {q_quote}",
            quote=q_quote,
            start=q_start,
            end=q_end,
            detail="Explicit quantity stated in the request.",
            resolves_field=False,
        )

    # Content ownership (client supplies)
    owner_client_match = CONTENT_OWNER_CLIENT_RE.search(text)
    if owner_client_match:
        oc_quote = text[owner_client_match.start() : owner_client_match.end()].strip()
        oc_start = owner_client_match.start()
        oc_end = oc_start + len(oc_quote)
        resolved_flags.add("content_ownership")
        add_confirmed(
            field_key="content_ownership",
            category="ownership",
            summary="Client stated they will provide content/assets",
            quote=oc_quote,
            start=oc_start,
            end=oc_end,
            detail="Explicit content or asset ownership note.",
            resolves_field=True,
        )

    # Content ownership (builder supplies)
    owner_builder_match = CONTENT_OWNER_BUILDER_RE.search(text)
    if owner_builder_match:
        ob_quote = text[owner_builder_match.start() : owner_builder_match.end()].strip()
        ob_start = owner_builder_match.start()
        ob_end = ob_start + len(ob_quote)
        resolved_flags.add("content_ownership")
        add_confirmed(
            field_key="content_ownership_builder",
            category="ownership",
            summary="Builder expected to create content/assets",
            quote=ob_quote,
            start=ob_start,
            end=ob_end,
            detail="Clarify exact volume, revision rounds, and brand inputs.",
            resolves_field=True,
        )

    # Explicit acceptance criteria
    acc_match = ACCEPTANCE_EXPLICIT_RE.search(text)
    if acc_match:
        ac_quote = text[acc_match.start() : acc_match.end()].strip()
        ac_start = acc_match.start()
        ac_end = ac_start + len(ac_quote)
        resolved_flags.add("acceptance_criteria")
        add_confirmed(
            field_key="acceptance_criteria",
            category="acceptance",
            summary=f"Completion / handover requirement: {ac_quote}",
            quote=ac_quote,
            start=ac_start,
            end=ac_end,
            detail="Explicit acceptance or handover requirement.",
            resolves_field=True,
        )

    # Existing site / URL mention (helpful for redesigns)
    url_match = re.search(r"https?://[^\s,)]+|www\.[a-zA-Z0-9\-]+\.[a-zA-Z]{2,}[^\s,)]*", text)
    if url_match:
        u_quote = text[url_match.start() : url_match.end()].rstrip(".,;:")
        resolved_flags.add("existing_site")
        add_confirmed(
            field_key="existing_url",
            category="reference",
            summary=f"Existing URL / reference shared: {u_quote}",
            quote=u_quote,
            start=url_match.start(),
            end=url_match.start() + len(u_quote),
            detail="Link provided directly in the request.",
            resolves_field=True,
        )

    # ------------------------------------------------------------------
    # 5. Vagueness & Ambiguity Detection (Unclear)
    # ------------------------------------------------------------------
    used_unclear_spans: List[Tuple[int, int]] = []
    for pattern, cat, label, open_dec, s_question, prio, impacts, score in VAGUE_PATTERNS:
        for match in re.finditer(pattern, text, re.IGNORECASE):
            m_start, m_end = match.span()
            # Skip if already inside a previously captured unclear span
            if any(not (m_end <= s or m_start >= e) for s, e in used_unclear_spans):
                continue
            # Skip vague budget if exact monetary budget is already stated right next to it
            if cat == "vague_budget" and "budget" in resolved_flags:
                continue
            # Skip vague timeline if negated ("no rush" already fine to keep as timeline unclear)
            # Skip "fast" when inside "fast-loading" (already handled by performance rule)
            raw_q = text[m_start:m_end]
            if raw_q.lower() == "fast" and re.match(r"[\-\s]loading", text[m_end : m_end + 10], re.I):
                continue

            # Skip generic "Maybe" / "if possible" token if a specific tentative deliverable/feature already captured that exact span
            if cat == "hedging" and any(
                u.get("fieldKey", "").startswith("tentative_") and not (m_end <= u["startOffset"] or m_start >= u["endOffset"])
                for u in unclear
            ):
                continue
            # If vague timeline word (e.g. quickly / ASAP) already produced a target-date question, mark deadline asked to avoid duplicate question
            if cat == "vague_timeline" and prio == "high":
                resolved_flags.add("deadline_question_asked")
            # Avoid duplicate payment question when payment_methods_unclear already asks it
            used_unclear_spans.append((m_start, m_end))
            # Prefer specific exact quoted label
            display_summary = (
                label if f'"{raw_q.lower()}"' in label.lower() else f'{label}: "{raw_q}"'
            )
            add_unclear(
                field_key=f"unclear_{cat}_{raw_q.lower()}",
                category=cat,
                summary=display_summary,
                open_decision=open_dec,
                quote=raw_q,
                start=m_start,
                end=m_end,
                priority=prio,
                impacts=impacts,
                suggested_question=s_question,
                impact_score=score,
            )
            break  # One representative occurrence per vague rule keeps output high-signal

    # Underspecified functional mentions (present in text, missing critical details)
    if "feature_payments" in features_detected and "payment_methods" not in resolved_flags and "payments" not in exclusions_detected:
        pm = re.search(r"\b(?:payments?|pay\s+online|checkout)\b", text, re.IGNORECASE)
        if pm:
            add_unclear(
                field_key="payment_methods_unclear",
                category="underspecified_feature",
                summary='Payment details unspecified: "' + text[pm.start() : pm.end()] + '"',
                open_decision="Payment flow is mentioned, but gateway, supported payment methods, currencies, and tax/invoicing rules are unspecified.",
                quote=text[pm.start() : pm.end()],
                start=pm.start(),
                end=pm.end(),
                priority="high",
                impacts=["Scope", "Cost", "Delivery"],
                suggested_question="Which payment methods and gateway should be supported (e.g., UPI, cards, Razorpay, Stripe, PayPal, COD), and in which currency?",
                impact_score=91,
            )
            resolved_flags.add("payment_methods_asked")

    if "feature_notifications" in features_detected:
        nm = re.search(r"\b(?:notifications?|reminders?|alerts?)\b", text, re.IGNORECASE)
        if nm:
            ctx = text[max(0, nm.start() - 18) : nm.end() + 18].lower()
            has_channel = any(ch in ctx for ch in ("email", "sms", "whatsapp", "push"))
            if not has_channel:
                add_unclear(
                    field_key="notification_channel_unclear",
                    category="underspecified_feature",
                    summary='Notification channel unspecified: "' + text[nm.start() : nm.end()] + '"',
                    open_decision="Does not specify whether alerts go via email, SMS, WhatsApp, or in-app push (each has different API cost and setup).",
                    quote=text[nm.start() : nm.end()],
                    start=nm.start(),
                    end=nm.end(),
                    priority="medium",
                    impacts=["Cost", "Scope"],
                    suggested_question="Which channels should send notifications/reminders (email, SMS, WhatsApp, or in-app push)?",
                    impact_score=65,
                )

    if "deliverable_dashboard" in seen_deliverable_keys and "feature_analytics" not in features_detected:
        dm = re.search(r"\b(?:admin\s+(?:panel|dashboard)|dashboard)\b", text, re.IGNORECASE)
        if dm:
            add_unclear(
                field_key="dashboard_scope_unclear",
                category="underspecified_feature",
                summary='Dashboard actions unspecified: "' + text[dm.start() : dm.end()] + '"',
                open_decision="Does not define which entities, KPIs, edits, or reports admins need to manage.",
                quote=text[dm.start() : dm.end()],
                start=dm.start(),
                end=dm.end(),
                priority="high",
                impacts=["Scope", "Cost", "Schedule"],
                suggested_question="What exact items, metrics, or actions should admins manage inside the dashboard?",
                impact_score=83,
            )

    if "feature_shipping" in features_detected and "shipping" not in exclusions_detected:
        sm = re.search(r"\b(?:shipping|home\s+delivery|courier|delivery)\b", text, re.IGNORECASE)
        if sm and not re.search(r"\b(?:shiprocket|fedex|ups|dhl|pickup|local\s+only|pan[\-\s]?india|worldwide|flat\s+rate|free\s+shipping)\b", text, re.I):
            add_unclear(
                field_key="shipping_details_unclear",
                category="underspecified_feature",
                summary='Delivery / shipping rules unspecified: "' + text[sm.start() : sm.end()] + '"',
                open_decision="Delivery regions, shipping rates, courier integration, and return/refund rules are not stated.",
                quote=text[sm.start() : sm.end()],
                start=sm.start(),
                end=sm.end(),
                priority="high",
                impacts=["Scope", "Cost", "Delivery"],
                suggested_question="Where will you deliver (local, national, international), and do you need automated courier rates or fixed shipping rules?",
                impact_score=81,
            )
            resolved_flags.add("shipping_asked")

    if "feature_multilang" in features_detected:
        mm = re.search(r"\b(?:multi[\-\s]?lang(?:uage)?|multiple\s+languages?|bilingual)\b", text, re.IGNORECASE)
        if mm and not re.search(r"\b(?:english|hindi|spanish|french|german|arabic|tamil|bengali)\b", text, re.I):
            add_unclear(
                field_key="languages_unspecified",
                category="underspecified_feature",
                summary='Languages not named: "' + text[mm.start() : mm.end()] + '"',
                open_decision="The number of languages, RTL layout needs, and who supplies translations are missing.",
                quote=text[mm.start() : mm.end()],
                start=mm.start(),
                end=mm.end(),
                priority="medium",
                impacts=["Scope", "Cost", "Delivery"],
                suggested_question="Which exact languages are required, and will you provide the translated text?",
                impact_score=69,
            )

    # ------------------------------------------------------------------
    # 6. Cross-Clause Tension / Contradiction Detection (huge real-world value!)
    # ------------------------------------------------------------------
    # Tension A: "no backend" / "static site" vs dynamic server features
    if "backend" in exclusions_detected:
        dynamic_hits = [
            c for c in confirmed if c["fieldKey"] in ("feature_auth", "feature_payments", "feature_purchasing", "feature_booking", "feature_inventory", "deliverable_dashboard")
        ]
        excl_item = next((c for c in confirmed if c["fieldKey"] == "excl_backend"), None)
        if dynamic_hits and excl_item:
            first_dyn = dynamic_hits[0]
            add_unclear(
                field_key="tension_static_vs_dynamic",
                category="tension",
                summary=f'Tension: "{excl_item["sourceQuote"]}" vs "{first_dyn["sourceQuote"]}"',
                open_decision=f'{first_dyn["summary"]} normally requires a backend, database, or third-party server service.',
                quote=excl_item["sourceQuote"],
                start=excl_item["startOffset"],
                end=excl_item["endOffset"],
                secondary_quote=first_dyn["sourceQuote"],
                priority="high",
                impacts=["Scope", "Cost", "Risk"],
                suggested_question=f'You mentioned "{excl_item["sourceQuote"]}" alongside "{first_dyn["sourceQuote"]}" — should we use a hosted backend/third-party service, or drop that feature?',
                impact_score=98,
            )

    # Tension B: Urgent/quick or short deadline vs broad multi-feature scope
    major_features = [
        c
        for c in confirmed
        if c["fieldKey"]
        in (
            "feature_purchasing",
            "feature_payments",
            "feature_auth",
            "feature_roles",
            "feature_booking",
            "feature_chat",
            "feature_analytics",
            "feature_inventory",
            "feature_multilang",
            "deliverable_dashboard",
            "deliverable_mobile_app",
            "deliverable_marketplace",
        )
    ]
    urgent_item = next((u for u in unclear if u["category"] == "vague_timeline"), None)
    short_timeline_match = re.search(r"\b(?:in|within)\s+(?:[1-7]\s*days?|1\s*week|one\s*week|a\s*week)\b", text, re.IGNORECASE)
    if len(major_features) >= 3 and (urgent_item or short_timeline_match):
        t_quote = urgent_item["sourceQuote"] if urgent_item else text[short_timeline_match.start() : short_timeline_match.end()]  # type: ignore[union-attr]
        t_start = urgent_item["startOffset"] if urgent_item else short_timeline_match.start()  # type: ignore[union-attr]
        t_end = urgent_item["endOffset"] if urgent_item else short_timeline_match.end()  # type: ignore[union-attr]
        add_unclear(
            field_key="tension_timeline_vs_scope",
            category="tension",
            summary=f'Scope vs timeline tension: "{t_quote}" with {len(major_features)} core workflows',
            open_decision="Request combines urgent timing with multiple stateful features (e.g., auth, payments, booking, admin, or dashboards).",
            quote=t_quote,
            start=t_start,
            end=t_end,
            secondary_quote=major_features[0]["sourceQuote"],
            priority="high",
            impacts=["Schedule", "Scope", "Cost", "Risk"],
            suggested_question=f"Given the tight timeline ({t_quote}) and multiple features requested, which features are mandatory for launch vs a phase-2 update?",
            impact_score=95,
        )

    # ------------------------------------------------------------------
    # 7. Missing Decisions (Universal + Conditional Domain Checks)
    #    STRICT: never silently filled, never repeated if already confirmed/excluded!
    # ------------------------------------------------------------------
    is_ecommerce = (
        "ecommerce" in domains_detected
        or "deliverable_ecommerce" in seen_deliverable_keys
        or "deliverable_marketplace" in seen_deliverable_keys
        or "feature_purchasing" in features_detected
        or "feature_product_browsing" in features_detected
    )
    is_booking = (
        "booking" in domains_detected
        or "deliverable_booking_platform" in seen_deliverable_keys
        or "feature_booking" in features_detected
    )
    is_mobile = "mobile" in domains_detected or "deliverable_mobile_app" in seen_deliverable_keys
    is_auth = "feature_auth" in features_detected and "auth" not in exclusions_detected
    is_redesign = "redesign" in domains_detected or "deliverable_redesign" in seen_deliverable_keys
    is_dashboard_or_saas = (
        "dashboard" in domains_detected
        or "saas" in domains_detected
        or "internal" in domains_detected
        or "deliverable_dashboard" in seen_deliverable_keys
        or "deliverable_web_app" in seen_deliverable_keys
    )
    is_forms = "feature_forms" in features_detected
    is_content = (
        "content" in domains_detected
        or "deliverable_blog" in seen_deliverable_keys
        or "feature_cms" in features_detected
    )

    # Universal 1: Page / screen count
    if "page_count" not in resolved_flags:
        add_missing(
            field_key="page_count",
            category="scope",
            summary="Page / screen count & site structure",
            why_missing_matters="Without a page or screen list, estimates for design, development, and QA are guesswork.",
            question_text="How many pages or key screens do you expect (for example: Home, Catalog, Product Detail, Cart, About, Contact)?",
            priority="high",
            impacts=["Scope", "Cost", "Schedule"],
            impact_score=89,
        )

    # Universal 2: Target deadline / launch date (always record Missing if undated; suppress duplicate question if vague_timeline already asked it!)
    if "deadline" not in resolved_flags:
        mid = next_fid("m")
        missing.append(
            {
                "id": mid,
                "fieldKey": "deadline",
                "category": "schedule",
                "summary": "Exact deadline / launch date",
                "whyItMatters": "No concrete calendar date is given to schedule milestones, reviews, or testing.",
                "priority": "high",
                "impacts": ["Schedule", "Cost"],
            }
        )
        if "deadline_question_asked" not in resolved_flags:
            questions.append(
                {
                    "id": next_qid(),
                    "linkedFindingId": mid,
                    "fieldKey": "deadline",
                    "text": "What is your target launch date, and are there any fixed milestones or event deadlines?",
                    "whyItMatters": "No concrete calendar date is given to schedule milestones, reviews, or testing.",
                    "priority": "high",
                    "impacts": ["Schedule", "Cost"],
                    "impactScore": 93,
                }
            )

    # Universal 3: Budget range
    if "budget" not in resolved_flags:
        add_missing(
            field_key="budget",
            category="budget",
            summary="Budget range / commercial model",
            why_missing_matters="Aligning on budget early prevents designing a custom build that exceeds expectations.",
            question_text="What budget range (or fixed vs milestone billing) are you planning for this project?",
            priority="high",
            impacts=["Cost", "Scope"],
            impact_score=88,
        )

    # Universal 4: Content & asset ownership
    if "content_ownership" not in resolved_flags:
        asset_examples = (
            "product photos, descriptions, prices, logo, and copy"
            if is_ecommerce
            else "text copy, images, logo, and brand assets"
        )
        add_missing(
            field_key="content_ownership",
            category="ownership",
            summary="Content & asset ownership",
            why_missing_matters="Missing copy or imagery is the #1 cause of launch delays when ownership is unclear.",
            question_text=f"Who will provide the {asset_examples}—will you supply them ready-to-use, or should content creation be included?",
            priority="high",
            impacts=["Delivery", "Schedule", "Cost"],
            impact_score=86,
        )

    # Universal 5: Acceptance criteria / definition of done
    if "acceptance_criteria" not in resolved_flags:
        add_missing(
            field_key="acceptance_criteria",
            category="acceptance",
            summary="Acceptance criteria & definition of done",
            why_missing_matters="Without agreed completion checks (devices, flows, revisions, sign-off), projects drag past launch.",
            question_text="How will we confirm the project is complete (e.g., key user flows working on desktop & mobile, number of revision rounds, final sign-off)?",
            priority="medium",
            impacts=["Delivery", "Risk"],
            impact_score=75,
        )

    # Universal 6: Hosting, domain & handover ownership
    if "hosting_mentioned" not in resolved_flags and "backend" not in exclusions_detected:
        add_missing(
            field_key="hosting_domain",
            category="delivery",
            summary="Hosting, domain & account ownership",
            why_missing_matters="Affects recurring costs, deployment access, security, and who owns the live accounts.",
            question_text="Do you already have a domain and hosting/cloud accounts, and should everything be deployed under your own accounts?",
            priority="medium",
            impacts=["Cost", "Delivery"],
            impact_score=64,
        )

    # Universal 7: Decision-maker & review turnaround
    add_missing(
        field_key="stakeholder_approval",
        category="governance",
        summary="Decision-maker & feedback turnaround",
        why_missing_matters="Delayed reviews or multiple conflicting reviewers directly push out the delivery schedule.",
        question_text="Who is the single point of contact approving designs and final delivery, and how quickly can you review drafts?",
        priority="low",
        impacts=["Schedule", "Risk"],
        impact_score=44,
    )

    # Conditional: Non-ecommerce online payments (e.g. clinic booking, SaaS) still need payment method clarity
    if (
        not is_ecommerce
        and "feature_payments" in features_detected
        and "payment_methods" not in resolved_flags
        and "payment_methods_asked" not in resolved_flags
        and "payments" not in exclusions_detected
    ):
        add_missing(
            field_key="payment_methods",
            category="payments",
            summary="Payment methods & gateway",
            why_missing_matters="Each gateway/method changes integration, fees, compliance, and checkout UX.",
            question_text="Which payment methods and gateway should be supported (e.g., cards, UPI, Razorpay, Stripe, PayPal)?",
            priority="high",
            impacts=["Scope", "Cost", "Delivery"],
            impact_score=90,
        )

    # Conditional: E-commerce
    if is_ecommerce:
        if (
            "payment_methods" not in resolved_flags
            and "payment_methods_asked" not in resolved_flags
            and "payments" not in exclusions_detected
        ):
            add_missing(
                field_key="payment_methods",
                category="ecommerce",
                summary="Payment methods & gateway",
                why_missing_matters="Each gateway/method (cards, UPI, COD, wallets) changes integration, fees, compliance, and checkout UX.",
                question_text="Which payment methods should customers be able to use (e.g., cards, UPI, Razorpay, Stripe, PayPal, cash on delivery)?",
                priority="high",
                impacts=["Scope", "Cost", "Delivery"],
                impact_score=95,
            )
        if "shipping_asked" not in resolved_flags and "shipping" not in exclusions_detected:
            add_missing(
                field_key="shipping_fulfillment",
                category="ecommerce",
                summary="Order delivery, shipping & returns process",
                why_missing_matters="Physical shipping, tax, courier APIs, digital delivery, or in-store pickup require very different workflows.",
                question_text="How should orders be fulfilled/delivered (shipping zones, courier integration, flat rate, returns/refunds, or local pickup)?",
                priority="high",
                impacts=["Scope", "Cost", "Delivery"],
                impact_score=87,
            )
        if "catalog_size" not in resolved_flags:
            add_missing(
                field_key="catalog_size",
                category="ecommerce",
                summary="Initial product count & variants",
                why_missing_matters="Uploading 10 single items vs 500 items with sizes, colors, and stock rules changes setup effort drastically.",
                question_text="Roughly how many products and variants (e.g., sizes, colors) will launch on day one, and do you need live inventory tracking?",
                priority="medium",
                impacts=["Scope", "Cost", "Schedule"],
                impact_score=73,
            )

    # Conditional: Auth
    if is_auth and "auth_method" not in resolved_flags:
        add_missing(
            field_key="auth_method",
            category="security",
            summary="Login / authentication method",
            why_missing_matters="Email/password, OTP, and SSO each involve different UX, security, and third-party costs.",
            question_text="How should users log in (email/password, Google/SSO, phone OTP), and do you need password reset or multi-role permissions?",
            priority="medium",
            impacts=["Scope", "Cost", "Risk"],
            impact_score=77,
        )

    # Conditional: Booking
    if is_booking:
        add_missing(
            field_key="booking_rules",
            category="booking",
            summary="Availability rules, cancellations & reminders",
            why_missing_matters="Buffer times, time zones, rescheduling policies, and upfront deposits drive booking logic complexity.",
            question_text="What booking rules apply (working hours, time zones, buffer between slots, cancellation/rescheduling, or deposits)?",
            priority="high",
            impacts=["Scope", "Cost", "Delivery"],
            impact_score=86,
        )

    # Conditional: Mobile
    if is_mobile:
        add_missing(
            field_key="mobile_distribution",
            category="mobile",
            summary="App Store / Play Store accounts & submission",
            why_missing_matters="Publishing requires developer accounts, privacy policies, screenshots, and store review time.",
            question_text="Do you need both iOS and Android at launch, and do you already have Apple/Google developer accounts for publishing?",
            priority="high",
            impacts=["Schedule", "Cost", "Delivery"],
            impact_score=84,
        )

    # Conditional: Redesign / Migration
    if is_redesign and "existing_site" not in resolved_flags:
        add_missing(
            field_key="existing_system",
            category="migration",
            summary="Current website / codebase & migration scope",
            why_missing_matters="Redesigning an existing site requires preserving URLs/SEO and knowing what data or content moves over.",
            question_text="What is the current URL and tech stack, and which existing pages, data, or SEO redirects must be preserved?",
            priority="high",
            impacts=["Scope", "Risk", "Schedule"],
            impact_score=85,
        )

    # Conditional: Dashboard / SaaS
    if is_dashboard_or_saas and not any(f in features_detected for f in ("feature_export", "feature_analytics")):
        add_missing(
            field_key="data_sources",
            category="data",
            summary="Data sources, imports & reporting outputs",
            why_missing_matters="Determines schema, integrations, API work, and reporting/export effort.",
            question_text="Where will the data come from (manual entry, CSV import, existing DB/API), and what reports or exports do users need?",
            priority="high",
            impacts=["Scope", "Cost", "Schedule"],
            impact_score=82,
        )

    # Conditional: Forms
    if is_forms:
        add_missing(
            field_key="form_destination",
            category="integration",
            summary="Form fields & submission destination",
            why_missing_matters="Sending leads to an email inbox differs from syncing into a CRM, database, or spreadsheet.",
            question_text="Which fields should the form collect, and where should submissions be delivered (email, spreadsheet, CRM, or database)?",
            priority="low",
            impacts=["Scope", "Delivery"],
            impact_score=49,
        )

    # Conditional: Content / CMS
    if is_content and "content_ownership" not in resolved_flags:
        add_missing(
            field_key="cms_workflow",
            category="content",
            summary="Publishing workflow & initial content migration",
            why_missing_matters="Determines whether roles (author/editor), draft approvals, or bulk imports are required.",
            question_text="How many team members will edit content, and do you need draft/approval workflows or existing posts migrated?",
            priority="medium",
            impacts=["Scope", "Delivery"],
            impact_score=60,
        )

    # Conditional: Platform / device expectations when only web is mentioned
    if "feature_responsive" not in features_detected and not is_mobile:
        add_missing(
            field_key="device_compatibility",
            category="compatibility",
            summary="Device / browser expectations",
            why_missing_matters="Confirms whether mobile-responsive web design suffices vs desktop-only or app wrapper expectations.",
            question_text="Should the site be fully responsive for phones and tablets as well as desktop browsers?",
            priority="low",
            impacts=["Scope", "Delivery"],
            impact_score=47,
        )

    # Conditional: Post-launch maintenance
    if "maintenance" not in resolved_flags:
        add_missing(
            field_key="post_launch_support",
            category="support",
            summary="Post-launch support & maintenance plan",
            why_missing_matters="Clarifies whether handover ends at launch or includes warranty fixes, updates, and monitoring.",
            question_text="After launch, do you need a one-time handover or ongoing updates/maintenance support?",
            priority="low",
            impacts=["Cost", "Delivery"],
            impact_score=38,
        )

    # ------------------------------------------------------------------
    # 8. Build Confirmed-Only Draft Brief Fields (unresolved = "To be confirmed")
    # ------------------------------------------------------------------
    confirmed_deliverables = [c for c in confirmed if c["isDeliverable"]]
    confirmed_features = [c for c in confirmed if c["category"] == "feature"]
    confirmed_constraints = [c for c in confirmed if c["category"] == "constraint"]
    confirmed_exclusions = [c for c in confirmed if c["category"] == "exclusion"]
    confirmed_goals = [c for c in confirmed if c["category"] == "goal"]
    confirmed_audiences = [c for c in confirmed if c["category"] == "audience"]

    def _field(label: str, items: List[Dict[str, Any]], fallback_text: str = "To be confirmed") -> Dict[str, Any]:
        if items:
            return {
                "label": label,
                "status": "confirmed",
                "value": "; ".join(it["summary"] for it in items),
                "quotes": [it["sourceQuote"] for it in items],
                "linkedIds": [it["id"] for it in items],
            }
        return {
            "label": label,
            "status": "tbc",
            "value": fallback_text,
            "quotes": [],
            "linkedIds": [],
        }

    # Build a crisp, 100% factual title & overview
    if primary_deliverable_label and business_context_label:
        project_title = f"{primary_deliverable_label} — {_title_first(business_context_label)}"
    elif primary_deliverable_label:
        project_title = f"{primary_deliverable_label} — Draft Brief"
    elif business_context_label:
        project_title = f"{_title_first(business_context_label)} — Draft Brief"
    else:
        project_title = "Untitled Project Request — Draft Brief"

    summary_parts: List[str] = []
    if primary_deliverable_label:
        summary_parts.append(f"Requested deliverable: {primary_deliverable_label}.")
    if business_context_label:
        summary_parts.append(f"Context: {business_context_label}.")
    if confirmed_goals:
        summary_parts.append(f'Stated goal: "{confirmed_goals[0]["sourceQuote"]}".')
    if not summary_parts:
        summary_parts.append("To be confirmed — request did not state a concrete deliverable or outcome.")

    timeline_confirmed = [c for c in confirmed if c["category"] == "timeline"]
    budget_confirmed = [c for c in confirmed if c["category"] == "budget"]
    ownership_confirmed = [c for c in confirmed if c["category"] == "ownership"]
    acceptance_confirmed = [c for c in confirmed if c["category"] == "acceptance"]
    page_confirmed = [c for c in confirmed if c["fieldKey"] == "page_count"]
    other_constraints = [c for c in confirmed_constraints if c["fieldKey"] != "page_count"]

    brief_fields: Dict[str, Dict[str, Any]] = {
        "projectTitle": {
            "label": "Project Title",
            "status": "confirmed" if (primary_deliverable_label or business_context_label) else "tbc",
            "value": project_title if (primary_deliverable_label or business_context_label) else "To be confirmed",
            "quotes": [c["sourceQuote"] for c in confirmed_deliverables[:1] + confirmed_audiences[:1]],
            "linkedIds": [c["id"] for c in confirmed_deliverables[:1] + confirmed_audiences[:1]],
        },
        "summary": {
            "label": "Executive Summary (Confirmed Facts Only)",
            "status": "confirmed" if (primary_deliverable_label or confirmed_goals) else "tbc",
            "value": " ".join(summary_parts),
            "quotes": [c["sourceQuote"] for c in (confirmed_deliverables[:1] + confirmed_audiences[:1] + confirmed_goals[:1])],
            "linkedIds": [],
        },
        "audience": _field("Client Context & Intended Users", confirmed_audiences),
        "deliverables": _field("Confirmed Deliverables", confirmed_deliverables),
        "features": _field("Confirmed Features & Scope", confirmed_features),
        "pageCount": _field("Page / Screen Count", page_confirmed),
        "constraints": _field("Technical & Platform Constraints", other_constraints),
        "timeline": _field("Target Timeline / Deadline", timeline_confirmed),
        "budget": _field("Budget / Commercial Terms", budget_confirmed),
        "contentOwnership": _field("Content & Asset Ownership", ownership_confirmed),
        "delivery": _field(
            "Delivery, Hosting & Fulfillment",
            [c for c in confirmed if c["fieldKey"] in ("feature_shipping", "feature_domain_hosting")],
        ),
        "acceptance": _field("Acceptance Criteria / Definition of Done", acceptance_confirmed),
        "exclusions": {
            "label": "Confirmed Exclusions (Out of Scope)",
            "status": "confirmed" if confirmed_exclusions else "tbc",
            "value": "; ".join(c["summary"] for c in confirmed_exclusions) if confirmed_exclusions else "None explicitly stated — To be confirmed",
            "quotes": [c["sourceQuote"] for c in confirmed_exclusions],
            "linkedIds": [c["id"] for c in confirmed_exclusions],
        },
    }

    # Deliverables checklist: strictly confirmed deliverables/features only
    confirmed_checklist = [
        {
            "id": f"chk-{idx + 1}",
            "text": item["summary"],
            "sourceQuote": item["sourceQuote"],
            "linkedFindingId": item["id"],
            "origin": "confirmed_request",
            "checked": False,
        }
        for idx, item in enumerate(confirmed_deliverables + confirmed_features)
    ]

    # Separate list for unresolved scope items (explicitly blocked until confirmed)
    unresolved_checklist = [
        {
            "id": f"blk-{idx + 1}",
            "text": f'{item["summary"]} — To be confirmed',
            "linkedFindingId": item["id"],
            "status": item.get("status", "missing"),
            "priority": item.get("priority", "medium"),
        }
        for idx, item in enumerate(missing)
    ]

    raw_output = {
        "projectTitle": project_title,
        "engine": "BriefReady Python Evidence Engine v1.0",
        "engineMode": "deterministic_nlp",
        "domainsDetected": sorted(domains_detected),
        "confirmed": confirmed,
        "unclear": unclear,
        "missing": missing,
        "questions": questions,
        "briefFields": brief_fields,
        "checklist": {
            "confirmed": confirmed_checklist,
            "unresolved": unresolved_checklist,
        },
    }

    return validate_analysis_result(text, raw_output)


def main() -> None:
    """CLI entrypoint reading JSON { "text": "..." } from stdin and printing JSON to stdout."""
    try:
        raw_stdin = sys.stdin.read()
        payload = json.loads(raw_stdin) if raw_stdin.strip() else {}
        text = payload.get("text", "")
        if not isinstance(text, str):
            raise ValueError("Input 'text' must be a string.")
        if payload.get("mode") == "validate_only" and isinstance(payload.get("result"), dict):
            result = validate_analysis_result(text, payload["result"])
        else:
            result = analyze_request(text)
        sys.stdout.write(json.dumps(result, ensure_ascii=False))
    except Exception as exc:  # pragma: no cover
        sys.stderr.write(json.dumps({"error": str(exc)}))
        sys.exit(1)


if __name__ == "__main__":
    main()
