import { paperNumber } from './paperAnswers';

export const paperNumberRules = '原卷大题题号只写入 number，stem 开头不重复题号（如“（1）”“1.”“第1题”）；保留分值、所有题目条件和题内小问编号。单题原图仍须包含原卷题号。';

// Match the separately recorded major number only, without normalizing any math
// or touching inline numbers. A leading subquestion followed by (2) is retained.
export function normalizePaperStem(stem, number) {
  const expected = paperNumber(number);
  if (typeof stem !== 'string' || expected === null) return stem;
  const match = stem.match(/^\s*(?:[（(]\s*([0-9０-９]+)\s*[)）]|第\s*([0-9０-９]+)\s*题|([0-9０-９]+)\s*[.．、:：](?![0-9０-９]))\s*/);
  if (!match || paperNumber(match[1] || match[2] || match[3]) !== expected) return stem;
  const rest = stem.slice(match[0].length);
  if (!rest.trim()) return stem;
  if (/^[+\-−×÷=<>≤≥^_*/]/.test(rest)) return stem;
  if (match[1]) {
    const parts = [...rest.matchAll(/[（(]\s*([0-9０-９]+)\s*[)）]/g)].map(m => paperNumber(m[1]));
    if (parts.includes(String(Number(expected) + 1)) && !parts.includes(expected)) return stem;
  }
  return rest;
}

// Detailed validator messages stay available to retry logic and diagnostics,
// while the teacher receives a page-specific explanation and a next step.
export function paperReplyError({ page, word = false, detail, phase = '识别' }) {
  const location = word ? `第 ${page} 个内容段` : `第 ${page} 页`;
  const advice = word
    ? '请检查原文件中的文字、公式和图片是否完整，或换用清晰的文件后重新导入。'
    : '请检查原 PDF 中的文字和公式是否清晰完整；若汉字空白或缺失，可换用嵌入字体的 PDF，或将清晰页面截图后通过拍照识题录入。';
  const error = new Error(`${location}未能完成${phase}。已尝试三次，可重试；若仍失败，${advice}`);
  error.code = 'PAPER_REPLY_INVALID';
  error.cause = new Error(detail);
  return error;
}
