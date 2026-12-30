// Staged questions are stored separately so bank queries and papers never see them.
export const allStoredQuestions = s => [...s.questions, ...(s.stagedQuestions || [])];
export const findStoredQuestion = (s, id) => s.questions.find(q => q.id === id) || s.stagedQuestions?.find(q => q.id === id);
export const sameImport = (a, b) => a.id === b.id || !!(a.sourceId && a.sourceId === b.sourceId &&
  a.paperImport?.candidateKey && a.paperImport.candidateKey === b.paperImport?.candidateKey);
export function promoteStaged(s, reviewed, validate) {
  if (!reviewed.length) throw Error('请先选择暂存题目');
  const ids = new Set(reviewed.map(q => q.id));
  if (ids.size !== reviewed.length) throw Error('请勿重复选择题目');
  const accepted = reviewed.map(q => {
    const current = s.stagedQuestions?.find(item => item.id === q.id);
    // Content/background AI may change while a confirmation dialog is open.
    const withoutCheck = value => { const { duplicateCheck, ...rest } = value; return JSON.stringify(rest); };
    if (!current || withoutCheck(current) !== withoutCheck(q)) throw Error('暂存题目已发生变化，请重新检查后确认入库');
    if (s.questions.some(item => item.id === q.id)) throw Error('题目已在题库中，请刷新后检查');
    validate(q);
    const next = { ...q, importConfirmedAt: new Date().toISOString() };
    delete next.stagedAt;
    return next;
  });
  s.questions.unshift(...accepted);
  s.stagedQuestions = s.stagedQuestions.filter(q => !ids.has(q.id));
  return accepted;
}
