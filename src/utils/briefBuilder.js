/**
 * Deterministic builders for the editable Project Brief, Deliverables Checklist,
 * and Client Clarification Message.
 *
 * Core invariant:
 *   - Only `confirmed` findings (from the original request) and explicitly logged
 *     `followup_confirmed` client answers appear as facts.
 *   - Unresolved `missing` / `unclear` items ALWAYS remain "To be confirmed".
 */

export const BRIEF_FIELD_DEFINITIONS = [
  { key: 'projectTitle', label: 'Project Title' },
  { key: 'summary', label: 'Executive Summary' },
  { key: 'audience', label: 'Client Context & Intended Users' },
  { key: 'deliverables', label: 'Confirmed Deliverables' },
  { key: 'features', label: 'Confirmed Features & Scope' },
  { key: 'pageCount', label: 'Page / Screen Count' },
  { key: 'constraints', label: 'Technical & Platform Constraints' },
  { key: 'timeline', label: 'Target Timeline / Deadline' },
  { key: 'budget', label: 'Budget / Commercial Terms' },
  { key: 'contentOwnership', label: 'Content & Asset Ownership' },
  { key: 'delivery', label: 'Delivery, Hosting & Fulfillment' },
  { key: 'acceptance', label: 'Acceptance Criteria / Definition of Done' },
  { key: 'exclusions', label: 'Confirmed Exclusions (Out of Scope)' },
];

const FIELD_MAP_TO_BRIEF = {
  page_count: 'pageCount',
  deadline: 'timeline',
  budget: 'budget',
  content_ownership: 'contentOwnership',
  acceptance_criteria: 'acceptance',
  hosting_domain: 'delivery',
  shipping_fulfillment: 'delivery',
  payment_methods: 'features',
  payment_methods_unclear: 'features',
  catalog_size: 'constraints',
  auth_method: 'constraints',
  booking_rules: 'features',
  mobile_distribution: 'constraints',
  existing_system: 'constraints',
  data_sources: 'constraints',
  form_destination: 'features',
  cms_workflow: 'features',
  device_compatibility: 'constraints',
  post_launch_support: 'delivery',
  stakeholder_approval: 'constraints',
};

export function deriveBriefFields(review) {
  const base = review.briefFields || {};
  const overrides = review.briefOverrides || {};
  const activeConfirmed = (review.confirmed || []).filter((c) => !c.dismissed);
  const activeFollowUps = (review.missing || []).filter((m) => !m.dismissed && m.resolvedAnswer?.trim());
  const activeUnclearResolved = (review.unclear || []).filter((u) => !u.dismissed && u.resolvedAnswer?.trim());

  const allFollowUps = [...activeFollowUps, ...activeUnclearResolved];

  const groupedFollowUps = {};
  for (const fu of allFollowUps) {
    const targetKey = FIELD_MAP_TO_BRIEF[fu.fieldKey] || 'constraints';
    if (!groupedFollowUps[targetKey]) groupedFollowUps[targetKey] = [];
    groupedFollowUps[targetKey].push(fu);
  }

  return BRIEF_FIELD_DEFINITIONS.map((def) => {
    // Manual user edit takes priority while clearly flagged
    if (typeof overrides[def.key] === 'string') {
      const val = overrides[def.key].trim();
      const isTbc = !val || val.toLowerCase() === 'to be confirmed';
      return {
        key: def.key,
        label: def.label,
        value: val || 'To be confirmed',
        status: isTbc ? 'tbc' : 'edited',
        quotes: base[def.key]?.quotes || [],
        followUps: groupedFollowUps[def.key] || [],
        isOverridden: true,
      };
    }

    const b = base[def.key];
    const followUps = groupedFollowUps[def.key] || [];

    // Rebuild dynamic sections when user dismisses/adds/reclassifies findings
    let value = b?.value || 'To be confirmed';
    let quotes = b?.quotes || [];
    let status = b?.status || 'tbc';

    if (def.key === 'deliverables') {
      const delivs = activeConfirmed.filter((c) => c.isDeliverable || c.category === 'deliverable');
      if (delivs.length > 0) {
        value = delivs.map((c) => c.summary).join('; ');
        quotes = delivs.map((c) => c.sourceQuote).filter(Boolean);
        status = 'confirmed';
      } else {
        value = 'To be confirmed';
        quotes = [];
        status = 'tbc';
      }
    } else if (def.key === 'features') {
      const feats = activeConfirmed.filter((c) => c.category === 'feature');
      const parts = feats.map((c) => c.summary);
      if (followUps.length > 0) {
        parts.push(...followUps.map((f) => `${f.summary}: ${f.resolvedAnswer.trim()} (confirmed via follow-up)`));
      }
      if (parts.length > 0) {
        value = parts.join('; ');
        quotes = feats.map((c) => c.sourceQuote).filter(Boolean);
        status = feats.length > 0 ? 'confirmed' : 'followup';
      } else {
        value = 'To be confirmed';
        quotes = [];
        status = 'tbc';
      }
    } else if (def.key === 'exclusions') {
      const excl = activeConfirmed.filter((c) => c.category === 'exclusion');
      if (excl.length > 0) {
        value = excl.map((c) => c.summary).join('; ');
        quotes = excl.map((c) => c.sourceQuote).filter(Boolean);
        status = 'confirmed';
      } else {
        value = 'None explicitly stated — To be confirmed';
        quotes = [];
        status = 'tbc';
      }
    } else if (def.key === 'constraints') {
      const cons = activeConfirmed.filter((c) => c.category === 'constraint' && c.fieldKey !== 'page_count');
      const parts = cons.map((c) => c.summary);
      if (followUps.length > 0) {
        parts.push(...followUps.map((f) => `${f.summary}: ${f.resolvedAnswer.trim()} (confirmed via follow-up)`));
      }
      if (parts.length > 0) {
        value = parts.join('; ');
        quotes = cons.map((c) => c.sourceQuote).filter(Boolean);
        status = cons.length > 0 ? 'confirmed' : 'followup';
      } else {
        value = 'To be confirmed';
        quotes = [];
        status = 'tbc';
      }
    } else if (def.key === 'pageCount') {
      const pages = activeConfirmed.filter((c) => c.fieldKey === 'page_count');
      if (pages.length > 0) {
        value = pages.map((c) => c.summary).join('; ');
        quotes = pages.map((c) => c.sourceQuote).filter(Boolean);
        status = 'confirmed';
      } else if (followUps.length > 0) {
        value = `${followUps[0].resolvedAnswer.trim()} (confirmed via follow-up)`;
        quotes = [];
        status = 'followup';
      } else {
        value = 'To be confirmed';
        quotes = [];
        status = 'tbc';
      }
    } else if (def.key === 'timeline') {
      const tl = activeConfirmed.filter((c) => c.category === 'timeline');
      if (tl.length > 0) {
        value = tl.map((c) => c.summary).join('; ');
        quotes = tl.map((c) => c.sourceQuote).filter(Boolean);
        status = 'confirmed';
      } else if (followUps.length > 0) {
        value = `${followUps[0].resolvedAnswer.trim()} (confirmed via follow-up)`;
        quotes = [];
        status = 'followup';
      } else {
        value = 'To be confirmed';
        quotes = [];
        status = 'tbc';
      }
    } else if (def.key === 'budget') {
      const bud = activeConfirmed.filter((c) => c.category === 'budget');
      if (bud.length > 0) {
        value = bud.map((c) => c.summary).join('; ');
        quotes = bud.map((c) => c.sourceQuote).filter(Boolean);
        status = 'confirmed';
      } else if (followUps.length > 0) {
        value = `${followUps[0].resolvedAnswer.trim()} (confirmed via follow-up)`;
        quotes = [];
        status = 'followup';
      } else {
        value = 'To be confirmed';
        quotes = [];
        status = 'tbc';
      }
    } else if (def.key === 'contentOwnership') {
      const own = activeConfirmed.filter((c) => c.category === 'ownership');
      if (own.length > 0) {
        value = own.map((c) => c.summary).join('; ');
        quotes = own.map((c) => c.sourceQuote).filter(Boolean);
        status = 'confirmed';
      } else if (followUps.length > 0) {
        value = `${followUps[0].resolvedAnswer.trim()} (confirmed via follow-up)`;
        quotes = [];
        status = 'followup';
      } else {
        value = 'To be confirmed';
        quotes = [];
        status = 'tbc';
      }
    } else if (def.key === 'acceptance') {
      const acc = activeConfirmed.filter((c) => c.category === 'acceptance');
      if (acc.length > 0) {
        value = acc.map((c) => c.summary).join('; ');
        quotes = acc.map((c) => c.sourceQuote).filter(Boolean);
        status = 'confirmed';
      } else if (followUps.length > 0) {
        value = `${followUps[0].resolvedAnswer.trim()} (confirmed via follow-up)`;
        quotes = [];
        status = 'followup';
      } else {
        value = 'To be confirmed';
        quotes = [];
        status = 'tbc';
      }
    } else if (def.key === 'delivery') {
      const del = activeConfirmed.filter(
        (c) => c.fieldKey === 'feature_shipping' || c.fieldKey === 'feature_domain_hosting',
      );
      const parts = del.map((c) => c.summary);
      if (followUps.length > 0) {
        parts.push(...followUps.map((f) => `${f.summary}: ${f.resolvedAnswer.trim()} (confirmed via follow-up)`));
      }
      if (parts.length > 0) {
        value = parts.join('; ');
        quotes = del.map((c) => c.sourceQuote).filter(Boolean);
        status = del.length > 0 ? 'confirmed' : 'followup';
      } else {
        value = 'To be confirmed';
        quotes = [];
        status = 'tbc';
      }
    } else if (def.key === 'audience') {
      const aud = activeConfirmed.filter((c) => c.category === 'audience');
      if (aud.length > 0) {
        value = aud.map((c) => c.summary).join('; ');
        quotes = aud.map((c) => c.sourceQuote).filter(Boolean);
        status = 'confirmed';
      } else {
        value = 'To be confirmed';
        quotes = [];
        status = 'tbc';
      }
    }

    return {
      key: def.key,
      label: def.label,
      value,
      status,
      quotes,
      followUps,
      isOverridden: false,
    };
  });
}

export function buildBriefMarkdown(review, briefRows) {
  const openUnclear = (review.unclear || []).filter((u) => !u.dismissed && !u.resolvedAnswer?.trim());
  const openMissing = (review.missing || []).filter((m) => !m.dismissed && !m.resolvedAnswer?.trim());
  const titleRow = briefRows.find((r) => r.key === 'projectTitle');
  const title = titleRow?.value && titleRow.value !== 'To be confirmed' ? titleRow.value : 'Draft Project Brief';

  const lines = [
    `# ${title}`,
    '',
    `> **Status:** ${review.reviewedByHuman ? 'Reviewed by human (draft ready for client confirmation)' : 'Unreviewed draft — confirm before sharing'}`,
    `> **Generated by:** BriefReady (evidence-grounded; unresolved items remain "To be confirmed")`,
    '',
    '## Confirmed Scope & Details',
    '',
  ];

  for (const row of briefRows) {
    if (row.key === 'projectTitle') continue;
    const tag = row.status === 'tbc' ? ' *(unresolved)*' : row.status === 'followup' ? ' *(follow-up confirmed)*' : row.status === 'edited' ? ' *(edited)*' : '';
    lines.push(`### ${row.label}${tag}`);
    lines.push(row.value);
    if (row.quotes?.length > 0) {
      lines.push('');
      lines.push(`Source quote(s): ${row.quotes.map((q) => `"${q}"`).join(', ')}`);
    }
    lines.push('');
  }

  lines.push('## Unclear Points Requiring Clarification');
  lines.push('');
  if (openUnclear.length === 0) {
    lines.push('- None open.');
  } else {
    for (const u of openUnclear) {
      lines.push(`- **"${u.sourceQuote}"** — ${u.openDecision}`);
    }
  }
  lines.push('');

  lines.push('## Missing Decisions (To be confirmed)');
  lines.push('');
  if (openMissing.length === 0) {
    lines.push('- None open.');
  } else {
    for (const m of openMissing) {
      lines.push(`- ${m.summary} — **To be confirmed**`);
    }
  }
  lines.push('');

  lines.push('## Original Client Request (Verbatim)');
  lines.push('');
  lines.push('```text');
  lines.push(review.originalText);
  lines.push('```');
  lines.push('');

  return lines.join('\n');
}

export function buildBriefPlainText(review, briefRows) {
  const openUnclear = (review.unclear || []).filter((u) => !u.dismissed && !u.resolvedAnswer?.trim());
  const openMissing = (review.missing || []).filter((m) => !m.dismissed && !m.resolvedAnswer?.trim());
  const lines = [
    'PROJECT BRIEF (DRAFT)',
    review.reviewedByHuman ? 'Status: Reviewed by user' : 'Status: Draft — please review before sharing',
    '='.repeat(48),
    '',
  ];

  for (const row of briefRows) {
    lines.push(`${row.label.toUpperCase()}:`);
    lines.push(`  ${row.value}`);
    if (row.quotes?.length > 0) {
      lines.push(`  Evidence: ${row.quotes.map((q) => `"${q}"`).join(', ')}`);
    }
    lines.push('');
  }

  if (openUnclear.length > 0) {
    lines.push('UNCLEAR POINTS TO CLARIFY:');
    for (const u of openUnclear) {
      lines.push(`  - "${u.sourceQuote}": ${u.openDecision}`);
    }
    lines.push('');
  }

  if (openMissing.length > 0) {
    lines.push('MISSING DECISIONS (TO BE CONFIRMED):');
    for (const m of openMissing) {
      lines.push(`  - ${m.summary}: To be confirmed`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function buildChecklistMarkdown(confirmedItems, unresolvedItems) {
  const lines = ['## Deliverables Checklist (Confirmed Scope Only)', ''];
  if (confirmedItems.length === 0) {
    lines.push('- No confirmed deliverables yet — clarify scope first.');
  } else {
    for (const item of confirmedItems) {
      const box = item.checked ? '[x]' : '[ ]';
      const note =
        item.origin === 'manual'
          ? ' *(added manually)*'
          : item.sourceQuote
            ? ` *(quote: "${item.sourceQuote}")*`
            : '';
      lines.push(`- ${box} ${item.text}${note}`);
    }
  }
  lines.push('');
  lines.push('## Unresolved / Blocked Scope (Do Not Assume)');
  lines.push('');
  if (unresolvedItems.length === 0) {
    lines.push('- All identified gaps resolved.');
  } else {
    for (const item of unresolvedItems) {
      lines.push(`- [ ] ${item.text}`);
    }
  }
  return lines.join('\n');
}

export function buildClientMessage(review, selectedQuestions, tone = 'email') {
  const confirmed = (review.confirmed || []).filter((c) => !c.dismissed && c.category !== 'exclusion');
  const recapItems = confirmed.slice(0, 4).map((c) => c.summary);
  const numbered = selectedQuestions.map((q, idx) => `${idx + 1}. ${q.text}`);

  if (tone === 'bullets') {
    return selectedQuestions.map((q) => `- ${q.text}`).join('\n');
  }

  if (tone === 'chat') {
    const intro =
      recapItems.length > 0
        ? `Thanks for sharing this! So far I've noted: ${recapItems.join(', ')}. Before I estimate accurately, could you confirm:`
        : `Thanks for reaching out! Before I put together an estimate, could you clarify a few quick things?`;
    return [intro, '', ...numbered, '', 'Once confirmed, I’ll send over a clear scope, timeline, and quote.'].join('\n');
  }

  // Friendly email (default)
  const lines = ['Hi,', '', 'Thanks for sending over your project request.'];
  if (recapItems.length > 0) {
    lines.push('');
    lines.push("Here's what I understood from your message so far:");
    for (const item of recapItems) {
      lines.push(`- ${item}`);
    }
  }
  lines.push('');
  lines.push('To avoid any wrong assumptions before estimating or starting work, could you confirm the following?');
  lines.push('');
  lines.push(...numbered);
  lines.push('');
  lines.push("Once you share these details, I'll update the project brief and send back a clear plan and estimate.");
  lines.push('');
  lines.push('Best regards,');
  return lines.join('\n');
}

export function computeLiveStats(review) {
  const confirmed = (review.confirmed || []).filter((c) => !c.dismissed);
  const unclearOpen = (review.unclear || []).filter((u) => !u.dismissed && !u.resolvedAnswer?.trim());
  const missingOpen = (review.missing || []).filter((m) => !m.dismissed && !m.resolvedAnswer?.trim());
  const followUpCount =
    (review.missing || []).filter((m) => !m.dismissed && m.resolvedAnswer?.trim()).length +
    (review.unclear || []).filter((u) => !u.dismissed && u.resolvedAnswer?.trim()).length;

  const originalQuoted = [
    ...confirmed.filter((c) => c.origin === 'original_request'),
    ...unclearOpen.filter((u) => u.origin === 'original_request'),
  ];
  const validQuoted = originalQuoted.filter((it) => {
    if (!Number.isInteger(it.startOffset) || !Number.isInteger(it.endOffset)) return false;
    return review.originalText.slice(it.startOffset, it.endOffset) === it.sourceQuote;
  });

  const traceability = originalQuoted.length > 0 ? Math.round((validQuoted.length / originalQuoted.length) * 100) : 100;
  const highMissing = missingOpen.filter((m) => m.priority === 'high').length;
  const tensions = unclearOpen.filter((u) => u.category === 'tension').length;

  let readiness = 'Ready for scoping';
  if (confirmed.length === 0 && unclearOpen.length === 0) readiness = 'Insufficient detail';
  else if (highMissing >= 3 || confirmed.length <= 1) readiness = 'Too vague to estimate';
  else if (highMissing > 0 || unclearOpen.length > 0) readiness = 'Needs clarification';

  const briefRows = deriveBriefFields(review);
  const unresolvedBriefCount = briefRows.filter((r) => r.status === 'tbc').length;

  return {
    confirmedCount: confirmed.length,
    unclearCount: unclearOpen.length,
    missingCount: missingOpen.length,
    followUpCount,
    tensionsCount: tensions,
    traceabilityPercent: traceability,
    unsupportedFacts: 0,
    unresolvedBriefCount,
    readiness,
  };
}
