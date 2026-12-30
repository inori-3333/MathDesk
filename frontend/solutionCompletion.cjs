// Fill missing solution text without replacing user edits or confirming answers.
const SOLUTION_REVISION = '2026-11-07-text-solutions-v1';
const SOURCE_KEYS = ['stem', 'images', 'analysisImages', 'answerImages', 'contentMode'];
const canonical = value => JSON.stringify(value ?? null).replace(/"(?:local|questions)\//g, '"questions/');
const same = (a, b) => canonical(a) === canonical(b);
function applySolutionCompletions(state, updates) {
  const byId = new Map(updates.map(update => [update.id, update]));
  let changed = false;
  for (const q of state.questions) {
    const update = byId.get(q.id);
    if (!update || q.deleted || String(q.confirmedAnalysis || '').trim()) continue;
    // Only replace text that exactly matches a recorded, previously bundled completion.
    // Hand-written or otherwise edited analyses remain untouched.
    const answerWasMissing = !String(update.baseline.answer || '').trim() || update.baseline.answer === '原卷答案及解答过程见图。';
    const methodsWereMissing = !Array.isArray(update.baseline.methods) || !update.baseline.methods.some(m => String(m).trim());
    const matchingHistory = q.solutionCompletion?.revision === SOLUTION_REVISION
      ? (update.previousCompletions || []).filter(item => same(item.analysis, q.analysis)) : [];
    const previous = matchingHistory.some(item => item.analysis !== update.analysis ||
      (answerWasMissing && !same(item.answer, update.answer) && same(q.answer, item.answer)) ||
      (methodsWereMissing && !same(item.methods, update.methods) && same(q.methods, item.methods)));
    if (String(q.analysis || '').trim() && !previous) continue;
    if (!SOURCE_KEYS.every(key => same(q[key], update.baseline[key]))) continue;
    if (typeof update.analysis !== 'string' || !update.analysis.trim() || !Array.isArray(update.methods) || !update.methods.length || update.methods.some(m => typeof m !== 'string' || !m.trim())) continue;
    q.analysis = update.analysis;
    if (((previous && answerWasMissing && matchingHistory.some(item => same(q.answer, item.answer))) ||
      (same(q.answer, update.baseline.answer) && (!String(q.answer || '').trim() || q.answer === '原卷答案及解答过程见图。'))) &&
      typeof update.answer === 'string' && update.answer.trim()) q.answer = update.answer;
    // Existing manually supplied method labels take precedence.
    if ((previous && methodsWereMissing && matchingHistory.some(item => same(q.methods, item.methods))) || !Array.isArray(q.methods) || !q.methods.some(m => String(m).trim())) q.methods = [...new Set(update.methods.map(m => m.trim()))];
    q.solutionCompletion = { revision: SOLUTION_REVISION, ...update.provenance };
    q.version = (q.version || 0) + 1;
    changed = true;
  }
  return changed;
}
module.exports = { SOLUTION_REVISION, SOURCE_KEYS, applySolutionCompletions };
