import { reviewImportDuplicates } from './DuplicateReview';
import { apiURLs } from './api';
import { blankQuestion, C, native, store, notify, stageImportedQuestions, importAIRequest } from './store';
import { photoQuestion } from './photoImport';
import { abortPaper, recognizeVerifiedPaperPage, runPaperPages, paperImages, validatePaperDocument } from './paperImport';
import { collectPaperResults, paperComplete } from './paperAnswers';
import { prepareWordMedia } from './wordMedia';
import { emptyPaperMetadata, paperMetadataFields, paperQuestionKind, recognizePaperMetadata, mergePaperMetadata } from './paperMetadata';
import { isPDFPaper, preparePaperCrops, paperCropProblem, validateQuestionRegions, assertSeparateQuestionRegions } from './paperCrops';
import { readPaperDraft, writePaperDraft } from './paperDraft';

// The session owns the work and results; mounting/unmounting a view only subscribes.
const empty = () => ({ document: null, rows: {}, busy: false, checkingDuplicates: false, status: '', error: '', excluded: new Set(), saved: new Set(), metadata: emptyPaperMetadata(), metadataEdited: new Set(), metadataStatus: '', metadataError: '', metadataEvidence: '', metadataWarning: '' });
let state = empty(), active = null, picker = null;
try { state = readPaperDraft(state, localStorage, validatePaperDocument); } catch { /* Storage may be unavailable. */ }
const listeners = new Set();
export const getPaperTask = () => state;
export const subscribePaperTask = listener => { listeners.add(listener); return () => listeners.delete(listener); };
const patch = value => {
  const previous = state;
  state = { ...state, ...value };
  // Streaming labels change frequently; only durable progress needs a write.
  const rowsChanged = value.rows && Object.entries(value.rows).some(([page, row]) => {
    const old = previous.rows[page];
    return !old || row.status !== old.status || row.result !== old.result || row.draft !== old.draft;
  });
  if (rowsChanged || ['document', 'metadata', 'metadataStatus', 'metadataEdited', 'saved', 'excluded'].some(key => key in value)) {
    try { writePaperDraft(state, localStorage); state.draftWarning = ''; }
    catch { state.draftWarning = '本机暂时无法保存试卷草稿，请保持应用开启，成功存入暂存区后再退出。'; }
  }
  listeners.forEach(listener => listener());
};
const updateRow = (page, value) => patch({ rows: { ...state.rows, [page]: { ...state.rows[page], ...value } } });
const setStatus = status => patch({ status });
const setError = error => patch({ error });
export const paperCandidates = task => collectPaperResults(task).candidates;

window.nativePaper = raw => {
  let r; try { r = JSON.parse(raw); } catch { return; }
  const pending = picker;
  if (!pending || pending.id !== r.id) return;
  if (r.progress) { setStatus(`正在准备页面 ${r.progress}/${r.total}…`); return; }
  picker = null;
  if (r.cancelled) pending.reject(abortPaper());
  else if (r.error) pending.reject(Error(r.error));
  else pending.resolve(r.document);
};
function choose(signal) {
  return new Promise((resolve, reject) => {
    const id = 'paper-' + C.uid();
    const abort = () => {
      picker = null;
      try { native()?.cancelPaper?.(id); } catch { /* Still settle locally. */ }
      reject(abortPaper());
    };
    const done = fn => value => { signal.removeEventListener('abort', abort); fn(value); };
    picker = { id, resolve: done(resolve), reject: done(reject) };
    signal.addEventListener('abort', abort, { once: true });
    try { native().pickPaper(id); } catch (e) { picker = null; done(reject)(e); }
  });
}
export async function startPaperTask(retry = false, metadataOnly = false, selectedPages = null) {
  if (active) return;
  if (selectedPages && (!retry || metadataOnly || state.saved.size || !['doc', 'docx'].includes(state.document?.format) || selectedPages.some(p => !Number.isInteger(p) || p < 1 || p > state.document.pages.length))) return;
  const controller = new AbortController(); active = controller;
  patch({ busy: true, error: '' });
  try {
    const n = native(), settings = { ...store.get().settings };
    if (!n?.pickPaper) throw Error('请安装新版 Android 应用使用试卷导入');
    if (!settings.endpoint || !settings.model || n.hasKey() !== 'yes') throw Error('请先在设置中填写接口、API Key 和模型');
    apiURLs(settings.endpoint);
    setStatus(retry ? '正在重试未完成页面…' : '请选择 PDF 或 Word 试卷…');
    const doc = retry ? state.document : await prepareWordMedia(await choose(controller.signal), { signal: controller.signal, onProgress: setStatus });
    if (controller.signal.aborted) throw abortPaper();
    validatePaperDocument(doc);
    if (!retry) patch({ ...empty(), busy: true, document: doc });
    if ((!retry || metadataOnly || state.metadataStatus !== 'done') && !state.saved.size) {
      setStatus('正在根据文件名和首页标题识别试卷来源…');
      patch({ metadataStatus: 'running', metadataError: '' });
      try {
        const inferred = await recognizePaperMetadata({ settings, document: doc, signal: controller.signal,
          request: importAIRequest({ mode: '整卷导入', format: doc.format || 'pdf', page: 1 }) });
        patch({ metadata: mergePaperMetadata(state.metadata, inferred, state.metadataEdited), metadataStatus: 'done', metadataEvidence: inferred.evidence, metadataWarning: inferred.warning });
      } catch (e) {
        patch({ metadataStatus: controller.signal.aborted ? 'cancelled' : 'error', metadataError: controller.signal.aborted ? '' : e.message });
        if (controller.signal.aborted) throw abortPaper();
      }
    }
    if (controller.signal.aborted) throw abortPaper();
    const pages = metadataOnly ? [] : selectedPages || doc.pages.map((_, i) => i + 1).filter(p => !retry || state.rows[p]?.status !== 'done');
    if (selectedPages) patch({ excluded: new Set([...state.excluded].filter(key => !selectedPages.some(p => key.startsWith(`${p}-`)))) });
    setStatus('正在识别，每次最多处理 2 页；可切换页面或返回手机主屏幕，返回此页查看进度。');
    await runPaperPages({ pages, signal: controller.signal,
      run: async page => {
        const result = await recognizeVerifiedPaperPage({ settings, document: doc, page, signal: controller.signal,
        getPriorVerifiedQuestions: () => Object.entries(state.rows).filter(([start]) => +start < page).flatMap(([start, row]) =>
          (row.result?.questions || row.draft?.checked || []).map(q => ({ page: +start, q }))),
        resumeDraft: state.rows[page]?.draft, onDraft: draft => updateRow(page, { draft }),
        request: importAIRequest({ mode: '整卷导入', format: doc.format || 'pdf', page }),
        onProgress: p => { if (!controller.signal.aborted) updateRow(page, { label: p.stage }); } });
        updateRow(page, { label: '正在裁切单题原图' });
        const questions = await preparePaperCrops({ document: doc, questions: result.questions, signal: controller.signal, saveImage: data => native().storeCropped(data) });
        return { ...result, questions };
      },
      update: (page, value) => updateRow(page, value.status === 'done' ? { ...value, draft: undefined } : value),
    });
    setStatus(controller.signal.aborted ? '已取消，已完成页面的结果已保留；请继续识别全部页面后存入暂存区，以免遗漏答案。' : '本轮识别结束，请检查各页结果与提醒，再勾选存入暂存区。');
  } catch (e) {
    patch({ status: e.name === 'AbortError' ? '已取消' : '未完成导入', error: e.name === 'AbortError' ? '' : e.message });
  } finally {
    active = null;
    patch({ busy: false });
  }
}
export const cancelPaperTask = () => active?.abort();
export const retryPaperMetadata = () => startPaperTask(true, true);
export const rereadPaperPage = page => startPaperTask(true, false, [page]);
export function editPaperMetadata(key, value) {
  if (state.checkingDuplicates || !state.document || state.saved.size || !paperMetadataFields.includes(key)) return;
  patch({ metadata: { ...state.metadata, [key]: value }, metadataEdited: new Set([...state.metadataEdited, key]) });
}
export function clearPaperTask() { if (!active) patch(empty()); }
export function selectPaperQuestion(key, checked) {
  if (state.busy || state.saved.has(key)) return;
  const excluded = new Set(state.excluded);
  checked ? excluded.delete(key) : excluded.add(key);
  patch({ excluded });
}
export function updatePaperCrop(key, page, path, bounds, index) {
  if (state.busy || state.saved.has(key) || !isPDFPaper(state.document)) return;
  const candidate = paperCandidates(state).find(c => c.key === key);
  if (!candidate || page < candidate.page || page > candidate.q.endPage) return;
  if (index === undefined && candidate.q.paperCrops?.length >= 8) throw Error('每题最多保留 8 个原图片段');
  validateQuestionRegions([{ page, bounds }], page, page);
  const row = state.rows[candidate.page];
  const questions = row.result.questions.map((q, i) => {
    if (`${candidate.page}-${i}` !== key) return q;
    const crops = [...(q.paperCrops || [])];
    const value = { page, bounds: [...bounds], path, source: state.document.pages[page - 1] };
    if (index === undefined) crops.push(value); else crops[index] = value;
    crops.sort((a, b) => a.page - b.page);
    return { ...q, paperCrops: crops, questionRegions: crops.map(({ page, bounds }) => ({ page, bounds })), cropError: '', fidelity: { status: 'manual', reason: '用户调整裁图' } };
  });
  updateRow(candidate.page, { result: { ...row.result, questions } });
  setError('');
}
export function removePaperCrop(key, index) {
  if (state.busy || state.saved.has(key)) return;
  const candidate = paperCandidates(state).find(c => c.key === key);
  if (!candidate) return;
  const row = state.rows[candidate.page];
  const questions = row.result.questions.map((q, i) => {
    if (`${candidate.page}-${i}` !== key) return q;
    const crops = (q.paperCrops || []).filter((_, n) => n !== index);
    return { ...q, paperCrops: crops, questionRegions: crops.map(({ page, bounds }) => ({ page, bounds })), cropError: '', fidelity: { status: 'manual', reason: '用户调整裁图' } };
  });
  updateRow(candidate.page, { result: { ...row.result, questions } });
}
export async function savePaperQuestions() {
  if (state.busy) return;
  if (!paperComplete(state)) { setError('请先完成全部页面识别，再将题目与匹配答案一起存入暂存区。'); return; }
  const { document, excluded, saved, metadata } = state;
  const sourceFields = Object.fromEntries(paperMetadataFields.map(key => [key, metadata[key].trim()]));
  const selected = paperCandidates(state).filter(c => !excluded.has(c.key) && !saved.has(c.key));
  const controller = new AbortController(); active = controller;
  patch({ busy: true, checkingDuplicates: true, error: '' });
  try {
    if (isPDFPaper(document)) {
      for (const c of selected) {
        const problem = paperCropProblem(c.q, c.page);
        if (problem) throw Error(`第 ${c.q.number} 题：${problem}`);
      }
      assertSeparateQuestionRegions(paperCandidates(state).map(c => c.q));
    }
    const questions = selected.map(c => {
      const q = photoQuestion(blankQuestion(), { value: c.q, attempts: 1, model: c.model }, paperImages(document, c.page, c.q.endPage)[0]);
      q.images = isPDFPaper(document) ? c.q.paperCrops.map(crop => crop.path) : [];
      if (!isPDFPaper(document)) q.sourceContextImages = paperImages(document, c.page, c.q.endPage);
      Object.assign(q, { source: document.name, sourcePath: document.path, sourceFile: document.name, sourceId: document.id, ...(['doc', 'docx'].includes(document.format) ? { sourceSegment: c.page } : { page: c.page }), number: c.q.number, version: 1, updated: new Date().toISOString(), note: 'AI 试卷导入，待人工确认入库。' + (c.q.uncertainty || ''), paperImport: { candidateKey: c.key, uncertainty: c.q.uncertainty || '', format: document.format || 'pdf', page: c.page, endPage: c.q.endPage, answerPages: c.answerPages, section: c.q.section || '', model: c.model, ...(isPDFPaper(document) ? { questionRegions: c.q.paperCrops.map(({ page, bounds }) => ({ page, bounds })), fidelity: c.q.fidelity } : {}) } });
      delete q.photoImport;
      Object.assign(q, { kind: paperQuestionKind(sourceFields.exam), year: sourceFields.year, region: sourceFields.region, exam: sourceFields.exam || '其他', source: sourceFields.title || document.name });
      Object.assign(q.paperImport, { metadata: sourceFields, metadataEvidence: state.metadataEvidence, metadataWarning: state.metadataWarning });
      C.validate(q); return q;
    });
    if (!questions.length) return;
    const checked = await reviewImportDuplicates(questions, { signal: controller.signal, onProgress: setStatus });
    if (!checked) { setStatus('已返回检查，未入库。'); return; }
    const accepted = new Set(checked.questions.map(q => q.id));
    const importedKeys = selected.filter((c, i) => accepted.has(questions[i].id)).map(c => c.key);
    const skippedKeys = selected.filter((c, i) => checked.skipped.includes(questions[i].id)).map(c => c.key);
    if (!checked.questions.length || stageImportedQuestions(checked.questions, { ...sourceFields, id: document.id, name: document.name, path: document.path, folder: '我的导入', status: '待拆题校对' })) {
      patch({ saved: new Set([...saved, ...importedKeys]), excluded: new Set([...excluded, ...skippedKeys]), error: '' });
      setStatus(`已暂存 ${checked.questions.length} 道题，跳过 ${skippedKeys.length} 道相似题；请到暂存区检查并确认入库。`);
      notify(`已暂存 ${checked.questions.length} 道题，跳过 ${skippedKeys.length} 道相似题`);
    } else setError('保存失败，识别结果已保留，请重试。');
  } catch (e) {
    setError(e.name === 'AbortError' ? '' : e.message);
    setStatus(e.name === 'AbortError' ? '已取消查重，识别结果已保留，未入库。' : '未入库，识别结果已保留，请重试。');
  } finally { active = null; patch({ busy: false, checkingDuplicates: false }); }
}
