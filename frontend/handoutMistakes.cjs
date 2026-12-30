// Aggregate classroom observations are independent of individual student mistakes.
const empty = { papers: [], records: [] };
const dataOf = state => state.handoutMistakes || empty;
const labels = values => [...new Set(values.map(v => v.trim()).filter(Boolean))];
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id);
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '0001-01-01'
  && Number.isFinite(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
const validTimestamp = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const fail = message => { throw Error(message); };
const sum = (a, b) => Number.isSafeInteger(a + b) ? a + b : fail('累计人数过大，请检查标注');
function validateHandoutMistakes(data, checkQuestion = () => {}) {
  if (data === undefined) return;
  if (!data || !Array.isArray(data.papers) || !Array.isArray(data.records)) fail('讲义错题数据格式无效');
  const papers = new Map(), ids = new Set();
  for (const p of data.papers) {
    if (!p || !validId(p.id) || papers.has(p.id) || typeof p.title !== 'string' || !Array.isArray(p.questions) || !p.questions.length) fail('讲义错题快照无效');
    papers.set(p.id, p);
    for (const q of p.questions) {
      if (!q || !Array.isArray(q.tags) || !Array.isArray(q.methods) || [...q.tags, ...q.methods].some(t => typeof t !== 'string')) fail('讲义错题标签无效');
      checkQuestion(q);
    }
  }
  let total = 0;
  for (const r of data.records) {
    const p = papers.get(r?.paperId);
    if (!r || !validId(r.id) || ids.has(r.id) || !p || typeof r.group !== 'string' || r.group !== r.group.trim() || r.group.length > 30 || !validDate(r.practiceDate)
      || !validTimestamp(r.createdAt) || !validTimestamp(r.updatedAt)
      || !Array.isArray(r.counts) || r.counts.length !== p.questions.length || !r.counts.some(n => n !== null)) fail('讲义错题记录无效');
    ids.add(r.id);
    r.counts.forEach((n, i) => {
      if (n !== null && (!Number.isSafeInteger(n) || n < 0)) fail('做错人数必须为非负整数');
      if (n !== null) total = sum(total, n * Math.max(1, labels(p.questions[i].tags).length + labels(p.questions[i].methods).length));
    });
  }
}
function groupsFor(state) {
  return [...new Set([...(state.students || []).map(s => s.group || ''), ...dataOf(state).records.map(r => r.group)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
}
function parseCount(value) {
  if (value === null || value === '' || (typeof value === 'string' && !value.trim())) return null;
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value.trim()))) fail('做错人数必须为非负整数');
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) fail('做错人数必须为非负整数');
  return n;
}
function savePractice(state, input, now = new Date().toISOString()) {
  const data = dataOf(state), prior = data.records.find(r => r.id === input.id);
  if (!validId(input.id)) fail('标注编号无效');
  if (input.editing && !prior) fail('这条标注已删除，请重新打开');
  if (!input.editing && prior) fail('这条标注已存在，请重新打开');
  if (prior && prior.paperId !== input.paperId) fail('编辑标注不能更换讲义');
  const source = data.papers.find(p => p.id === input.paperId) || (state.papers || []).find(p => p.id === input.paperId);
  if (!source?.questions?.length) fail('讲义不存在或没有题目');
  if (!validDate(input.practiceDate)) fail('请选择有效的练习日期');
  const group = String(input.group || '').trim();
  if (group.length > 30) fail('班级名称最多 30 个字');
  if (!Array.isArray(input.counts) || input.counts.length !== source.questions.length) fail('标注题数与讲义不一致');
  const counts = input.counts.map(parseCount);
  if (!counts.some(n => n !== null)) fail('请至少标注一道题');
  const record = { id: input.id, paperId: source.id, group, practiceDate: input.practiceDate, counts, createdAt: prior?.createdAt || now, updatedAt: now };
  const papers = [...data.papers];
  if (!papers.some(p => p.id === source.id)) {
    // One independent snapshot per saved handout, shared across practice sessions.
    // Edit histories are irrelevant to the printed version and can be very large.
    const snapshot = JSON.parse(JSON.stringify(source));
    for (const q of snapshot.questions) delete q.history;
    papers.push(snapshot);
  }
  const next = { papers, records: prior ? data.records.map(r => r.id === prior.id ? record : r) : [record, ...data.records] };
  validateHandoutMistakes(next);
  state.handoutMistakes = next;
  return record;
}
function removePractice(state, id) {
  const data = dataOf(state), records = data.records.filter(r => r.id !== id), used = new Set(records.map(r => r.paperId));
  state.handoutMistakes = { records, papers: data.papers.filter(p => used.has(p.id)) };
}
function analyzeMistakes(state, { group = null, from = '', to = '' } = {}) {
  const data = dataOf(state), papers = new Map(data.papers.map(p => [p.id, p]));
  const records = data.records.filter(r => (group === null || r.group === group) && (!from || r.practiceDate >= from) && (!to || r.practiceDate <= to));
  const dimensions = { tags: new Map(), methods: new Map() }, totals = { tags: 0, methods: 0 };
  const missing = { tags: { questions: 0, wrong: 0 }, methods: { questions: 0, wrong: 0 } };
  let wrong = 0, marked = 0, pending = 0;
  for (const r of records) {
    const paper = papers.get(r.paperId);
    r.counts.forEach((count, index) => {
      if (count === null) { pending++; return; }
      wrong += count; marked++;
      for (const key of ['tags', 'methods']) {
        const names = labels(paper.questions[index][key]);
        if (!names.length) { missing[key].questions++; missing[key].wrong += count; }
        for (const name of names) {
          if (!dimensions[key].has(name)) dimensions[key].set(name, { name, count: 0, practices: new Set(), details: [] });
          const row = dimensions[key].get(name);
          row.count += count; totals[key] += count; row.practices.add(r.id);
          row.details.push({ recordId: r.id, title: paper.title, date: r.practiceDate, group: r.group, index, count, question: paper.questions[index] });
        }
      }
    });
  }
  const rows = key => [...dimensions[key].values()].map(row => ({ ...row, practices: row.practices.size, questions: row.details.length,
    share: totals[key] ? row.count / totals[key] : null,
    details: row.details.sort((a, b) => b.date.localeCompare(a.date) || a.index - b.index) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
  return { records, wrong, marked, pending, totals, missing, tags: rows('tags'), methods: rows('methods') };
}
const dateObject = day => new Date(day + 'T00:00:00Z');
const isoDay = date => date.toISOString().slice(0, 10);
function bucket(day, unit) {
  const d = dateObject(day);
  if (unit === 'month') d.setUTCDate(1);
  if (unit === 'week') d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return isoDay(d);
}
function buildTrend(analysis, row, unit = 'month', { from = '', to = '' } = {}) {
  if (!row || !analysis.records.length) return [];
  const dates = analysis.records.map(r => r.practiceDate).sort();
  const start = bucket(from || dates[0], unit), end = bucket(to || dates[dates.length - 1], unit);
  const values = new Map();
  for (const d of row.details) {
    const key = bucket(d.date, unit);
    values.set(key, (values.get(key) || 0) + d.count);
  }
  const result = [], cursor = dateObject(start), endTime = dateObject(end).getTime();
  while (cursor.getTime() <= endTime) {
    const key = isoDay(cursor);
    result.push({ date: key, count: values.has(key) ? values.get(key) : null });
    if (unit === 'month') cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCDate(cursor.getUTCDate() + (unit === 'week' ? 7 : 1));
  }
  return result;
}
module.exports = { dataOf, labels, validDate, validateHandoutMistakes, groupsFor, parseCount, savePractice, removePractice, analyzeMistakes, buildTrend };
