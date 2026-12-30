import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@douyinfe/semi-ui';
import { previewFields, stageLabels } from './streamPreview';

export function AIProgress({ progress, onCancel, onSaveRetry }) {
  const [now, setNow] = useState(Date.now()), [paused, setPaused] = useState(false);
  const scroller = useRef(null), follow = useRef(true);
  const text = progress?.text || '';
  const fields = useMemo(() => previewFields(text), [text]);
  useEffect(() => {
    follow.current = true; setPaused(false); setNow(Date.now());
  }, [progress?.startedAt]);
  useEffect(() => {
    if (!progress?.busy) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [progress?.busy]);
  useEffect(() => {
    if (follow.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [text]);
  if (!progress) return null;
  const elapsed = Math.max(0, Math.floor(((progress.endedAt || now) - progress.startedAt) / 1000));
  const idle = progress.busy && now - (progress.updatedAt || progress.startedAt) >= 20000;
  return <section className="ai-progress" aria-label="AI 处理进度">
    <div className="ai-progress-heading">
      <strong role="status" aria-live="polite">{progress.label || stageLabels[progress.stage] || '正在处理'}</strong>
      {progress.busy && onCancel && <Button size="small" onClick={onCancel}>停止生成</Button>}
    </div>
    <p className="ai-progress-meta">已用时 {elapsed} 秒 · 已接收 {text.length.toLocaleString('zh-CN')} 字符{progress.attempt ? ` · 第 ${progress.attempt} 轮` : ''}</p>
    {progress.busy && <div className="ai-progress-track" role="progressbar" aria-label="AI 正在处理，总进度未知"><span /></div>}
    {idle && <p className="muted">暂未收到新内容，仍在等待服务返回；可随时停止。</p>}
    {progress.error && <p className="ai-progress-error" role="alert">{progress.error}</p>}
    {text && progress.stage !== 'done' && <>
      <p className="muted">{progress.busy ? '实时预览 · 内容尚未完成，校验后才保存' : '本次预览 · 尚未保存，请勿作为完整答案采用'}</p>
      <div ref={scroller} className="ai-progress-preview" tabIndex={0} role="region" aria-label="AI 已返回内容，可滚动阅读"
        onScroll={event => {
          const el = event.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32;
          setPaused(!follow.current);
        }}>
        {fields.length ? fields.map(field => <div key={field.key}><b>{field.label}</b><p>{field.text}</p></div>)
          : <p>{'正在整理返回内容，已收到 ' + text.length + ' 字符。'}</p>}
      </div>
      {paused && <Button size="small" onClick={() => {
        follow.current = true; setPaused(false);
        if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
      }}>回到最新内容</Button>}
    </>}
    {onSaveRetry && <Button onClick={onSaveRetry}>重试保存候选</Button>}
  </section>;
}
