// Screen sizes are CSS pixels; export sizes are typographic points.
export const fontFields = [
  {key: 'bankPreviewFont', label: '题库页面预览信息', unit: 'px', min: 6, max: 36, fallback: 10},
  {key: 'builderPreviewFont', label: '组卷页面预览信息', unit: 'px', min: 6, max: 36, fallback: 10},
  {key: 'font', label: '题目详情页面', unit: 'px', min: 6, max: 36, fallback: 16},
  {key: 'exportTitleFont', label: '导出内容标题', unit: 'pt', min: 8, max: 72, fallback: 20},
  {key: 'exportBodyFont', label: '导出内容正文', unit: 'pt', min: 8, max: 72, fallback: 12},
  {key: 'exportAnswerFont', label: '导出内容答案', unit: 'pt', min: 8, max: 72, fallback: 12},
];
export function normalizeFont(value, field) {
  const n = Number(value);
  return Math.max(field.min, Math.min(field.max, Number.isFinite(n) && n > 0 ? Math.round(n) : field.fallback));
}
export function normalizeFonts(settings) {
  for (const field of fontFields) settings[field.key] = normalizeFont(settings[field.key], field);
  return settings;
}
export function exportFonts(settings = {}) {
  return Object.fromEntries(fontFields.filter(f => f.unit === 'pt').map(f => [f.key, normalizeFont(settings[f.key], f)]));
}
