import { validDiagramBounds, loadCropImage, saveDiagramCrop } from './diagrams';

export const isPDFPaper = doc => !['doc', 'docx'].includes(doc?.format);
export function validateQuestionRegions(regions, start, end) {
  if (!Array.isArray(regions) || regions.length > 8) throw Error('questionRegions 必须是最多 8 个题目区域的数组');
  for (const r of regions) {
    if (!r || Object.keys(r).sort().join(',') !== 'bounds,page' || !Number.isInteger(r.page) || r.page < start || r.page > end || !validDiagramBounds(r.bounds))
      throw Error('题目区域必须包含有效 page 与 bounds：[左,上,右,下]，坐标范围 0–1000');
    if ((r.bounds[2] - r.bounds[0]) * (r.bounds[3] - r.bounds[1]) >= 950000)
      throw Error('不能将整页作为单题原图，请框选题目内容；无法定位时返回 questionRegions=[]');
  }
  if (regions.length) for (let page = start; page <= end; page++) {
    if (!regions.some(r => r.page === page)) throw Error('跨页题必须定位每一页的题目区域');
  }
  return regions;
}
const area = b => (b[2] - b[0]) * (b[3] - b[1]);
export function assertSeparateQuestionRegions(questions) {
  for (let i = 0; i < questions.length; i++) for (let j = i + 1; j < questions.length; j++) {
    for (const a of questions[i].questionRegions || []) for (const b of questions[j].questionRegions || []) {
      if (a.page !== b.page) continue;
      const overlap = Math.max(0, Math.min(a.bounds[2], b.bounds[2]) - Math.max(a.bounds[0], b.bounds[0])) *
        Math.max(0, Math.min(a.bounds[3], b.bounds[3]) - Math.max(a.bounds[1], b.bounds[1]));
      if (overlap > Math.min(area(a.bounds), area(b.bounds)) * 0.5)
        throw Error(`第 ${a.page} 页的第 ${questions[i].number}、${questions[j].number} 题裁切范围重叠过多，请分别框选每道题，不能使用整页范围`);
    }
  }
}
export async function preparePaperCrops({ document, questions, signal, saveImage, loadImage = loadCropImage, crop = saveDiagramCrop }) {
  if (!isPDFPaper(document)) return questions;
  const decoded = new Map();
  const output = [];
  for (const q of questions) {
    if (q.fidelity?.status === 'passed' && q.paperCrops?.length) { output.push(q); continue; }
    const crops = [];
    let cropError = '';
    try {
      for (const region of q.questionRegions || []) {
        if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
        const source = document.pages[region.page - 1];
        if (!decoded.has(source)) decoded.set(source, await loadImage(source, signal));
        crops.push({ ...region, source, path: crop(decoded.get(source), region.bounds, saveImage) });
      }
      if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      cropError = '单题原图裁切失败：' + e.message + '。请手动框选后入库。';
    }
    output.push({ ...q, paperCrops: cropError ? [] : crops, cropError });
  }
  return output;
}
export function paperCropProblem(q, start) {
  if (q.cropError) return q.cropError;
  for (let page = start; page <= q.endPage; page++) {
    if (!q.paperCrops?.some(c => c.page === page)) return `第 ${page} 页尚未定位本题原图，请框选题目范围后入库。`;
  }
  return '';
}
