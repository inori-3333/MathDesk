import bundledScores from './bundledScores.js';
import scannedScores from './scannedScores.json';

export function validScore(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^\d+(?:\.\d+)?$/.test(value.trim())) return null;
  const score = Number(value);
  return Number.isFinite(score) && score > 0 && score <= 150 ? score : null;
}

// User-supplied current Beijing paper structure. Older papers may use another
// structure; a region label without Beijing evidence is insufficient.
export function beijingSmallQuestionScore(q) {
  const metadata = q.paperImport?.metadata || {};
  const source = [q.source || metadata.title, q.region || metadata.region].filter(Boolean).join(' ');
  // Bulk image imports retain only scores explicitly read from the original.
  // A school term paper need not follow the current Gaokao score structure.
  if (q.contentMode === 'source-image' || /高[一二]/.test(source + (q.provenance?.grade || ''))) return null;
  if (!/北京/.test(source) || /全国卷|新高考|全国统一.*[甲乙]卷/.test(source)) return null;
  const year = String(q.year || metadata.year || source.match(/20\d{2}/)?.[0] || '').match(/^20\d{2}$/);
  if (year && Number(year[0]) < 2020) return null;
  const match = String(q.number ?? '').trim().match(/^(?:第\s*)?(\d+)\s*(?:题)?$/);
  if (!match) return null; // A subquestion is not a whole-question full score.
  const number = Number(match[1]);
  const type = String(q.type || '').trim();
  if (number >= 1 && number <= 10 && (!type || type === '选择题')) return 4;
  if (number >= 11 && number <= 15 && (!type || type === '填空题')) return 5;
  return null;
}

export function questionScore(q) {
  if (q.score !== undefined && q.score !== null && String(q.score).trim() !== '') return validScore(q.score);
  const bundled = scannedScores[q.id] || bundledScores[q.id];
  if (bundled && q.sourcePath === bundled[0] && String(q.number).trim() === bundled[1]) return bundled[2];
  // Only an explicit whole-question heading, never a score mentioned in a word problem
  // or cumulative marks from a solution/subquestion.
  const heading = String(q.stem || '').trim().replace(/^(?:第\s*)?\d+\s*[.．、]\s*/, '');
  const match = heading.match(/^[（(]\s*(?:(?:本小题|本题)\s*(?:满分)?|满分|共)?\s*(\d+(?:\.\d+)?)\s*分\s*[）)]/);
  return match ? validScore(match[1]) : beijingSmallQuestionScore(q);
}
