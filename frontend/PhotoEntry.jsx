import { reviewImportDuplicates } from './DuplicateReview';
import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@douyinfe/semi-ui';
import { apiURLs } from './api';
import { C, confirm, native, store, importAIRequest } from './store';
import { photoQuestion, recognizePhoto } from './photoImport';
import { AIProgress } from './AIProgress';
import { extractPhotoDiagrams } from './diagrams';

const cancelled = () => new DOMException('已取消', 'AbortError');
export function PhotoEntry({ draft, setDraft, onSave, onBusy }) {
  const [status, setStatus] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null), [saveCandidate, setSaveCandidate] = useState(null);
  const active = useRef(null), picker = useRef(null), mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const receive = raw => {
      const r = JSON.parse(raw), pending = picker.current;
      if (!pending || pending.id !== r.id) return;
      picker.current = null;
      r.cancelled ? pending.reject(cancelled()) : r.error ? pending.reject(Error(r.error)) : pending.resolve(r.path);
    };
    window.nativePhoto = receive;
    return () => {
      mounted.current = false;
      active.current?.abort();
      if (window.nativePhoto === receive) delete window.nativePhoto;
    };
  }, []);
  const choose = (camera, signal) => new Promise((resolve, reject) => {
    const id = 'photo-' + C.uid();
    const abort = () => {
      if (picker.current?.id === id) picker.current = null;
      reject(cancelled());
    };
    const done = fn => value => { signal.removeEventListener('abort', abort); fn(value); };
    picker.current = { id, resolve: done(resolve), reject: done(reject) };
    signal.addEventListener('abort', abort, { once: true });
    try { native().pickQuestionImage(id, camera); }
    catch (e) { picker.current = null; done(reject)(e); }
  });
  const start = async (camera, existing) => {
    if (active.current) return;
    const controller = new AbortController(); active.current = controller;
    setError(''); setProgress(null); setSaveCandidate(null);
    try {
      const n = native(), settings = { ...store.get().settings };
      if (!n?.apiRequest || !n?.pickQuestionImage) throw Error('请安装新版 Android 应用使用拍照识题');
      if (!settings.endpoint || !settings.model || n.hasKey() !== 'yes') throw Error('请先在设置中填写接口、API Key 和模型');
      apiURLs(settings.endpoint);
      if (!settings.vision || settings.visionStatus !== 'supported') throw Error('请先在设置中测试连接并通过模型识图测试');
      if (draft.stem.trim() && !(await confirm('替换当前草稿？', '识图结果将替换当前草稿的题干、答案、解析和分类，并在校验通过后保存到暂存区。'))) return;
      if (controller.signal.aborted) return;
      setBusy(true); onBusy(true);
      setStatus(existing ? '正在读取题图…' : camera ? '请拍摄一道完整的题目…' : '请选择一道题的图片…');
      const path = existing || await choose(camera, controller.signal);
      if (controller.signal.aborted) throw cancelled();
      if (!/^(local|questions)\/[A-Za-z0-9][A-Za-z0-9_.-]*\.(jpg|png)$/.test(path)) throw Error('未收到有效题图，请重新选择');
      setDraft(q => ({ ...q, images: [...new Set([...q.images, path])] }));
      setStatus('');
      setProgress({ busy: true, stage: 'preparing', text: '', startedAt: Date.now(), updatedAt: Date.now() });
      const image = n.dataImage(path);
      const result = await recognizePhoto({
        settings, image, signal: controller.signal, request: importAIRequest({ mode: '图片导入' }),
        onProgress: ({ attempt, stage, error: problem, delta, text, label }) => {
          if (controller.signal.aborted || !mounted.current) return;
          setProgress(p => ({ ...p, attempt, stage, updatedAt: Date.now(),
            text: text ?? (['recognize', 'repair'].includes(stage) ? '' : (p?.text || '') + (delta || '')),
            label: label || (stage === 'repair' ? `正在进行第 ${attempt - 1} 次自动修正…` : stage === 'invalid' ? `第 ${attempt} 次返回未通过校验，将自动修正…` : ''),
          }));
          setError(problem || '');
        },
      });
      if (controller.signal.aborted) throw cancelled();
      // Preserve transcribed content even if decoding or saving the crop fails.
      let candidate = photoQuestion(draft, result, path);
      setDraft(candidate);
      setProgress(p => ({ ...p, stage: 'preparing', label: '正在提取题目配图…' }));
      try {
        const diagrams = await extractPhotoDiagrams({ image, source: path, regions: result.value.diagramRegions,
          signal: controller.signal, saveImage: data => n.storeCropped(data) });
        candidate = { ...candidate, diagrams };
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        throw Error('文字已识别，配图提取失败：' + e.message + '。结果和原图已保留，请转为手动编辑提取配图后保存');
      }
      if (controller.signal.aborted) throw cancelled();
      setProgress(p => ({ ...p, stage: 'saving', label: '' }));
      setDraft(candidate);
      const checked = await reviewImportDuplicates([candidate], { signal: controller.signal,
        onProgress: label => setProgress(p => ({ ...p, stage: 'preparing', label })) });
      if (!checked || !checked.questions.length) {
        setProgress(null); setStatus(checked ? '已跳过相似题，未入库。识别结果已保留。' : '已返回检查，识别结果已保留，未入库。'); return;
      }
      if (!onSave(checked.questions[0])) { setSaveCandidate(checked.questions[0]); throw Error('识别已完成，但保存失败。请点击重试保存，无需重新识别'); }
      setSaveCandidate(null);
    } catch (e) {
      if (mounted.current) {
        setProgress(p => p ? { ...p, busy: false, endedAt: Date.now(), stage: e.name === 'AbortError' ? 'cancelled' : 'error', label: '' } : null);
        setStatus(e.name === 'AbortError' ? '已取消，未自动录入题目。' : '未自动录入题目。');
        setError(e.name === 'AbortError' ? '' : e.message);
      }
    } finally {
      if (active.current === controller) active.current = null;
      if (mounted.current) { setBusy(false); onBusy(false); }
    }
  };
  let host = '';
  try { host = new URL(store.get().settings.endpoint).host; } catch {}
  return <section className="photo-entry" aria-label="照片识题">
    <p className="import-description">题图与查重所需的题库题目将发送到{host ? `你设置的 ${host}` : '你设置的 AI 服务'}，自动修正可能产生多次请求费用，可随时取消。支持相机和相册，图片最大 30 MiB。</p>
    <div className="photo-entry-actions">
      <Button theme="solid" disabled={busy} onClick={() => start(true)}>拍照录入</Button>
      <Button disabled={busy} onClick={() => start(false)}>从相册识题</Button>
      {!!draft.images.length && <Button disabled={busy} onClick={() => start(false, draft.images[draft.images.length - 1])}>识别已有题图</Button>}
      {saveCandidate && <Button theme="solid" disabled={busy} onClick={() => {
        if (onSave(saveCandidate)) { setSaveCandidate(null); setError(''); }
      }}>重试保存</Button>}
      {busy && <Button type="danger" onClick={() => active.current?.abort()}>取消识别</Button>}
    </div>
    {status && <p role="status" aria-live="polite">{status}</p>}
    <AIProgress progress={progress} />
    {error && <p className="photo-entry-error" role="alert">{error}</p>}
  </section>;
}
