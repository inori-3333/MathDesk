// Derive from page-owned results every time: completion order and retries cannot
// duplicate fragments, and matching never crosses the current import document.
export function paperNumber(value) {
  const number = String(value || '').normalize('NFKC').trim()
    .replace(/^第\s*/, '').replace(/\s*题$/, '').replace(/[.、．:：]$/, '').trim().replace(/^\(\s*(\d+)\s*\)$/, '$1');
  return /^\d+$/.test(number) ? String(Number(number)) : null;
}
// Scores and counts are not section identities. Keep A/B-paper identities so
// repeated question numbers in a combined document cannot cross-match.
const sectionKey = value => String(value || '').normalize('NFKC').replace(/\s+/g, '').trim()
  .replace(/^(?:数学)?(?:参考答案(?:及评分(?:标准|参考))?|答案(?:及评分(?:标准|参考)|与解析)|评分(?:标准|参考))(?:\(?(?:19|20)\d{2}(?:[.\/年-]\d{1,2}){0,2}[月日]?\)?)?$/, '')
  .replace(/[（(]?共?\d+小题.*$/, '').replace(/[（(]?每[小题].*$/, '').replace(/[（(]?共\d+分.*$/, '')
  .replace(/^(?:第[一二三四五六七八九十\d]+部分\(?|[一二三四五六七八九十\d]+[、.])((?:单项|多项)?选择题|非选择题|填空题|解答题)\)?$/, '$1')
  .replace(/[.,，。:：;；)）]+$/, '');
const contentKey = value => String(value || '').replace(/\s+/g, '');
const compatibleSection = (a,b) => !a || !b || a === b ||
  a === '非选择题' && ['填空题','解答题'].includes(b) || b === '非选择题' && ['填空题','解答题'].includes(a);
const append = (first, next) => !next.trim() || contentKey(first) === contentKey(next) ? first : first ? first + '\n\n' + next : next;

export function collectPaperResults({ rows }) {
  const ordered = Object.entries(rows).sort((a, b) => +a[0] - +b[0]).filter(([, row]) => row.status === 'done');
  const candidates = ordered.flatMap(([page, row]) => row.result.questions.map((q, i) => ({
    q: { ...q }, page: +page, key: `${page}-${i}`, model: row.result.model, answerPages: [],
  })));
  const answers = [];
  for (const [page, row] of ordered) for (const [index, answer] of (row.result.answers || []).entries()) {
    const number = paperNumber(answer.number);
    const numbered = number === null ? [] : candidates.filter(c => paperNumber(c.q.number) === number);
    const section = sectionKey(answer.section);
    const exact = section ? numbered.filter(c => sectionKey(c.q.section) === section) : numbered;
    // A globally unique number may omit a section on one side. Conflicting,
    // non-empty section names still require manual review.
    const matches = exact.length ? exact : numbered.length === 1 &&
      compatibleSection(section, sectionKey(numbered[0].q.section)) ? numbered : [];
    const item = { ...answer, page: +page, key: `${page}-answer-${index}`, status: 'unmatched', message: '' };
    answers.push(item);
    if (matches.length !== 1) {
      item.message = matches.length > 1 ? '题号重复，无法唯一匹配' : '尚未找到对应题目';
      continue;
    }
    const target = matches[0];
    // An independent second answer or conflicting nearby transcription requires
    // review; never silently replace a previously extracted answer.
    const conflicts = ['answer', 'analysis'].filter(field => target.q[field]?.trim() && answer[field]?.trim() &&
      contentKey(target.q[field]) !== contentKey(answer[field]) && !answer.continuation);
    if (conflicts.length) {
      item.status = 'conflict';
      item.message = '与已提取的答案或解析不一致，已保留片段供核对';
      target.q.uncertainty = append(target.q.uncertainty || '', `第 ${page} 页答案与已提取内容不一致，请核对原文。`);
      target.answerPages = [...new Set([...target.answerPages, +page])];
      continue;
    }
    for (const field of ['answer', 'analysis']) target.q[field] = append(target.q[field] || '', answer[field]);
    target.q.uncertainty = append(target.q.uncertainty || '', answer.uncertainty);
    target.answerPages = [...new Set([...target.answerPages, +page])];
    item.status = 'matched';
    item.targetKey = target.key;
  }
  return { candidates, answers };
}
export const paperComplete = ({ document, rows }) => !!document && document.pages.every((_, i) => rows[i + 1]?.status === 'done');
