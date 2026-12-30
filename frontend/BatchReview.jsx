import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Button, Modal, Radio, RadioGroup } from '@douyinfe/semi-ui';
import { C, store, getAutoReviewStatus, startBatchReview, retryBatchReview } from './store';
import { batchReviewCandidates, batchReviewProgress } from './batchReviewModel';

export function BatchReview({ filter }) {
  const data = useSyncExternalStore(store.subscribe, store.get);
  const [visible, setVisible] = useState(false), [scope, setScope] = useState('all'), [error, setError] = useState('');
  const [, tick] = useState(0);
  useEffect(() => { const update = () => tick(v => v + 1); window.addEventListener('auto-review-status', update); return () => window.removeEventListener('auto-review-status', update); }, []);
  const candidates = batchReviewCandidates(scope === 'all' ? data.questions : C.filter(data.questions, filter, data.settings), C.reviewStatus, getAutoReviewStatus);
  const progress = batchReviewProgress(data.questions, data.reviewBatch, C.reviewStatus, getAutoReviewStatus);
  const run = action => { setError(''); try { action(); } catch (e) { setError(e.message); } };
  return <>
    <Button theme="borderless" onClick={() => setVisible(true)}>批量核验{progress.active ? ` (${progress.active})` : ''}</Button>
    <Modal className="batch-review-modal" title="批量核验导入题目" visible={visible} onCancel={() => setVisible(false)} footer={null} width="min(560px, calc(100vw - 24px))">
      <p>一次核验以前整卷导入、仍为“未核验”的题目。每题单独调用 AI，自动更新为已通过、存疑或有错误。</p>
      <RadioGroup aria-label="批量核验范围" value={scope} onChange={e => setScope(e.target.value)} disabled={progress.active > 0}>
        <Radio value="all">全部导入题目</Radio><Radio value="filtered">当前筛选范围</Radio>
      </RadioGroup>
      <p>可核验 {candidates.length} 道。已核验、回收站和正在核验的题目会自动跳过。</p>
      <p className="muted">每次最多核验 2 道，可离开此页；重启后继续未完成任务。调用使用设置中的 AI 服务，会计入用量。</p>
      <Button theme="solid" disabled={!candidates.length || progress.active > 0} onClick={() => run(() => startBatchReview(candidates.map(q => q.id)))}>开始批量核验 ({candidates.length})</Button>
      {error && <p role="alert">{error}</p>}
      {progress.total > 0 && <section aria-label="批量核验进度" aria-live="polite">
        <h4>{progress.active ? '正在核验' : '本批次已结束'} · 共 {progress.total} 道</h4>
        <p>已完成 {progress.completed} · 核验中 {progress.running} · 排队 {progress.pending}</p>
        <p>已通过 {progress.passed} · 存疑 {progress.issue} · 有错误 {progress.error} · 失败 {progress.failed} · 跳过 {progress.skipped}</p>
        {progress.failed > 0 && <>
          <Button disabled={progress.active > 0} onClick={() => run(retryBatchReview)}>重试本批失败项 ({progress.failed})</Button>
          <ul className="batch-review-failures">{progress.failures.map(q => <li key={q.id}>{q.title || `第 ${q.number} 题`}：{getAutoReviewStatus(q)?.error}</li>)}</ul>
        </>}
      </section>}
    </Modal>
  </>;
}
