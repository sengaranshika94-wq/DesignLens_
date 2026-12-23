export const categories = {
  visualDesign: 'Visual design',
  ux: 'User experience',
  accessibility: 'Accessibility',
  typography: 'Typography',
  layout: 'Layout',
  consistency: 'Consistency',
};

const normalize = (value) =>
  String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

function key(issue) {
  // The CSS audit keeps one representative target per rule, which can move in a feed.
  if (issue.rule && ['verified', 'review'].includes(issue.source)) return 'check|' + issue.rule;
  const rule = issue.rule || normalize(issue.title);
  return [
    normalize(issue.category),
    rule,
    issue.pageWide ? 'page' : issue.element?.tag || '',
    normalize(issue.element?.label),
  ].join('|');
}

// Pair identical rules/titles and targets once. Use proximity only to break ties.
export function compareIssues(before, after) {
  const available = new Set(after.map((_, i) => i));
  const matched = new Set();
  const remaining = [];
  const candidates = [];
  before.forEach((entry, i) => {
    after.forEach((next, j) => {
      if (key(entry) !== key(next)) return;
      const distance =
        entry.position && next.position
          ? Math.hypot(entry.position.x - next.position.x, entry.position.y - next.position.y)
          : Infinity;
      candidates.push({ i, j, distance });
    });
  });
  for (const { i, j } of candidates.sort((a, b) => a.distance - b.distance)) {
    if (matched.has(i) || !available.has(j)) continue;
    matched.add(i);
    available.delete(j);
    remaining.push({ before: before[i], after: after[j] });
  }
  const removed = before.filter((_, i) => !matched.has(i));
  return { removed, remaining, added: [...available].map((i) => after[i]) };
}

export function comparisonPath(items) {
  const [first, second] = [...items].sort((a, b) => new Date(a.date) - new Date(b.date));
  return '/compare/' + first.analysisId + '/' + second.analysisId;
}

export function differentContexts(before, after) {
  return Boolean(
    before.sourceHost &&
      after.sourceHost &&
      (before.sourceHost !== after.sourceHost ||
        (before.device || 'desktop') !== (after.device || 'desktop')),
  );
}

export function comparisonNote(before, after) {
  const notes = [];
  if (before._id && before._id === after._id) {
    notes.push('Both reports use the same saved screenshot. Differences reflect analysis changes only.');
  } else if (before.sourceHost && after.sourceHost) {
    if (before.sourceHost !== after.sourceHost) notes.push('These reports cover different websites.');
    if ((before.device || 'desktop') !== (after.device || 'desktop'))
      notes.push('These reports use different device layouts.');
    if (!notes.length)
      notes.push('Check that both captures show the same page. Only the website domain is saved.');
  } else {
    notes.push('Check that these screenshots show the same page and device.');
  }
  if (before.truncated || after.truncated)
    notes.push('At least one capture is cropped. Only visible content was reviewed.');
  return notes.join(' ');
}

export function findingRows(a, b) {
  // Older reports may have no provenance. Do not present unknown counts as zero.
  const all = [...a, ...b];
  if (!all.length || !all.every((issue) => ['ai', 'review', 'verified'].includes(issue.source))) return [];
  const aiCount = (items) => items.filter((issue) => issue.source === 'ai').length;
  const first = aiCount(a);
  const second = aiCount(b);
  return [
    ['Measured findings', a.length - first, b.length - second, true],
    ['AI suggestions', first, second, true],
  ];
}
