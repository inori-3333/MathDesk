import React, { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Input, Modal, TextArea } from '@douyinfe/semi-ui';
import { C, store, native, importAIRequest, notify, log } from './store';
import { apiURLs } from './api';
import { STUDENT_NAME_LIMIT, STUDENT_GROUP_LIMIT, STUDENT_NOTE_LIMIT } from './students';
import { EXCEL_MAX_BYTES, readStudentWorkbook, recognizeStudentWorkbook, prepareStudentImport, commitStudentImport, studentIdentity } from './studentExcel';

export function StudentExcelImport({ onClose, onSaved }) {
  const input = useRef(null), controller = useRef(null), picker = useRef(''), locked = useRef(false);
  const [workbook, setWorkbook] = useState(null), [rows, setRows] = useState(null), [ignored, setIgnored] = useState([]);
  const [busy, setBusy] = useState(false), [status, setStatus] = useState(''), [error, setError] = useState('');
  const settings = store.get().settings;
  let host = '';
  try { host = new URL(apiURLs(settings.endpoint).chat).host; } catch { /* Settings hint below. */ }
  const cancel = () => { controller.current?.abort(); onClose(); };
  const load = (bytes, name) => {
    setError(''); setRows(null); setIgnored([]); setWorkbook(null);
    try { setWorkbook(readStudentWorkbook(bytes, name)); }
    catch (e) { setError(e.message); }
  };
  useEffect(() => {
    const receive = raw => {
      let result;
      try { result = JSON.parse(raw); } catch { return; }
      if (result.id !== picker.current) return;
      picker.current = ''; locked.current = false; setBusy(false); setStatus('');
      if (result.cancelled) return;
      if (result.error) { setError(result.error); return; }
      try { load(Uint8Array.from(atob(result.base64), ch => ch.charCodeAt(0)), result.name); }
      catch { setError('文件读取失败，请重新选择 Excel'); }
    };
    window.nativeStudentExcel = receive;
    return () => {
      controller.current?.abort();
      picker.current = '';
      if (window.nativeStudentExcel === receive) delete window.nativeStudentExcel;
    };
  }, []);
  const pick = () => {
    if (locked.current) return;
    if (!native()?.pickStudentExcel) { input.current.click(); return; }
    locked.current = true; setBusy(true); setError(''); setStatus('请选择 Excel 文件');
    picker.current = C.uid();
    try { native().pickStudentExcel(picker.current); }
    catch (e) { picker.current = ''; locked.current = false; setBusy(false); setError(e.message); }
  };
  const readFile = async event => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file || locked.current) return;
    if (file.size > EXCEL_MAX_BYTES) { setError('Excel 文件不能超过 5 MB'); return; }
    const task = new AbortController(); controller.current = task;
    locked.current = true; setBusy(true); setStatus('正在读取 Excel');
    try { const bytes = await file.arrayBuffer(); if (!task.signal.aborted) load(bytes, file.name); }
    catch { if (!task.signal.aborted) setError('文件读取失败，请重试'); }
    finally { locked.current = false; if (!task.signal.aborted) { setBusy(false); setStatus(''); } }
  };
  const recognize = async () => {
    if (locked.current || !workbook) return;
    if (!native()?.apiRequest) { setError('AI 导入请在新版 Android 安装包中使用'); return; }
    if (!host || !settings.model || native().hasKey() !== 'yes') {
      setError('请先在设置中填写接口、模型和 API Key，再返回导入'); return;
    }
    const task = new AbortController(); controller.current = task;
    locked.current = true; setBusy(true); setError(''); setRows(null); setIgnored([]);
    try {
      const result = await recognizeStudentWorkbook({ workbook, settings: { ...settings }, signal: task.signal,
        request: importAIRequest({ mode: 'Excel 学生档案导入' }),
        onProgress: p => setStatus(`AI 正在识别「${p.sheet}」· 第 ${p.current} / ${p.total} 批`),
      });
      if (task.signal.aborted) return;
      setRows(prepareStudentImport(result.students, store.get().students || [])); setIgnored(result.ignored);
      setStatus(`识别到 ${result.students.length} 位学生，请核对后创建`);
    } catch (e) {
      if (e.name === 'AbortError') setStatus('已停止识别，尚未创建档案，可重新识别');
      else { setError(e.message); setStatus('识别未完成，尚未创建档案'); }
    } finally { locked.current = false; setBusy(false); }
  };
  const edit = (index, patch) => setRows(items => items.map((item, i) => i === index ? { ...item, ...patch } : item));
  const selected = rows?.filter(row => row.selected).length || 0;
  const identities = new Set((store.get().students || []).map(studentIdentity));
  const duplicates = (rows || []).map(row => {
    const identity = studentIdentity(row), duplicate = identities.has(identity);
    identities.add(identity); return duplicate;
  });
  const save = () => {
    if (locked.current) return;
    setError('');
    let count = 0;
    try {
      // Give field errors inline; store.change remains the atomic persistence boundary.
      commitStudentImport({ students: store.get().students || [] }, rows || [], C.uid);
      locked.current = true;
      const saved = store.change(data => {
        count = commitStudentImport(data, rows || [], C.uid);
        log(data, 'Excel 批量创建学生档案', { title: `${count} 位学生` });
      });
      if (!saved) { setError('保存失败，识别结果已保留，请重试创建'); return; }
      notify(`已创建 ${count} 位学生档案`); onSaved();
    } catch (e) { setError(e.message); }
    finally { locked.current = false; }
  };
  return <Modal title="Excel 批量导入学生" className="student-excel-modal" visible maskClosable={false}
    onCancel={cancel} footer={<>
      <Button onClick={cancel}>{busy ? '停止并关闭' : '关闭'}</Button>
      {rows?.length > 0 && <Button theme="solid" disabled={busy || !selected} onClick={save}>创建 {selected} 位学生档案</Button>}
    </>}>
    <div className="student-excel-import">
      <p>上传 Excel，由 AI 识别姓名、班级 / 分组、备注和薄弱点。仅姓名必填，其余可留空。</p>
      <p className="muted">支持 .xlsx、.xls，最多 5 MB、500 个非空行，可包含多个工作表。</p>
      <input ref={input} type="file" hidden accept=".xlsx,.xls,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        aria-label="上传学生 Excel" onChange={readFile} />
      <Button onClick={pick} disabled={busy}>{workbook ? '重新选择 Excel' : '选择 Excel'}</Button>
      {workbook && <p className="student-excel-file">{workbook.name} · {workbook.sheets.length} 个工作表 · {workbook.count} 个非空行</p>}
      <p className="muted">点击识别后，表格内容将发送至{host ? ` ${host}（${settings.model || '未配置模型'}）` : '设置中配置的 API'}，可能产生调用费用。</p>
      <div className="student-excel-actions">
        <Button theme="solid" disabled={!workbook || busy} onClick={recognize}>{rows ? '重新识别' : '发送给 AI 识别'}</Button>
        {busy && controller.current && <Button onClick={() => controller.current?.abort()}>停止识别</Button>}
      </div>
      {status && <p role="status" aria-live="polite">{status}</p>}
      {error && <p className="ai-progress-error" role="alert">{error}</p>}
      {rows && <>
        {rows.length > 0 && <p className="muted">可修改信息或取消勾选。同名同班的记录默认不选；如为不同学生，可手动勾选，已有档案不会被覆盖。</p>}
        {rows.map((row, index) => <section className="student-excel-row" key={`${row.sheet}-${row.row}`}>
          <Checkbox checked={row.selected} onChange={e => edit(index, { selected: e.target.checked })}>创建此学生 · {row.sheet} 第 {row.row} 行</Checkbox>
          {duplicates[index] && <p className="student-excel-duplicate">已有或本次含同名同班学生，请核对</p>}
          <label className="field"><span>姓名（必填）</span><Input aria-label={`第 ${index + 1} 位学生姓名`} value={row.name}
            maxLength={STUDENT_NAME_LIMIT} onChange={name => edit(index, { name })} /></label>
          <details><summary>选填信息{row.group ? ` · ${row.group}` : ''}</summary>
            <label className="field"><span>班级 / 分组（选填）</span><Input value={row.group} maxLength={STUDENT_GROUP_LIMIT} onChange={group => edit(index, { group })} /></label>
            <label className="field"><span>备注（选填）</span><TextArea value={row.note} maxLength={STUDENT_NOTE_LIMIT} onChange={note => edit(index, { note })} /></label>
            <label className="field"><span>薄弱点（选填，用逗号分隔）</span><Input value={row.tags.join('，')} onChange={value => edit(index, { tags: value.split(/[,，、;；]/) })} /></label>
          </details>
        </section>)}
        {ignored.length > 0 && <details className="student-excel-ignored"><summary>未识别为学生的 {ignored.length} 行（表头、说明或缺少姓名）</summary>
          {ignored.map(row => <p key={`${row.sheet}-${row.row}`}>{row.sheet} 第 {row.row} 行：{row.cells.filter(Boolean).join(' · ')}</p>)}
        </details>}
        {!rows.length && <p>未识别到有效学生姓名，请检查表格内容后重新选择或识别。</p>}
      </>}
    </div>
  </Modal>;
}
