import { DisclosureSummary } from "./DisclosureSummary";
import React, { useSyncExternalStore, useState, useEffect } from 'react';
import { Button, Checkbox, Input, Select } from '@douyinfe/semi-ui';
import { editPaperMetadata, retryPaperMetadata, rereadPaperPage } from './paperTask';
import { native, store, C, getAutoReviewStatus, retryAutoReview } from './store';
import { collectPaperResults, paperComplete } from './paperAnswers';
import { paperImages } from './paperImport';
import { getPaperTask, subscribePaperTask, startPaperTask, cancelPaperTask, clearPaperTask, selectPaperQuestion, savePaperQuestions, updatePaperCrop, removePaperCrop } from './paperTask';
import { MathText } from './MathText';
import { ImageCrop } from './ImageCrop';
import { isPDFPaper, paperCropProblem } from './paperCrops';

export function PaperEntry() {
  const [crop, setCrop] = useState(null);
  const data = useSyncExternalStore(store.subscribe, store.get);
  const [, tick] = useState(0);
  useEffect(() => { const changed = () => tick(v => v + 1); window.addEventListener('auto-review-status', changed); return () => window.removeEventListener('auto-review-status', changed); }, []);
  const task = useSyncExternalStore(subscribePaperTask, getPaperTask);
  const { document, rows, busy, status, error, excluded, saved } = task;
  const unit = ['doc', 'docx'].includes(document?.format) ? '段' : '页';
  const { candidates, answers } = collectPaperResults(task);
  const complete = paperComplete(task);
  const selected = candidates.filter(c => !excluded.has(c.key) && !saved.has(c.key));
  return <section className="photo-entry paper-entry" aria-label="整卷导入">
    {task.draftWarning && <p role="alert" className="photo-entry-error">{task.draftWarning}</p>}
    <p className="import-description">支持 PDF 和 Word（.doc / .docx），文件最大 30 MiB。PDF 最多 40 页，Word 按内容分段处理，最多 40 段。旧版 Word 的公式预览会自动转为题图供模型识别。</p>
    <div className="photo-entry-actions">
      <Button theme="solid" disabled={busy || (!!document && candidates.some(c => !saved.has(c.key)))} onClick={() => startPaperTask(false)}>选择 PDF / Word 试卷</Button>
      {document && <Button disabled={busy || document.pages.every((_,i) => rows[i+1]?.status === 'done')} onClick={() => startPaperTask(true)}>重试未完成页面</Button>}
      {busy && <Button type="danger" onClick={cancelPaperTask}>取消导入</Button>}
      {!busy && document && <Button onClick={clearPaperTask}>清空本轮结果</Button>}
    </div>
    <p role="status" aria-live="polite">{status}</p>
    {error && <p role="alert" className="photo-entry-error">{error}</p>}
    {document && <>
      <h4>{document.name} · {Object.values(rows).filter(r => r.status === 'done').length}/{document.pages.length} {unit}完成</h4>
      <section className="paper-metadata" aria-label="试卷来源信息">
        <h4>试卷来源信息</h4>
        <p className="import-description">{task.metadataStatus === 'running' ? '正在读取文件名和首页标题；手动填写的字段会优先保留。' : '以下信息将应用到本卷所有暂存题目。请核对自动识别结果，未识别的字段可手动补充。'}</p>
        <div className="form-grid">
          { [['title', '试卷名 / 来源', 300], ['year', '年份', 4], ['region', '地区 / 区县', 80]].map(([key, label, max]) => <label key={key}>{label}<Input aria-label={label} value={task.metadata[key]} maxLength={max} disabled={task.checkingDuplicates || saved.size > 0} placeholder="未识别，可手动填写" onChange={value => editPaperMetadata(key, value)}/></label>) }
          <label>考试<Select aria-label="考试" value={task.metadata.exam} disabled={task.checkingDuplicates || saved.size > 0} style={{ width: '100%' }} optionList={['', '一模', '二模', '高考', '其他'].map(value => ({ value, label: value || '未识别' }))} onChange={value => editPaperMetadata('exam', value)}/></label>
        </div>
        {task.metadataEvidence && <p className="import-description">识别依据：{task.metadataEvidence}</p>}
        {task.metadataWarning && <p className="photo-entry-error">来源需核对：{task.metadataWarning}</p>}
        {task.metadataError && <p className="photo-entry-error">来源自动识别失败：{task.metadataError}。可手动填写或重试，不影响题目识别。</p>}
        {task.metadataStatus === 'done' && ['year', 'region', 'exam'].some(key => !task.metadata[key]) && <p className="import-description">部分来源信息未识别，请按原卷补充。</p>}
        <Button disabled={busy || saved.size > 0} onClick={retryPaperMetadata}>重新识别来源</Button>
        {saved.size > 0 && <p className="import-description">本卷已有题目暂存，来源信息已固定；后续修改请到暂存区中编辑。</p>}
      </section>
      <p className="import-description">切换页面或返回手机主屏幕后会继续处理，返回此页可查看进度和结果；点击“取消导入”才会停止。试卷草稿会保存在本机，应用重启后可继续识别未完成页面。题干跨越两个处理单元以上、图文模糊或答案题号不明等情况需人工核对。</p>
      <ol className="paper-pages">{document.pages.map((path,i) => {
        const row = rows[i+1];
        const pageAnswers = answers.filter(a => a.page === i + 1);
        const matched = pageAnswers.filter(a => a.status === 'matched').length;
        return <li key={i}>第 {i+1} {unit}：{row?.status === 'done' ? `完成，${row.result.questions.length} 题${pageAnswers.length ? `，${pageAnswers.length} 条答案（已回填 ${matched} 条）` : ''}` : row?.status === 'running' ? busy ? row.label || '识别中' : '已取消' : row?.error || '待识别'}
          {pageAnswers.filter(a => a.status !== 'matched' || a.uncertainty).map(a => <details key={a.key} className={complete ? 'photo-entry-error' : 'muted'}>
            <DisclosureSummary>{complete ? '需核对' : '待匹配'}：第 {a.number} 题 · {a.message || a.uncertainty}</DisclosureSummary>
            {a.uncertainty && a.message && <p>{a.uncertainty}</p>}
            <p>答案</p><MathText text={a.answer || '原文未提供'}/><p>解析</p><MathText text={a.analysis || '原文未提供'}/>
          </details>)}
          {row?.result?.warning && <p className="photo-entry-error">需核对：{row.result.warning}</p>}
          {['doc', 'docx'].includes(document.format) && row?.status === 'done' && saved.size === 0 && <Button disabled={busy} onClick={() => rereadPaperPage(i + 1)}>重新识别第 {i + 1} {unit}</Button>}
        </li>;
      })}</ol>
      {candidates.length > 0 && <>
        {!complete && <p className="import-description">请先完成全部页面识别，以便将后续答案与题目一起暂存。</p>}
        <div className="photo-entry-actions"><Button disabled={busy || !complete || !selected.length} onClick={savePaperQuestions}>将选中的 {selected.length} 道题存入暂存区</Button></div>
        {saved.size > 0 && <section aria-label="本卷答案核验进度">
          <h4>答案核验进度</h4>
          {[...data.questions, ...data.stagedQuestions].filter(q => !q.deleted && q.sourceId === document.id && q.paperImport && saved.has(q.paperImport.candidateKey)).map(q => {
            const job = getAutoReviewStatus(q);
            return <p key={q.id}>第 {q.number} 题：{['pending', 'running'].includes(job?.status) ? '正在核验答案…' : job?.status === 'error' ? '核验未完成：' + job.error : {passed: '已通过', issue: '存疑', error: '有错误', pending: '未核验'}[C.reviewStatus(q)]}
              {job?.status === 'error' && <Button onClick={() => retryAutoReview(q.id)}>重试第 {q.number} 题核验</Button>}
            </p>;
          })}
        </section>}
        <div className="paper-question-list">{candidates.map(c => <details key={c.key} className={`paper-question${C.specialNumber(c.q) ? " is-special-number" : ""}`}>
          <DisclosureSummary>
            <span className="paper-question-meta">
              {c.q.number && <span className="paper-question-number">第 {c.q.number} 题</span>}
              <span>第 {c.page} {unit}</span>
              {saved.has(c.key) && <span className="paper-question-saved">{data.stagedQuestions.some(q => q.sourceId === document.id && q.paperImport?.candidateKey === c.key) ? "已暂存" : data.questions.some(q => q.sourceId === document.id && q.paperImport?.candidateKey === c.key) ? "已入库" : "已处理"}</span>}
            </span>
            <span className="paper-question-title">{c.q.title || c.q.stem.slice(0,35)}</span>
          </DisclosureSummary>
          <div className="paper-question-content">
          <Checkbox disabled={busy || saved.has(c.key)} checked={!excluded.has(c.key)} onChange={e => selectPaperQuestion(c.key, e.target.checked)}>选择此题暂存</Checkbox>
          <MathText text={c.q.stem}/><p>答案</p><MathText text={c.q.answer || '原文未提供'}/>{c.q.analysis && <><p>解析</p><MathText text={c.q.analysis}/></>}
          {c.answerPages.length > 0 && <p className="import-description">答案与解析已从第 {c.answerPages.join('、')} {unit}回填。</p>}
          {c.q.uncertainty && <p className="photo-entry-error">{c.q.uncertainty}</p>}
          {isPDFPaper(document) && <div className="paper-crops">
            <p>本题原图</p>
            {paperCropProblem(c.q, c.page) && <p className="photo-entry-error">{paperCropProblem(c.q, c.page)}</p>}
            {(c.q.paperCrops || []).map((item, index) => <div key={item.path}>
              <img src={item.path} alt={`第 ${c.q.number} 题原图 · 第 ${item.page} 页`} loading="lazy" style={{ width: '100%' }}/>
              <Button disabled={busy || saved.has(c.key)} onClick={() => setCrop({ key: c.key, page: item.page, path: item.source, bounds: item.bounds, index })}>调整第 {item.page} 页裁切范围</Button>
              <Button disabled={busy || saved.has(c.key)} onClick={() => removePaperCrop(c.key, index)}>移除此片段</Button>
            </div>)}
            {Array.from({ length: c.q.endPage - c.page + 1 }, (_, i) => c.page + i).map(page => <Button key={page} disabled={busy || saved.has(c.key)} onClick={() => setCrop({ key: c.key, page, path: document.pages[page - 1] })}>{c.q.paperCrops?.some(item => item.page === page) ? `补充第 ${page} 页片段` : `框选第 ${page} 页题目`}</Button>)}
          </div>}
          <details><DisclosureSummary>查看原内容（含图形）</DisclosureSummary>{['doc', 'docx'].includes(document.format) && <Button onClick={() => native()?.openSource(document.path, document.name)}>打开 Word 原件核对</Button>}{[...new Set([...paperImages(document,c.page,c.q.endPage), ...c.answerPages.flatMap(page => paperImages(document,page,page))])].map(path => <img key={path} src={path} alt="试卷原页" loading="lazy" style={{width:'100%'}}/>)}</details>
          </div>
        </details>)}</div>
      </>}
    </>}
    {crop && <ImageCrop key={`${crop.key}-${crop.page}-${crop.index}`} path={crop.path} initialBounds={crop.bounds} onCancel={() => setCrop(null)} onSave={(path, bounds) => { updatePaperCrop(crop.key, crop.page, path, bounds, crop.index); setCrop(null); }}/>}
  </section>;
}
