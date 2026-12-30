// Persist only import working data; settings / API credentials never enter a
// draft. A restarted request is cancelled, never promoted to a completed page.
export const PAPER_DRAFT_KEY = 'mathdesk.paperDraft.v1';
const fields = ['document', 'rows', 'metadata', 'metadataStatus', 'metadataEvidence', 'metadataWarning', 'metadataError'];
export function writePaperDraft(state, storage) {
  if (!state.document) { storage.removeItem(PAPER_DRAFT_KEY); return; }
  const draft = Object.fromEntries(fields.map(key => [key, state[key]]));
  for (const key of ['excluded', 'saved', 'metadataEdited']) draft[key] = [...state[key]];
  storage.setItem(PAPER_DRAFT_KEY, JSON.stringify({ version: 1, draft }));
}
export function readPaperDraft(base, storage, validateDocument) {
  const raw = storage.getItem(PAPER_DRAFT_KEY);
  if (!raw) return base;
  try {
    const { version, draft } = JSON.parse(raw);
    if (version !== 1 || !draft || !draft.rows || typeof draft.rows !== 'object' || Array.isArray(draft.rows)) throw Error('无效草稿');
    validateDocument(draft.document);
    const rows = {};
    for (const [page, row] of Object.entries(draft.rows)) {
      if (!/^[1-9]\d*$/.test(page) || +page > draft.document.pages.length || !row || !['done', 'running', 'pending', 'error', 'cancelled'].includes(row.status)) throw Error('无效页面');
      if (row.status === 'done' && (!row.result || !Array.isArray(row.result.questions))) throw Error('缺失页面结果');
      rows[page] = row.status === 'running' || row.status === 'pending' ? { ...row, status: 'cancelled', label: '等待继续识别', error: '' } : row;
    }
    const restored = { ...base, document: draft.document, rows };
    for (const key of ['excluded', 'saved', 'metadataEdited']) {
      if (!Array.isArray(draft[key]) || draft[key].some(value => typeof value !== 'string')) throw Error('无效选择');
      restored[key] = new Set(draft[key]);
    }
    for (const key of Object.keys(base.metadata)) {
      if (typeof draft.metadata?.[key] !== 'string') throw Error('无效来源');
      restored.metadata = { ...restored.metadata, [key]: draft.metadata[key] };
    }
    for (const key of ['metadataEvidence', 'metadataWarning', 'metadataError']) restored[key] = typeof draft[key] === 'string' ? draft[key] : '';
    restored.metadataStatus = draft.metadataStatus === 'done' ? 'done' : '';
    return { ...restored, busy: false, checkingDuplicates: false, status: '已恢复上次试卷草稿，请继续识别未完成页面，或将已完成的题目存入暂存区。' };
  } catch {
    // Keep the raw draft for recovery; don't start requests or overwrite it.
    return { ...base, draftWarning: '上次试卷草稿无法恢复，请重新选择原文件。' };
  }
}
