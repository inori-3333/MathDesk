// Knowledge-point confirmation is independent of mathematical answer review.
const TOPIC_REVISION = '2026-11-07-offline-topics-v1';
const TOPIC_CONTENT_KEYS = ['stem', 'images', 'diagrams', 'contentMode'];
const canonical = value => JSON.stringify(value ?? null).replace(/"(?:local|questions)\//g, '"questions/');
const same = (a, b) => canonical(a) === canonical(b);

// A synchronous change detector, not a security primitive. Include two hashes
// and the input length; migrations additionally compare the complete baseline.
function topicFingerprint(q) {
  const raw = canonical([...TOPIC_CONTENT_KEYS.map(key => q[key] ?? null), q.tags ?? []]);
  let first = 2166136261, second = 5381;
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    first = Math.imul(first ^ code, 16777619);
    second = Math.imul(second, 33) ^ code;
  }
  return `${raw.length}:${(first >>> 0).toString(16)}:${(second >>> 0).toString(16)}`;
}

function classificationConfirmed(q) {
  const confirmation = q.classification?.topicConfirmation;
  if (confirmation) return confirmation.fingerprint === topicFingerprint(q);
  return !!q.verified; // Compatibility with the original confirmed library.
}

function applyOfflineTopics(state, updates) {
  const byId = new Map(updates.map(update => [update.id, update]));
  let changed = false;
  for (const q of state.questions) {
    const update = byId.get(q.id);
    if (!update || q.deleted || q.classification?.revision === update.classification.revision) continue;
    if (!TOPIC_CONTENT_KEYS.every(key => same(q[key], update.baseline[key])) || !same(q.tags, update.baseline.tags)) continue;
    if (!Array.isArray(update.tags) || !update.tags.length || update.tags.some(tag => typeof tag !== 'string' || !tag.trim())) continue;
    const previousTags = [...(q.tags || [])];
    q.tags = [...update.tags];
    q.classification = { ...update.classification, fields: ['tags'], previousTags,
      topicConfirmation: { revision: update.classification.revision, fingerprint: topicFingerprint(q) } };
    q.version = (q.version || 0) + 1;
    // Never set verified/review or schedule any AI work as a side effect.
    changed = true;
  }
  return changed;
}

module.exports = { TOPIC_REVISION, TOPIC_CONTENT_KEYS, topicFingerprint, classificationConfirmed, applyOfflineTopics };
