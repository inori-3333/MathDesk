// This is an exact, audited vocabulary, not a keyword classifier for new problems.
const catalog = require('./methodTaxonomy.json');
const overrides = require('./methodQuestionOverrides.json');
const METHOD_REVISION = catalog.revision;
const methodGroups = catalog.groups;
const methodNames = methodGroups.flatMap(group => group.methods);
const allowed = new Set(methodNames);
const unique = values => [...new Set(values)];
const list = value => Array.isArray(value) ? value : [];
const equal = (a, b) => JSON.stringify(a ?? null).replace(/"(?:local|questions)\//g, '"questions/') === JSON.stringify(b ?? null).replace(/"(?:local|questions)\//g, '"questions/');
function methodAliases(label) {
  const text = String(label ?? '').trim();
  if (allowed.has(text)) return [text];
  return Object.prototype.hasOwnProperty.call(catalog.aliases, text) ? catalog.aliases[text] : null;
}
function normalizeMethods(values) {
  const names = [], unresolved = [], removed = [];
  for (const label of unique(list(values).map(value => String(value ?? '').trim()).filter(Boolean))) {
    const aliases = methodAliases(label);
    if (aliases === null) unresolved.push(label);
    else if (!aliases.length) removed.push(label);
    else names.push(...aliases);
  }
  return { methods: unique(names), unresolved, removed };
}
function normalizeQuestionMethods(q, { bumpVersion = false } = {}) {
  const original = list(q.methods);
  if (q.methodTaxonomy?.revision === METHOD_REVISION && equal(q.methodTaxonomy.normalizedMethods, original) && original.every(m => allowed.has(m)) && new Set(original).size === original.length) return false;
  const result = normalizeMethods(original), override = overrides[q.id];
  // Only apply authored question-specific labels to the exact reviewed content.
  const authored = override && Object.entries(override.baseline).every(([key, value]) => (equal(q[key], value) || (key === 'images' && (override.acceptedImages || []).some(images => equal(q.images, images)))));
  q.methods = authored ? [...override.methods] : result.methods;
  q.methodTaxonomy = {
    revision: METHOD_REVISION,
    normalizedMethods: [...q.methods],
    originalMethods: unique([...(q.methodTaxonomy?.originalMethods || []), ...original]),
    unresolvedMethods: result.unresolved,
    removedLabels: result.removed,
    status: q.methods.length ? (result.unresolved.length ? 'partial' : 'assigned') : 'pending',
    ...(authored ? { reason: override.reason } : {}),
  };
  if (bumpVersion && !equal(original, q.methods)) q.version = (q.version || 0) + 1;
  return true;
}
function normalizeStateMethods(state, options) {
  let changed = false;
  // Include staged and recycled questions; historical handouts and histories are snapshots.
  for (const q of [...list(state.questions), ...list(state.stagedQuestions)]) changed = normalizeQuestionMethods(q, options) || changed;
  // A saved one-method filter can represent multiple methods after splitting an old label.
  for (const entry of list(state.savedFilters)) {
    const filter = entry.filter;
    if (!filter?.method || allowed.has(filter.method)) continue;
    const mapped = methodAliases(filter.method);
    if (mapped?.length === 1) { filter.method = mapped[0]; changed = true; }
    // Compound or task-only old filters keep their label. Core resolves exact aliases
    // or uses the archived original labels, so their intended selection is not lost.
  }
  const knowledge = new Set(list(state.questions).flatMap(q => list(q.tags)));
  for (const student of list(state.students)) {
    const mapTag = tag => knowledge.has(tag) ? [tag] : methodAliases(tag)?.length ? methodAliases(tag) : [tag];
    const next = unique(list(student.tags).flatMap(mapTag));
    if (!equal(next,student.tags)) { student.tags = next; changed = true; }
    const mastered = list(student.mastered).flatMap(entry => mapTag(entry.tag).map(tag => ({ ...entry, tag })));
    const seen = new Set();
    const deduped = mastered.filter(entry => !next.includes(entry.tag) && !seen.has(entry.tag) && seen.add(entry.tag));
    if (!equal(deduped,student.mastered) && student.mastered) { student.mastered = deduped; changed = true; }
  }
  return changed;
}
function matchesMethod(q, label) {
  if (list(q.methods).includes(label)) return true;
  const aliases = methodAliases(label);
  return aliases?.length ? aliases.some(method => list(q.methods).includes(method)) : list(q.methodTaxonomy?.originalMethods).includes(label);
}
const methodPrompt = '解法标签只从以下标准目录选择，通常选 1–3 个实际使用的关键方法，综合题可增加；不把知识点、求解目标或具体步骤当作解法，不创建新名称。没有证据时 methods 返回空数组。标准解法：' + methodNames.join('、') + '。';
module.exports = { METHOD_REVISION, methodNames, methodGroups, methodAliases, normalizeMethods, normalizeQuestionMethods, normalizeStateMethods, matchesMethod, methodPrompt };
