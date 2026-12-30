const repairs = require('../app/src/main/assets/original-image-migrations.json');
const byId = new Map(repairs.map(r => [r.id, r]));
const assetName = path => String(path || '').replace(/^(local|questions|sources)\//, '');
const samePaths = (a, b) => a.length === b.length && a.every((p, i) => assetName(p) === assetName(b[i]));

// Word import contact sheets contain formulas from multiple questions. They
// remain available as source context, but are never evidence for a single item.
function originalImageRepair(q) {
  if (q.originalImageRevision === 1) return null;
  const repair = byId.get(q.id);
  if (!repair || assetName(q.sourcePath) !== assetName(repair.sourcePath) || String(q.number) !== String(repair.number)) return null;
  const context = new Set(repair.contextImages.map(assetName));
  const removed = (q.images || []).filter(p => context.has(assetName(p)));
  const remaining = (q.images || []).filter(p => !context.has(assetName(p)));
  // Respect user-added/replaced/deleted images. Add audited crops only when the
  // complete previous image list still matches the recorded import state.
  const images = samePaths(q.images || [], repair.contextImages) ? repair.images : remaining;
  return { images: [...images], sourceContextImages: [...new Set([...(q.sourceContextImages || []), ...removed])], originalImageRevision: 1 };
}
function originalImagePaths(q) {
  return originalImageRepair(q)?.images || q.images || [];
}
function applyOriginalImageRepairs(state) {
  let changed = false;
  for (const q of state.questions) {
    const repair = originalImageRepair(q);
    if (repair) { Object.assign(q, repair); changed = true; }
  }
  // Saved papers and history keep their content; the resolver also handles
  // those old snapshots without rewriting text, answers, or review results.
  return changed;
}
module.exports = { originalImagePaths, originalImageRepair, applyOriginalImageRepairs };
