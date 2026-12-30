// Review applies only to the exact content that was inspected. Never overwrite edits.
export function applyReviewUpdates(state, updates, snapshot) {
  let changed = false;
  for (const q of state.questions) {
    const update = updates.find(x => x.id === q.id);
    if (!update || q.deleted || q.review?.revision >= update.patch.review.revision) continue;
    // Imported device attachments and their bundled copies have different paths.
    // Accept only complete, explicitly audited baselines, never mix their fields.
    const same = [update.baseline, ...(update.baselineVariants || [])].some(baseline =>
      Object.entries(baseline).every(([k, v]) =>
        JSON.stringify(q[k] ?? null) === JSON.stringify(v ?? null)));
    if (!same) {
      if (!q.reviewUpdateAvailable) { q.reviewUpdateAvailable = true; changed = true; }
      continue;
    }
    const before = snapshot(q);
    q.history = [...(q.history || []), before];
    Object.assign(q, JSON.parse(JSON.stringify(update.patch)));
    q.version = (q.version || 0) + 1;
    delete q.reviewUpdateAvailable;
    changed = true;
  }
  return changed;
}

export function invalidateReview(q, old) {
  if (!old) return;
  const keys = ['stem', 'images', 'diagrams', 'answer', 'analysis', 'answerImages', 'analysisImages', 'contentMode', 'answerAvailability', 'confirmedAnalysis', 'tags', 'methods'];
  if (keys.some(k => JSON.stringify(q[k]) !== JSON.stringify(old[k])) ||
      (q.paperImport?.uncertainty || '') !== (old.paperImport?.uncertainty || '')) {
    delete q.review;
    delete q.reviewUpdateAvailable;
    q.verified = false;
  }
}
