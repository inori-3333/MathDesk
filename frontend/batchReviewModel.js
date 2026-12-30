// Only historical whole-paper imports that still lack a verdict are eligible.
export function batchReviewCandidates(questions, reviewStatus, jobStatus) {
  return questions.filter(q => !q.deleted && q.paperImport && reviewStatus(q) === 'pending' &&
    !['pending', 'running'].includes(jobStatus(q)?.status));
}
export function batchReviewProgress(questions, batch, reviewStatus, jobStatus) {
  const byId = new Map(questions.map(q => [q.id, q]));
  const result = { total: 0, pending: 0, running: 0, passed: 0, issue: 0, error: 0, failed: 0, skipped: 0, failures: [] };
  for (const id of new Set(Array.isArray(batch?.ids) ? batch.ids : [])) {
    result.total++;
    const q = byId.get(id);
    if (!q || q.deleted || q.autoReview?.status === 'skipped') { result.skipped++; continue; }
    const job = jobStatus(q);
    if (['pending', 'running'].includes(job?.status)) { result[job.status]++; continue; }
    if (job?.status === 'error') { result.failed++; result.failures.push(q); continue; }
    const status = reviewStatus(q);
    if (status !== 'pending') result[status]++; else result.skipped++;
  }
  result.active = result.pending + result.running;
  result.completed = result.passed + result.issue + result.error;
  return result;
}
