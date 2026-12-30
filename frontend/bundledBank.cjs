// Advance this revision when shipping additional built-in questions.
const BUNDLED_BANK_REVISION = '2026-11-08-official-incremental-v1';

function mergeBundledBank(state, questions) {
  if (state.bundledBankRevision === BUNDLED_BANK_REVISION) return false;
  // Include recycled IDs: upgrading must not undo a user's deletion or edits.
  const ids = new Set(state.questions.map(q => q.id));
  for (const question of questions) {
    if (ids.has(question.id)) continue;
    state.questions.push(JSON.parse(JSON.stringify(question)));
    ids.add(question.id);
  }
  // Persist with the questions in the same atomic state save. This also prevents
  // subsequent starts from restoring questions the user permanently deletes.
  state.bundledBankRevision = BUNDLED_BANK_REVISION;
  return true;
}

module.exports = { BUNDLED_BANK_REVISION, mergeBundledBank };
