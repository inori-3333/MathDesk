import { DisclosureSummary } from "./DisclosureSummary";
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Banner, Button, Card, Input, Space, TextArea } from '@douyinfe/semi-ui';
import { C, store, native, notify, log, acquireVariantJob, releaseVariantJob } from './store';
import { apiURLs } from './api';
import { AIProgress } from './AIProgress';
import { MathText, QuestionText } from './MathText';
import { MathInput } from './MathInput';
import { stageLabels } from './streamPreview';
import { variantModes, variantImages, generateVariant, verifyVariant, assertVariantTarget, applyVariant } from './variants';

export function VariantEditor({ id, close, replaceInBasket = true }) {
  const state = useSyncExternalStore(store.subscribe, store.get);
  const [original] = useState(() => C.snapshot(state.questions.find(q => q.id === id) || null));
  const [mode, setMode] = useState('data'), [instruction, setInstruction] = useState('');
  const [candidate, setCandidate] = useState(null), [model, setModel] = useState('');
  const [verification, setVerification] = useState(null), [progress, setProgress] = useState(null);
  const [editing, setEditing] = useState(false), [error, setError] = useState('');
  const active = useRef(null), mounted = useRef(true);
  const busy = !!progress?.busy;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; if (active.current) { active.current.controller.abort(); releaseVariantJob(active.current); } };
  }, []);
  if (!original) return <Banner type="warning" description="原题已不存在，请关闭窗口后重新选择。" />;
  let targetError = '', host = '', imageCount = 0;
  try { assertVariantTarget(state, original, replaceInBasket); } catch (e) { targetError = e.message; }
  try { host = new URL(apiURLs(state.settings.endpoint).chat).host; } catch { /* Configuration is checked before sending. */ }
  try { imageCount = variantImages(original, state.settings).length; } catch { /* A missing required image is reported before sending. */ }
  const invalidate = () => { setVerification(null); setProgress(null); setError(''); };
  const update = (key, value) => { setCandidate(q => ({ ...q, [key]: value })); invalidate(); };
  async function run(regenerate) {
    if (active.current) return;
    setError('');
    let task;
    try {
      assertVariantTarget(store.get(), original, replaceInBasket);
      const settings = { ...store.get().settings };
      if (!native()?.apiRequest) throw Error('AI 变式请在新版 Android 安装包中使用');
      if (!settings.endpoint || !settings.model || native().hasKey() !== 'yes') throw Error('请先在设置中填写接口、模型和 API Key');
      variantImages(original, settings);
      apiURLs(settings.endpoint);
      task = { controller: new AbortController() };
      acquireVariantJob(task); active.current = task;
      const startedAt = Date.now();
      setVerification(null); setEditing(false);
      if (regenerate) setCandidate(null);
      setProgress({ startedAt, updatedAt: startedAt, text: '', stage: 'preparing', busy: true });
      const labels = { generate: '1/3 生成变式', solve: regenerate ? '2/3 独立求解' : '1/2 独立求解', check: regenerate ? '3/3 对照复核' : '2/2 对照复核' };
      const options = {
        original, mode, instruction, settings, signal: task.controller.signal,
        onProgress: event => {
          if (!mounted.current || active.current !== task) return;
          setProgress(p => ({ ...p, ...event, label: labels[event.phase] + ' · ' + (stageLabels[event.stage] || '正在处理'),
            text: typeof event.text === 'string' ? event.text : (p?.text || '') + (event.delta || ''), updatedAt: Date.now(), busy: true }));
        },
        onUsage: usage => { store.change(s => s.usage.push({ ...usage, at: new Date().toISOString(), mode: 'AI 变式' })); },
      };
      let next = candidate;
      if (regenerate) {
        const result = await generateVariant(options);
        next = result.candidate;
        if (!mounted.current) return;
        setCandidate(next); setModel(result.model);
      }
      const result = await verifyVariant({ ...options, candidate: next });
      if (!mounted.current || task.controller.signal.aborted) return;
      setVerification(result);
      setProgress(p => ({ ...p, busy: false, stage: 'done', endedAt: Date.now(), label: result.passed ? '复核完成，等待你核对采用' : '复核发现问题，请修改或重新生成' }));
    } catch (e) {
      if (!mounted.current) return;
      if (task && active.current === task) setProgress(p => ({ ...p, busy: false, stage: e.name === 'AbortError' ? 'cancelled' : 'error',
        label: e.name === 'AbortError' ? '已停止，未替换题目' : '本次处理未完成', error: e.name === 'AbortError' ? '' : e.message, endedAt: Date.now() }));
      else setError(e.message);
    } finally {
      if (task) releaseVariantJob(task);
      if (active.current === task) active.current = null;
    }
  }
  const adopt = () => {
    if (busy) return;
    const saved = store.change(s => {
      const q = applyVariant(s, { original, candidate, verification, mode, instruction, model, replaceInBasket }, C.uid());
      C.validate(q); log(s, replaceInBasket ? '采用 AI 变式并替换组卷题目' : '采用 AI 变式并保存为新题', q);
    });
    if (saved) { notify(replaceInBasket ? '变式已保存并替换，原题仍保留在题库' : '变式已保存为新题，原题仍保留在题库'); close(); }
    else setError(`${replaceInBasket ? '未保存或替换题目' : '未保存题目'}。请处理提示的问题后重试采用，无需重新生成。`);
  };
  return <section className="variant-editor" aria-label="AI 变式题">
    <p className="muted">保留原题考法，生成新的题目、答案与解析。{replaceInBasket ? '采用后保存为新题，并替换组卷中的这一题。' : '采用后保存为新题，原题保留在题库。'}</p>
    {targetError && <Banner type="warning" description={targetError} />}
    <details className="variant-original">
      <DisclosureSummary>原题 · {original.title}</DisclosureSummary>
      <QuestionText text={original.stem} />
      {[...new Set([...(original.images || []), ...(original.diagrams || []).map(d => d.path)])].map(path => <img key={path} src={path} alt="原题参考图" />)}
      <MathText text={'原题答案：' + (original.answer || '未录入')} />
    </details>
    <div className="variant-modes" role="group" aria-label="变式方式">
      {variantModes.map(item => <Button key={item.value} theme={mode === item.value ? 'solid' : 'light'} aria-pressed={mode === item.value} disabled={busy}
        onClick={() => { setMode(item.value); invalidate(); }}>{item.label}</Button>)}
    </div>
    <p className="muted">{variantModes.find(item => item.value === mode).description}</p>
    <label className="field"><span>补充要求（选填）</span><TextArea value={instruction} maxLength={2000} disabled={busy}
      placeholder="例如：答案为整数；把购物情景改成校园活动；保留第二问的分类讨论。"
      onChange={value => { setInstruction(value); invalidate(); }} autosize={{ minRows: 2, maxRows: 5 }} /></label>
    <p className="muted variant-service">{host ? `将向 ${host} 发送题目、已有解答、要求及 ${imageCount} 张参考图` : '请先配置 AI 接口'}；生成并复核共 3 次请求，仅重新复核为 2 次，可能产生费用。变式不沿用原图，图形关系须完整写入新题。</p>
    <Space wrap>
      <Button theme="solid" disabled={busy || !!targetError} onClick={() => run(true)}>{candidate ? '重新生成并复核' : '生成并复核'}</Button>
      {candidate && <Button disabled={busy || !!targetError} onClick={() => run(false)}>重新复核</Button>}
    </Space>
    {error && <p className="ai-progress-error" role="alert">{error}</p>}
    <AIProgress progress={progress} onCancel={() => active.current?.controller.abort()} />
    {candidate && <>
      <Card className="section-card variant-candidate" title="新题预览" headerExtraContent={<Button size="small" disabled={busy} onClick={() => setEditing(x => !x)}>{editing ? '收起编辑' : '修改变式'}</Button>}>
        {editing ? <>
          <label className="field"><span>变式标题</span><Input value={candidate.title} onChange={v => update('title', v)} /></label>
          <MathInput id="variant-stem" label="新题题干" value={candidate.stem} onChange={v => update('stem', v)} />
          <MathInput id="variant-answer" label="新题答案" value={candidate.answer} onChange={v => update('answer', v)} />
          <MathInput id="variant-analysis" label="新题解析" value={candidate.analysis} onChange={v => update('analysis', v)} />
          <label className="field"><span>待确认问题（解决后清空并重新复核）</span><TextArea value={candidate.uncertainty} onChange={v => update('uncertainty', v)} /></label>
        </> : <>
          <h3>{candidate.title}</h3><QuestionText text={candidate.stem} />
          <h4>新答案</h4><MathText text={candidate.answer} />
          <h4>新解析</h4><MathText text={candidate.analysis} />
        </>}
        <div className="variant-rationale"><h4>保留的考法</h4><MathText text={candidate.approach} /><h4>改动说明</h4><MathText text={candidate.changes} /></div>
        {candidate.uncertainty && <Banner type="warning" description={candidate.uncertainty} />}
      </Card>
      {verification && <Card className="section-card variant-verification" title={verification.passed ? 'AI 复核通过' : 'AI 复核未通过'}>
        <MathText text={verification.check.summary} />
        {verification.check.issues.map((issue, i) => <p key={i} className="ai-progress-error">{issue}</p>)}
        {[verification.solution.uncertainty, verification.check.uncertainty].filter(Boolean).map((text, i) => <p key={i} className="ai-progress-error">{text}</p>)}
        <details><DisclosureSummary>查看独立求解与约束检查</DisclosureSummary>
          <h4>独立答案</h4><MathText text={verification.solution.answer} />
          <h4>独立解析</h4><MathText text={verification.solution.solution} />
          <h4>约束检查</h4><MathText text={verification.solution.constraints} />
        </details>
      </Card>}
      <div className="variant-adopt">
        <p className="muted">AI 复核仍可能出错，请核对题干、答案及解析后采用。修改后需要重新复核。</p>
        <Button theme="solid" disabled={busy || !verification?.passed || !!targetError} onClick={adopt}>{replaceInBasket ? '确认采用并替换' : '确认采用并保存'}</Button>
      </div>
    </>}
    <p className="muted">关闭窗口会停止当前任务，未采用的结果不保存。</p>
  </section>;
}
