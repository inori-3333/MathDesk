// Keep card counts and the source editor's question list on the same association rule.
export function sourceQuestionView(source, occurrence, canonical) {
  if (!canonical || canonical.deleted) return null;
  const sourceName = source.originalName || source.name || source.displayName || source.title;
  const q = { ...canonical, sourceId: source.id || canonical.sourceId,
    sourcePath: source.path || source.originalPath || canonical.sourcePath,
    source: sourceName || canonical.source, sourceFile: sourceName || canonical.sourceFile,
    number: occurrence.number, sourceOccurrence: { sourceId: source.id, number: occurrence.number,
      originalCandidateQuestionId: occurrence.originalCandidateQuestionId } };
  if (/^第\s*\d+\s*题$/.test(canonical.title || '')) q.title = `第${occurrence.number}题`;
  for (const [target, original] of [['images', 'originalStemImages'], ['answerImages', 'originalAnswerImages'], ['analysisImages', 'originalAnalysisImages']]) {
    if (Array.isArray(occurrence[original])) q[target] = occurrence[original];
  }
  for (const field of ['year', 'region', 'exam', 'grade', 'semester']) if (source[field] != null) q[field] = source[field];
  for (const field of ['score', 'stem', 'contentMode', 'options', 'optionImages', 'answer', 'analysis', 'confirmedAnswer', 'confirmedAnalysis',
    'solutionCompletion', 'sourceMathIssues', 'sourceSolutionGaps', 'sourceReviewRequired',
    'answerAvailability', 'answerAvailabilityNote', 'note', 'provenance', 'paperImport']) {
    if (Object.prototype.hasOwnProperty.call(occurrence, field)) q[field] = occurrence[field];
  }
  return q;
}

export function sourceQuestions(source, questions) {
  const originalName = source.originalName || source.name;
  const associated = q => !q.deleted && (
    q.sourcePath ? q.sourcePath === source.path :
      (!!source.id && q.sourceId === source.id) || (!!originalName && (q.sourceFile === originalName || q.source === originalName))
  );
  if (!Array.isArray(source.questionOccurrences)) return questions.filter(associated);
  const byId = new Map(questions.map(q => [q.id, q]));
  const mapped = new Set();
  const linked = source.questionOccurrences.flatMap(occurrence => {
    mapped.add(occurrence.questionId);
    mapped.add(occurrence.originalCandidateQuestionId);
    const view = sourceQuestionView(source, occurrence, byId.get(occurrence.questionId));
    return view ? [view] : [];
  });
  // Keep later manual imports attached without duplicating mapped canonical records.
  return [...linked, ...questions.filter(q => associated(q) && !mapped.has(q.id))];
}

export function questionReviewStatus(q) {
  if (q.reviewUpdateAvailable) return "pending";
  if (q.review?.status === "issue") return "issue";
  if (q.review?.status === "error") return "error";
  if (q.review?.status === "passed") return "passed";
  return "pending";
}

export function sourceProgress(source, questions) {
  const linked = sourceQuestions(source, questions);
  const progress = { total: linked.length, passed: 0, pending: 0, issue: 0, error: 0 };
  for (const q of linked) {
    progress[questionReviewStatus(q)]++;
  }
  return progress;
}
