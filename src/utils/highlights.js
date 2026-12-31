/**
 * Split original request text into safe, non-overlapping annotated segments
 * for inline evidence highlighting without mutating a single character.
 */
export function buildHighlightSegments(originalText, findings, filterMode = 'all') {
  if (!originalText) return [];

  const active = findings.filter((item) => {
    if (item.dismissed) return false;
    if (item.origin !== 'original_request') return false;
    if (!Number.isInteger(item.startOffset) || !Number.isInteger(item.endOffset)) return false;
    if (item.startOffset < 0 || item.endOffset > originalText.length || item.startOffset >= item.endOffset) return false;
    if (filterMode === 'none') return false;
    if (filterMode === 'confirmed') return item.status === 'confirmed';
    if (filterMode === 'unclear') return item.status === 'unclear';
    return item.status === 'confirmed' || item.status === 'unclear';
  });

  if (active.length === 0) {
    return [{ type: 'text', text: originalText, key: 'plain-0' }];
  }

  // Collect boundary points across all spans so overlaps still render cleanly
  const boundaries = new Set([0, originalText.length]);
  for (const item of active) {
    boundaries.add(item.startOffset);
    boundaries.add(item.endOffset);
  }
  const sortedPoints = Array.from(boundaries).sort((a, b) => a - b);

  const segments = [];
  for (let i = 0; i < sortedPoints.length - 1; i++) {
    const start = sortedPoints[i];
    const end = sortedPoints[i + 1];
    if (start >= end) continue;
    const text = originalText.slice(start, end);

    const covering = active.filter((it) => it.startOffset <= start && it.endOffset >= end);
    if (covering.length === 0) {
      segments.push({ type: 'text', text, key: `t-${start}-${end}` });
      continue;
    }

    // Priority: tension > unclear > confirmed (most attention-worthy surfaces visibly)
    const primary = [...covering].sort((a, b) => {
      const rank = (it) => {
        if (it.category === 'tension') return 0;
        if (it.status === 'unclear') return 1;
        return 2;
      };
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      // Shorter spans take precedence over longer enclosing spans
      return (a.endOffset - a.startOffset) - (b.endOffset - b.startOffset);
    })[0];

    segments.push({
      type: 'mark',
      text,
      start,
      end,
      primary,
      findingIds: covering.map((it) => it.id),
      key: `m-${start}-${end}`,
    });
  }

  return segments;
}
