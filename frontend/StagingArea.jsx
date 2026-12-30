import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Button, Checkbox, Image } from '@douyinfe/semi-ui';
import { MathText } from './MathText';
import { DisclosureSummary } from './DisclosureSummary';
import { reviewImportDuplicates } from './DuplicateReview';
import { C, store, confirm, notify, nativeAction, confirmStagedQuestions, deleteStagedQuestions,
  getAutoTagStatus, getAutoReviewStatus, retryAutoTags, retryAutoReview } from './store';

export function StagingArea({ edit }) {
  const data = useSyncExternalStore(store.subscribe, store.get);
  const questions = data.stagedQuestions || [];
  const [selected, setSelected] = useState([]), [busy, setBusy] = useState(false), [status, setStatus] = useState('');
  const [, tick] = useState(0);
  useEffect(() => {
    const changed = () => tick(n => n + 1);
    window.addEventListener('auto-tags-status', changed); window.addEventListener('auto-review-status', changed);
    return () => { window.removeEventListener('auto-tags-status', changed); window.removeEventListener('auto-review-status', changed); };
  }, []);
  const chosen = questions.filter(q => selected.includes(q.id));
  const approve = async items => {
    if (busy || !items.length) return;
    setBusy(true); setStatus('');
    try {
      if (!(await confirm(`确认将 ${items.length} 道题加入题库？`, '请确认题干、原图、答案与解析已检查无误。确认后会移出暂存区，可用于组卷。AI 核验结果仅供参考。'))) return;
      const checked = await reviewImportDuplicates(items, { onProgress: setStatus });
      if (!checked) return;
      if (!checked.questions.length) { setStatus('已跳过相似题，题目仍保留在暂存区。'); return; }
      if (confirmStagedQuestions(checked.questions)) {
        const accepted = new Set(checked.questions.map(q => q.id));
        setSelected(ids => ids.filter(id => !accepted.has(id)));
        setStatus(`已确认入库 ${accepted.size} 道题${checked.skipped.length ? '；跳过的相似题仍保留在暂存区' : ''}。`);
        notify(`已确认入库 ${accepted.size} 道题`);
      } else setStatus('入库未完成，题目仍保留在暂存区，请重新检查后重试。');
    } catch (e) { setStatus('未入库：' + e.message); }
    finally { setBusy(false); }
  };
  const remove = async items => {
    if (busy || !items.length) return;
    setBusy(true);
    try {
      if (await confirm(`删除 ${items.length} 道暂存题目？`, '删除后无法从暂存区恢复。题库和已保存讲义不受影响。')) {
        if (deleteStagedQuestions(items.map(q => q.id))) setSelected(ids => ids.filter(id => !items.some(q => q.id === id)));
      }
    } finally { setBusy(false); }
  };
  return <section className="staging-area" aria-label="录入暂存区" aria-busy={busy}>
    <div className="staging-actions">
      <Checkbox disabled={busy || !questions.length} checked={!!questions.length && chosen.length === questions.length}
        indeterminate={chosen.length > 0 && chosen.length < questions.length}
        onChange={e => setSelected(e.target.checked ? questions.map(q => q.id) : [])}>全选暂存题目</Checkbox>
      <Button theme="solid" disabled={busy || !chosen.length} onClick={() => approve(chosen)}>确认选中 {chosen.length} 道题入库</Button>
      <Button type="danger" disabled={busy || !chosen.length} onClick={() => remove(chosen)}>删除选中</Button>
    </div>
    {status && <p role="status">{status}</p>}
    {!questions.length && <p className="staging-empty">暂无待确认题目。</p>}
    {questions.map(q => {
      const tags = getAutoTagStatus(q), review = getAutoReviewStatus(q);
      return <article className="staging-question" key={q.id}>
        <Checkbox disabled={busy} checked={selected.includes(q.id)} onChange={e => setSelected(ids => e.target.checked ? [...ids, q.id] : ids.filter(id => id !== q.id))}>选择：{q.title}</Checkbox>
        <p className="muted">{q.source}{q.number ? ` · 第 ${q.number} 题` : ''} · 待确认入库</p>
        <details>
          <DisclosureSummary>检查题目内容</DisclosureSummary>
          <MathText text={q.stem}/>
          {[...new Set([...(q.images || []), ...(q.diagrams || []).map(d => d.path)])].map(path => <Image key={path} src={path} width="100%" alt="暂存题目原图或配图"/>)}
          {!!q.sourceContextImages?.length && <details><DisclosureSummary>查看原文参考图片</DisclosureSummary>{q.sourceContextImages.map(path => <Image key={path} src={path} width="100%" alt="原文参考图片"/>)}</details>}
          <h4>答案</h4><MathText text={q.answer || '原文未提供'}/>
          <h4>原解析</h4><MathText text={q.analysis || '原文未提供'}/>
          {q.confirmedAnalysis && <><h4>核验解析</h4><MathText text={q.confirmedAnalysis}/></>}
          {q.review?.issue && <p>核验说明：{q.review.issue}</p>}
          {q.paperImport?.uncertainty && <p className="photo-entry-error">待核对：{q.paperImport.uncertainty}</p>}
          {q.note && <p className="muted">{q.note}</p>}
          <p>知识点：{q.tags.join('、') || '未标注'}</p>
          {q.sourcePath && <Button onClick={() => nativeAction('openSource', q.sourcePath, q.sourceFile || '原件')}>打开原卷核对</Button>}
        </details>
        {['pending', 'running'].includes(tags?.status) && <p className="muted">正在标注知识点…</p>}
        {tags?.status === 'error' && <p>知识点标注未完成：{tags.error} <Button disabled={busy} onClick={() => retryAutoTags(q.id)}>重试标注</Button></p>}
        {q.paperImport && <p>答案核验：{['pending', 'running'].includes(review?.status) ? '正在核验…' : review?.status === 'error' ? review.error : {passed: '已通过', issue: '存疑', error: '有错误', pending: '待核验'}[C.reviewStatus(q)]}
          {!['pending', 'running'].includes(review?.status) && <Button disabled={busy} onClick={() => retryAutoReview(q.id)}>重新核验</Button>}
        </p>}
        <div className="staging-actions">
          <Button disabled={busy} onClick={() => edit(q)}>编辑暂存题目</Button>
          <Button theme="solid" disabled={busy} onClick={() => approve([q])}>确认此题入库</Button>
          <Button type="danger" disabled={busy} onClick={() => remove([q])}>删除暂存题目</Button>
        </div>
      </article>;
    })}
  </section>;
}
