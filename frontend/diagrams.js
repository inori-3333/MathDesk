import { originalImagePaths } from './originalImages.cjs';
import builtinDiagrams from '../app/src/main/assets/builtin-diagrams.json';

// Model coordinates describe pixels to keep; only the app creates attachment paths.
export const validDiagramBounds = b => Array.isArray(b) && b.length === 4 &&
  b.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1000) &&
  b[2] - b[0] >= 5 && b[3] - b[1] >= 5;

export function diagramPaths(q) {
  if (q.diagrams?.length) return q.diagrams.map(d => d.path);
  // Resolve reviewed built-in crops by the immutable source asset, including
  // existing question records and old paper snapshots. Never change their text.
  if (q.needsDiagram && q.images?.length === 1)
    return (builtinDiagrams[q.images[0]] || []).map(d => d.path);
  return [];
}

export function exportImagePaths(q) {
  // An image-only question still needs its original. A transcribed question
  // exports only isolated figures, never a second copy of the entire question.
  if (q.contentMode === 'source-image' || !String(q.stem || '').trim()) return originalImagePaths(q);
  return diagramPaths(q);
}

export const answerImagePaths = q => [...new Set(q.answerImages || [])];
export const analysisImagePaths = q => [...new Set(q.analysisImages || [])];

export function exportDiagramWarning(questions) {
  const missing = questions.flatMap((q, i) =>
    q.contentMode !== 'source-image' && String(q.stem || '').trim() && q.needsDiagram && !diagramPaths(q).length ? [i + 1] : []);
  if (!missing.length) return '';
  const numbers = missing.slice(0, 5).join('、');
  return `第 ${numbers} 题${missing.length > 5 ? `等 ${missing.length} 道题` : ''}的配图尚未单独提取，将继续导出已有内容（不含这些配图）。可在「编辑题目」中提取配图后重新导出。`;
}
export function questionImagePaths(q) {
  if (q.contentMode === 'source-image') return originalImagePaths(q);
  const diagrams = diagramPaths(q);
  if (diagrams.length) return diagrams;
  return q.needsDiagram || !['transcribed', 'checked'].includes(q.mathStatus) ? originalImagePaths(q) : [];
}

export function loadCropImage(src, signal) {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    const cleanup = () => { image.onload = image.onerror = null; signal?.removeEventListener('abort', abort); };
    const abort = () => { cleanup(); image.src = ''; reject(new DOMException('已取消', 'AbortError')); };
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort', abort, { once: true });
    image.onload = () => { cleanup(); resolve(image); };
    image.onerror = () => { cleanup(); reject(Error('原图读取失败，请重新选择图片')); };
    image.src = src;
  });
}

export function saveDiagramCrop(image, bounds, saveImage) {
  if (!validDiagramBounds(bounds)) throw Error('配图裁剪范围无效');
  const [l, t, r, b] = bounds;
  const left = Math.floor(l * image.naturalWidth / 1000), top = Math.floor(t * image.naturalHeight / 1000);
  const width = Math.ceil(r * image.naturalWidth / 1000) - left, height = Math.ceil(b * image.naturalHeight / 1000) - top;
  if (width < 8 || height < 8) throw Error('配图范围太小，请调整边界');
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, left, top, width, height, 0, 0, width, height);
  const path = saveImage(canvas.toDataURL('image/jpeg', 0.96).split(',')[1]);
  if (typeof path !== 'string' || !/^local\/[A-Za-z0-9][A-Za-z0-9_.-]*\.jpg$/.test(path))
    throw Error('配图保存失败，请重试');
  return path;
}

export async function extractPhotoDiagrams({ image, source, regions, signal, saveImage }) {
  if (!regions.length) return [];
  const decoded = await loadCropImage(image, signal), result = [];
  for (const bounds of regions) {
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
    result.push({ path: saveDiagramCrop(decoded, bounds, saveImage), source, bounds: [...bounds] });
  }
  return result;
}
