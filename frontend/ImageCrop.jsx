import React, { useEffect, useRef, useState } from 'react';
import { Modal, Slider, Toast } from '@douyinfe/semi-ui';
import { native } from './store';
import { loadCropImage, saveDiagramCrop, validDiagramBounds } from './diagrams';

export function ImageCrop({ path, initialBounds = [0, 0, 1000, 1000], diagram = false, onCancel, onSave }) {
  const [bounds, setBounds] = useState(initialBounds), [image, setImage] = useState(null);
  const [error, setError] = useState(''), canvas = useRef(null), anchor = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    loadCropImage(path, controller.signal).then(setImage).catch(e => { if (e.name !== 'AbortError') setError(e.message); });
    return () => controller.abort();
  }, [path]);
  useEffect(() => {
    if (!image || !canvas.current) return;
    const c = canvas.current, ctx = c.getContext('2d');
    const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
    c.width = Math.round(image.naturalWidth * scale); c.height = Math.round(image.naturalHeight * scale);
    ctx.drawImage(image, 0, 0, c.width, c.height);
    ctx.fillStyle = '#142d45aa'; ctx.fillRect(0, 0, c.width, c.height);
    if (validDiagramBounds(bounds)) {
      const [l, t, r, b] = bounds.map(v => v / 1000);
      ctx.drawImage(image, l * image.naturalWidth, t * image.naturalHeight, (r-l) * image.naturalWidth, (b-t) * image.naturalHeight,
        l * c.width, t * c.height, (r-l) * c.width, (b-t) * c.height);
      ctx.strokeStyle = '#0064fa'; ctx.lineWidth = 3;
      ctx.strokeRect(l * c.width, t * c.height, (r-l) * c.width, (b-t) * c.height);
    }
  }, [image, bounds]);
  const point = e => {
    const box = canvas.current.getBoundingClientRect();
    return [Math.round(Math.max(0, Math.min(1000, (e.clientX-box.left)/box.width*1000))),
      Math.round(Math.max(0, Math.min(1000, (e.clientY-box.top)/box.height*1000)))];
  };
  const move = e => {
    if (!anchor.current) return;
    const [x, y] = point(e), [a, b] = anchor.current;
    setBounds([Math.min(x,a), Math.min(y,b), Math.max(x,a), Math.max(y,b)]);
  };
  return <Modal title={diagram ? '提取题目配图' : '裁剪单题'} visible onCancel={onCancel}
    okText={diagram ? '保存为题目配图' : '保存裁剪图'} okButtonProps={{ disabled: !image }} onOk={() => {
      try {
        if (!native()?.storeCropped) throw Error('请在 Android 安装包中保存裁剪');
        const result = saveDiagramCrop(image, bounds, data => native().storeCropped(data));
        onSave(result, bounds);
      } catch (e) { Toast.error(e.message); }
    }}>
    <p>{diagram ? '框选完整图形及字母、刻度等标注。原图会保留，配图随题目显示和导出。' : '框选要保留的题目范围。'}可拖动框选，也可用下方滑块微调。</p>
    {error && <p role="alert">{error}</p>}
    <div className="crop-stage"><canvas ref={canvas} className="crop-canvas" aria-label="拖动框选图片范围"
      onPointerDown={e => { if (!image) return; e.currentTarget.setPointerCapture(e.pointerId); anchor.current = point(e); }}
      onPointerMove={move} onPointerUp={e => { move(e); anchor.current = null; }} onPointerCancel={() => { anchor.current = null; }}/></div>
    {['左侧', '上侧', '右侧', '下侧'].map((label, i) => <label className="crop-boundary" key={label}>
      <span>{label}边界 {Math.round(bounds[i]/10)}%</span>
      <Slider aria-label={label + '边界'} min={0} max={1000} step={1} value={bounds[i]}
        onChange={v => setBounds(a => a.map((x, n) => n === i ? v : x))}/>
    </label>)}
  </Modal>;
}
