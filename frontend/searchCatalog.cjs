const fields = ['tags', 'methods', 'year', 'region', 'exam', 'number'];
function specialNumber(q) {
  return /^(?:第\s*)?0*(10|15|21)\s*(?:题|[.．、])?$/.test(String(q.number ?? '').normalize('NFKC').trim());
}
function catalogFor(questions) {
  const active = questions.filter(q => !q.deleted);
  return Object.fromEntries(fields.map(field => [field, [...new Set(active.flatMap(q =>
    (Array.isArray(q[field]) ? q[field] : [q[field]]).filter(v => v != null && String(v).trim()).map(String)
  ))].sort()]));
}
function validateSearchMatch(raw, catalog) {
  const value = JSON.parse(raw);
  if (!value || Array.isArray(value) || Object.keys(value).sort().join(',') !== [...fields].sort().join(','))
    throw Error('AI 搜索返回的标签格式无效，请重试');
  for (const field of fields) {
    if (!Array.isArray(value[field]) || value[field].some(v => typeof v !== 'string' || !catalog[field].includes(v)))
      throw Error('AI 返回了标签库中不存在的标签，请重试');
    value[field] = [...new Set(value[field])];
  }
  return value;
}
function matchesCatalog(q, criteria) {
  if (!criteria || !fields.some(f => criteria[f]?.length)) return false;
  return fields.every(field => !criteria[field]?.length || criteria[field].some(v =>
    (Array.isArray(q[field]) ? q[field].map(String) : [String(q[field] ?? '')]).includes(v)));
}
module.exports = { fields, specialNumber, catalogFor, validateSearchMatch, matchesCatalog };
