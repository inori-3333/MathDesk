import { allStoredQuestions } from './staging';
import React from 'react';
import { Checkbox, Modal } from '@douyinfe/semi-ui';
import { MathText } from './MathText';
import { checkDuplicates, duplicateFingerprint } from './duplicates';
import { store, native, importAIRequest } from './store';

function Question({ question }) {
  return <><MathText text={question.stem}/>{[...new Set([...(question.images || []), ...(question.diagrams || []).map(d => typeof d === 'string' ? d : d.path).filter(Boolean)])].map(path => <img key={path} src={path} alt="查重题图" loading="lazy" style={{ maxWidth: '100%' }}/>)}</>;
}
function review(rows, signal) {
  return new Promise((resolve, reject) => {
    const keep = new Set(); let dialog;
    const finish = value => { signal?.removeEventListener('abort', cancel); resolve(value); };
    const cancel = () => { dialog?.destroy(); signal?.removeEventListener('abort', cancel); reject(new DOMException('已取消', 'AbortError')); };
    dialog = Modal.confirm({
      title: '查重发现相似题目', width: 'min(680px, calc(100vw - 24px))',
      content: <div style={{ maxHeight: '60vh', overflowY: 'auto', overflowWrap: 'anywhere' }}>
        <p>以下题目默认跳过。请核对题意和图形；如需保留，勾选“仍然导入此题”。已有题目不会被修改。</p>
        {rows.map(({ question, matches }) => <section key={question.id} style={{ borderTop: '1px solid var(--semi-color-border)', padding: '12px 0' }}>
          <strong>待导入：{question.number ? `第 ${question.number} 题 · ` : ''}{question.title}</strong>
          <Question question={question}/>
          {matches.map(match => <details key={match.id} style={{ margin: '12px 0' }}>
            <summary>{match.status === 'duplicate' ? '疑似重复' : '需人工核对'} · {match.question.stagedAt ? "暂存区已有" : match.origin} · {match.question.title || '未命名题目'}</summary>
            <p>{match.reason}</p><p>{match.question.source || ''}</p><Question question={match.question}/>
          </details>)}
          <p>{matches[0].reason}</p>
          <Checkbox onChange={e => e.target.checked ? keep.add(question.id) : keep.delete(question.id)}>仍然导入此题</Checkbox>
        </section>)}
      </div>,
      okText: '按以上选择继续', cancelText: '返回检查',
      okButtonProps: { 'aria-label': '按以上选择继续' }, cancelButtonProps: { 'aria-label': '返回检查' }, maskClosable: false, closeOnEsc: false, closable: false,
      onOk: () => finish(keep), onCancel: () => finish(null),
    });
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
  });
}
export async function reviewImportDuplicates(questions, { signal, onProgress = () => {} } = {}) {
  const snapshot = store.get(), settings = { ...snapshot.settings };
  const ids = new Set(questions.map(q => q.id));
  const bank = () => allStoredQuestions(store.get()).filter(q => !ids.has(q.id));
  const fingerprint = duplicateFingerprint(bank());
  let stats;
  const aiRequest = importAIRequest({ mode: '导入语义查重' });
  const rows = await checkDuplicates({ questions, bank: bank(), settings, signal, onProgress, onStats: value => { stats = value; }, request: (...args) => {
    if (!native()?.apiRequest || !settings.endpoint || !settings.model || native().hasKey() !== 'yes') throw Error('存在需要 AI 复核的相似题，请先配置 AI 接口、模型和 API Key');
    return aiRequest(...args);
  } });
  const flagged = rows.filter(row => row.matches.length);
  const keep = flagged.length ? await review(flagged, signal) : new Set();
  if (keep === null) return null;
  if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
  if (fingerprint !== duplicateFingerprint(bank())) throw Error('查重期间题库或暂存区内容发生变化，请重新查重后入库');
  return { questions: rows.filter(row => !row.matches.length || keep.has(row.question.id)).map(row => ({ ...row.question, duplicateCheck: { at: new Date().toISOString(), strategy: 'local-candidates-v1', model: stats.aiRequests ? settings.model : '', stats, keptDespiteMatch: !!row.matches.length, matches: row.matches.map(({ id, status, reason, method }) => ({ id, status, reason, method })) } })), skipped: flagged.filter(row => !keep.has(row.question.id)).map(row => row.question.id) };
}
