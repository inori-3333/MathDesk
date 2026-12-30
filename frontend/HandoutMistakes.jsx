import React, { useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Empty, Input, Modal } from '@douyinfe/semi-ui';
import { Select } from './Select';
import { C, store, notify, confirm, log } from './store';
import { dataOf, groupsFor, savePractice, removePractice, analyzeMistakes, buildTrend } from './handoutMistakes.cjs';

function NamedSelect({ 'aria-label': label, ...props }) {
  const id = useId();
  return <><span id={id} className="handout-sr-only">{label}</span><Select aria-labelledby={id} {...props} /></>;
}
const useData = () => useSyncExternalStore(store.subscribe, store.get);
const groupName = group => group || '不分班';
const ALL_GROUPS = '\n';
const groupOptions = state => [{ value: ALL_GROUPS, label: '整体（所有记录）' }, { value: '', label: '仅不分班记录' },
  ...groupsFor(state).map(value => ({ value, label: value }))];
const scopeValue = group => group === ALL_GROUPS ? null : group;
const percent = share => share === null ? '—' : `${(share * 100).toFixed(1)}%`;
const paperChoices = state => [...new Map([...dataOf(state).papers, ...state.papers].map(p => [p.id, p])).values()]
  .filter(p => p.questions.length).sort((a, b) => String(b.at).localeCompare(String(a.at)));
const draftOf = r => ({ id: r.id, editing: true, paperId: r.paperId, group: r.group, grouped: !!r.group,
  practiceDate: r.practiceDate, counts: r.counts.map(n => n === null ? '' : String(n)) });

export function HandoutMistakes({ initialRecordId, onClose, onStatistics, renderQuestion }) {
  const s = useData(), data = dataOf(s);
  const initial = data.records.find(r => r.id === initialRecordId);
  const [form, setForm] = useState(() => initial ? draftOf(initial) : null);
  const baseline = useRef(initial ? JSON.stringify(draftOf(initial)) : '');
  const [error, setError] = useState(''), [query, setQuery] = useState(''), [group, setGroup] = useState(ALL_GROUPS);
  const papers = paperChoices(s), byId = new Map(data.papers.map(p => [p.id, p]));
  const paper = form && (byId.get(form.paperId) || s.papers.find(p => p.id === form.paperId));
  const dirty = form && JSON.stringify(form) !== baseline.current;
  const change = patch => { setError(''); setForm(f => ({ ...f, ...patch })); };
  const open = record => {
    const next = record ? draftOf(record) : { id: C.uid(), editing: false, paperId: '', group: '', grouped: false, practiceDate: C.paperDate(), counts: [] };
    baseline.current = JSON.stringify(next); setForm(next); setError('');
  };
  const close = async () => {
    if (dirty && !(await confirm('放弃本次标注修改？', '尚未保存的修改将丢失，之前保存的标注会保留。'))) return;
    if (form) { setForm(null); setError(''); } else onClose();
  };
  const selectPaper = async id => {
    if (id === form.paperId) return;
    if (form.counts.some(v => v !== '') && !(await confirm('更换讲义？', '当前尚未保存的逐题人数会清空。'))) return;
    const next = byId.get(id) || s.papers.find(p => p.id === id);
    change({ paperId: id, counts: next?.questions.map(() => '') || [] });
  };
  const save = () => {
    if (!form.paperId) { setError('请先选择讲义'); return; }
    if (form.grouped && !form.group.trim()) { setError('请填写班级名称，或选择不分班'); return; }
    // Validate before the atomic store change, retaining the form if disk writes fail.
    const input = { ...form, group: form.grouped ? form.group : '' };
    try { savePractice({ ...s }, input); } catch (e) { setError(e.message); return; }
    if (store.change(next => { savePractice(next, input); log(next, form.editing ? '修改讲义错题标注' : '新增讲义错题标注', { title: paper.title }); })) {
      setForm(null); setError(''); notify('讲义错题标注已保存');
    } else setError('保存失败，输入已保留，请重试。');
  };
  const remove = async r => {
    if (!(await confirm('删除这次标注？', '本次人数将从学情统计中移除；讲义和其他练习记录会保留。'))) return;
    if (store.change(next => { removePractice(next, r.id); log(next, '删除讲义错题标注'); })) notify('标注已删除');
  };
  const records = data.records.filter(r => (group === ALL_GROUPS || r.group === group) && (byId.get(r.paperId)?.title || '').includes(query.trim()))
    .slice().sort((a, b) => b.practiceDate.localeCompare(a.practiceDate) || b.createdAt.localeCompare(a.createdAt));
  return <Modal visible title={form ? form.editing ? '编辑讲义错题标注' : '新增一次练习' : '标注讲义错题'} width={760}
    className="handout-mistakes-modal" maskClosable={false} onCancel={close}
    footer={<div className="handout-footer">{error && <p className="handout-error" role="alert">{error}</p>}<Button aria-label="cancel" onClick={close}>{form ? '返回记录' : '关闭'}</Button>
      {form && <Button theme="solid" onClick={save}>保存标注</Button>}</div>}>
    {form ? <div className="handout-form">
      <div className="handout-fields">
        <div className="handout-field"><span>讲义</span><NamedSelect aria-label="选择讲义" filter disabled={form.editing} value={form.paperId || null}
          placeholder="选择已保存或已导出的讲义" optionList={papers.map(p => ({ value: p.id,
            label: `${p.title} · ${p.questions.length} 题 · ${String(p.at || '').slice(0, 10)}${s.papers.some(x => x.id === p.id) ? '' : '（历史快照）'}` }))} onChange={selectPaper} /></div>
        <div className="handout-field"><span>统计归属</span><NamedSelect aria-label="统计归属" value={form.grouped ? 'class' : 'all'}
          optionList={[{ value: 'all', label: '不分班' }, { value: 'class', label: '指定班级' }]} onChange={v => change({ grouped: v === 'class' })} /></div>
        {form.grouped && <label className="handout-field"><span>班级</span><input aria-label="班级名称" list="handout-groups" value={form.group}
          maxLength={30} placeholder="选择或填写班级" onChange={e => change({ group: e.target.value })} />
          <datalist id="handout-groups">{groupsFor(s).map(g => <option key={g} value={g} />)}</datalist></label>}
        <label className="handout-field"><span>练习日期</span><input type="date" aria-label="练习日期" min="0001-01-01" max="9999-12-31"
          value={form.practiceDate} onChange={e => change({ practiceDate: e.target.value })} /></label>
      </div>
      <p className="muted">逐题填写做错人数；留空为未标注，0 表示无人做错。可以先保存部分标注。</p>
      {paper && <>
        <p className="handout-progress" role="status">已标注 {form.counts.filter(n => n.trim() !== '').length} 题／共 {paper.questions.length} 题</p>
        <div className="handout-question-list">{paper.questions.map((q, i) => <section className="handout-question" key={i}>
          <div className="handout-question-head"><h3>第 {i + 1} 题</h3>
            <label>做错人数<input aria-label={`第 ${i + 1} 题做错人数`} type="text" inputMode="numeric" pattern="[0-9]*" placeholder="未标注"
              value={form.counts[i]} onChange={e => change({ counts: form.counts.map((n, index) => index === i ? e.target.value : n) })} /><span>人</span></label></div>
          <p className="handout-tags">{[...new Set(q.tags)].join(' · ') || '未标注知识点'}</p>
          <details><summary>查看题目{q.title ? ` · ${q.title}` : ''}</summary><div className="handout-question-preview">{renderQuestion(q)}</div></details>
        </section>)}</div>
      </>}
      {!papers.length && <Empty title="暂无可标注的讲义" description="请先在组卷中保存或导出讲义，再来标注做错人数。" />}
    </div> : <div className="handout-history">
      <div className="handout-toolbar"><Button theme="solid" onClick={() => open(null)}>新增一次练习</Button>
        <Button onClick={() => onStatistics(scopeValue(group))}>查看学情统计</Button></div>
      <div className="handout-toolbar"><NamedSelect aria-label="标注记录班级" value={group} optionList={groupOptions(s)} onChange={setGroup} />
        <Input aria-label="搜索标注讲义" placeholder="搜索讲义名称" showClear value={query} onChange={setQuery} /></div>
      {!records.length && <Empty title="暂无标注记录" description="选择一份讲义，开始积累每道题的做错人数。" />}
      {records.map(r => <article className="handout-record" key={r.id}>
        <h3>{byId.get(r.paperId)?.title}</h3><p className="muted">{r.practiceDate} · {groupName(r.group)} · 已标注 {r.counts.filter(n => n !== null).length}／{r.counts.length} 题</p>
        <div className="handout-toolbar"><Button onClick={() => open(r)}>编辑标注</Button><Button type="danger" theme="borderless" onClick={() => remove(r)}>删除标注</Button></div>
      </article>)}
    </div>}
  </Modal>;
}

export function LearningStats({ initialGroup = null, onEdit, onRecord, renderQuestion }) {
  const s = useData(), [group, setGroup] = useState(initialGroup || ALL_GROUPS);
  const [dimension, setDimension] = useState('tags'), [detail, setDetail] = useState(null), [detailLimit, setDetailLimit] = useState(30);
  const analysis = useMemo(() => analyzeMistakes(s, { group: scopeValue(group) }), [s.handoutMistakes, group]);
  const rows = analysis[dimension];
  const detailRow = detail && rows.find(r => r.name === detail);
  const filter = fn => { fn(); setDetail(null); };
  const scopes = [{ value: ALL_GROUPS, label: '所有学生' }, ...groupsFor(s).map(value => ({ value, label: value }))];
  return <section className="learning-stats" aria-label="学情统计">
    <div className="handout-toolbar"><NamedSelect aria-label="学情统计班级" value={group} optionList={scopes} onChange={v => filter(() => setGroup(v))} />
      <Button onClick={onRecord}>标注讲义错题</Button></div>
      <dl className="student-stats"><div><dt>练习记录</dt><dd>{analysis.records.length}</dd></div><div><dt>已标注题数</dt><dd>{analysis.marked}</dd></div>
        <div><dt>错误人次</dt><dd>{analysis.wrong}</dd></div></dl>
      <div className="entry-modes" role="group" aria-label="学情统计维度">
        {[['tags', '知识点'], ['methods', '解法']].map(([key, label]) => <button type="button" key={key} aria-pressed={dimension === key}
          onClick={() => filter(() => setDimension(key))}>{label}</button>)}</div>
      <h2>{dimension === 'tags' ? '知识点' : '解法'}频次分布</h2>
      {!rows.length && <Empty title="暂无标签统计" description={analysis.records.length ? '为已有讲义标注带有标签的题目后，可在这里查看分布。' : '先标注一次练习，或选择其他班级。'} />}
      <div className="handout-ranking">{rows.map(r => <button type="button" className="handout-rank" key={r.name}
        aria-label={`查看${r.name}的标注明细`} onClick={() => { setDetail(r.name); setDetailLimit(30); }}>
        <span className="handout-rank-line"><b>{r.name}</b><span>{r.count} 次 · {percent(r.share)}</span></span>
        <span className="handout-bar"><i style={{ width: `${(r.share || 0) * 100}%` }} /></span>
        <small>{r.practices} 次练习 · {r.questions} 道已标注题</small>
      </button>)}</div>
      {rows.length > 0 && <LearningTrends analysis={analysis} rows={rows} dimension={dimension} />}
    {detailRow && <Modal visible title={`${detailRow.name} · 标注明细`} width={720} className="handout-mistakes-modal" onCancel={() => setDetail(null)}
      footer={<Button aria-label="cancel" onClick={() => setDetail(null)}>关闭</Button>}>
      {detailRow.details.slice(0, detailLimit).map(d => <article className="handout-record" key={`${d.recordId}-${d.index}`}>
        <h3>{d.title} · 第 {d.index + 1} 题</h3><p>{d.date} · {groupName(d.group)} · {d.count} 人做错</p>
        <details><summary>查看题目</summary><div className="handout-question-preview">{renderQuestion(d.question)}</div></details>
        <Button onClick={() => { setDetail(null); onEdit(d.recordId); }}>编辑这次标注</Button>
      </article>)}
      {detailRow.details.length > detailLimit && <Button onClick={() => setDetailLimit(n => n + 30)}>查看更多明细</Button>}
    </Modal>}
  </section>;
}

// Show every observed label together, using the same monthly timeline for comparison.
function LearningTrends({ analysis, rows, dimension }) {
  const series = useMemo(() => rows.map(row => ({ name: row.name, points: buildTrend(analysis, row, 'month') })), [analysis, rows]);
  const months = series[0]?.points || [];
  const max = series.reduce((peak, row) => row.points.reduce((value, point) => Math.max(value, point.count || 0), peak), 1);
  return <section className="handout-trend" aria-label="变化趋势">
    <h2>变化趋势</h2>
    <p className="muted">按练习月份汇总（次）；— 表示未标注，0 表示已标注且无人做错。</p>
    <div className="handout-trend-scroll" tabIndex={0} role="region" aria-label="全部标签月度趋势，可横向滚动">
      <table className="handout-trend-matrix" aria-label={`${dimension === 'tags' ? '全部知识点' : '全部解法'}变化趋势`}>
        <thead><tr><th scope="col">{dimension === 'tags' ? '知识点' : '解法'}</th>
          {months.map(point => <th scope="col" key={point.date}>{point.date.slice(0, 7)}</th>)}
        </tr></thead>
        <tbody>{series.map(row => <tr key={row.name}>
          <th scope="row">{row.name}</th>
          {row.points.map(point => <td key={point.date}
            title={`${row.name} · ${point.date.slice(0, 7)}：${point.count === null ? '未标注' : `${point.count} 次`}`}
            style={{ backgroundColor: point.count ? `rgba(0,100,250,${0.05 + point.count / max * 0.2})` : undefined }}>
            {point.count === null ? '—' : point.count}
          </td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
