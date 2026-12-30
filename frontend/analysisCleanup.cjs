// Remove only the obsolete banner; preserve solutions and verification metadata.
const marker = '【独立核验记录，未调用 API】';
function cleanAnalysisMarkers(state) {
  let changed = false;
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    for (const key of Object.keys(value)) {
      if (typeof value[key] === 'string' && value[key].includes(marker)) {
        value[key] = value[key].replace(/【独立核验记录，未调用 API】(?:\r?\n)?/g, '');
        changed = true;
      } else visit(value[key]);
    }
  }
  for (const questions of [state.questions, state.stagedQuestions, ...(state.papers || []).map(p => p.questions)]) visit(questions);
  return changed;
}
module.exports = {cleanAnalysisMarkers};
