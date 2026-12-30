// Offline, individually authored labels. No model or network service is involved.
const CLASSIFICATION_REVISION = '2026-11-02-methods-v1';
const CONTENT_KEYS = ['stem', 'answer', 'analysis', 'confirmedAnalysis', 'images', 'diagrams'];
// Device imports and bundled copies use different directories for the same file.
const canonical = value => JSON.stringify(value ?? null).replace(/"(?:local|questions)\//g, '"questions/');
const same = (a, b) => canonical(a) === canonical(b);

function applyClassificationUpdates(state, updates) {
  const byId = new Map(updates.map(update => [update.id, update]));
  let changed = false;
  for (const q of state.questions) {
    const update = byId.get(q.id);
    if (!update || q.deleted || q.classification?.revision === CLASSIFICATION_REVISION) continue;
    // Never label a locally rewritten problem with the bundled problem's methods.
    if (!CONTENT_KEYS.every(key => same(q[key], update.baseline[key]))) continue;
    const methods = same(q.methods, update.baseline.methods);
    const tags = update.tags && same(q.tags, update.baseline.tags);
    if (!methods && !tags) continue;
    const previousMethods = [...q.methods], previousTags = [...q.tags];
    if (methods) q.methods = [...update.methods];
    if (tags) q.tags = [...update.tags];
    q.classification = {
      ...update.classification,
      fields: [...(methods ? ['methods'] : []), ...(tags ? ['tags'] : [])],
      previousMethods, previousTags,
    };
    q.version = (q.version || 0) + 1;
    // This changes labels only. Keep answer review, user histories and deletions.
    changed = true;
  }
  return changed;
}

// Confirmation is a separate, one-time migration after the saved labels arrive.
// A matching ID alone is not evidence for confirming locally edited questions.
function applyClassificationConfirmations(state, updates) {
  const byId = new Map(updates.map(update => [update.id, update]));
  let changed = false;
  for (const q of state.questions) {
    const update = byId.get(q.id);
    if (!update || q.deleted || q.classification?.confirmation?.revision === update.confirmation.revision) continue;
    if (!Object.entries(update.baseline).every(([key, value]) => same(q[key], value))) continue;
    if (!update.tags?.length) continue;
    q.tags = [...update.tags];
    q.verified = true;
    q.classification = { ...q.classification, confirmation: { ...update.confirmation } };
    q.version = (q.version || 0) + 1;
    // Answer review is independent: issues, errors and their evidence stay intact.
    changed = true;
  }
  return changed;
}

module.exports = { CLASSIFICATION_REVISION, CONTENT_KEYS, applyClassificationUpdates, applyClassificationConfirmations };
