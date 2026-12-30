const { match } = require('pinyin-pro');

// Full syllables avoid matching `han` inside `shang`, or treating formula
// variables such as `x` as Chinese initials. Spaces remain AND separators.
const pinyinOptions = {
  precision: 'every',
  lastPrecision: 'every',
  continuous: true,
  space: 'preserve',
  v: true,
};

const labelFields = ['year', 'region', 'exam', 'tags', 'methods', 'kind', 'type'];
const fold = value => String(value ?? '').normalize('NFKC').trim().toLowerCase();
const values = (question, field) => Array.isArray(question[field]) ? question[field] : [question[field]];
const labelKey = (field, value) => {
  const text = fold(value);
  if (field === 'year') return text.replace(/年$/, '');
  if (field === 'region') return text.replace(/[区县]$/, '');
  return text;
};

function labelCatalog(questions) {
  const catalog = new Map();
  for (const field of labelFields) {
    const labels = new Set(questions.filter(q => !q.deleted).flatMap(q => values(q, field)));
    for (const label of labels) {
      const key = labelKey(field, label);
      if (!key) continue;
      const aliases = field === 'year' ? [key, `${key}年`] :
        field === 'region' ? [key, fold(label), `${key}区`, `${key}县`] : [key];
      for (const alias of new Set(aliases)) {
        if (!catalog.has(alias)) catalog.set(alias, []);
        catalog.get(alias).push({ field, key });
      }
    }
  }
  return catalog;
}

function questionMatcher(query = '', questions = []) {
  // Decide per original token before folding case: uppercase mathematical
  // symbols must never turn into pinyin. Literal matching stays case-insensitive.
  const terms = String(query).trim().split(/\s+/).filter(Boolean).map(term => ({
    text: fold(term),
    pinyin: !/[A-ZÜ]/.test(term) && /[a-zü]/.test(term),
  }));
  if (!terms.length) return () => true;
  const catalog = labelCatalog(questions);
  const labels = [], content = [];
  for (const term of terms) {
    // A year always means the paper's year, even when that year has no papers.
    const year = term.text.match(/^((?:19|20)\d{2})年?$/);
    const number = term.text.match(/^第0*(\d+)题$/);
    const targets = year ? [{ field: 'year', key: year[1] }] :
      number ? [{ field: 'number', key: number[1] }] : catalog.get(term.text);
    if (targets) labels.push(targets);
    else content.push(term);
  }
  return question => {
    // Recognized labels cannot be satisfied by incidental words in the stem.
    if (!labels.every(targets => targets.some(({ field, key }) =>
      values(question, field).some(value => labelKey(field, value) === key)))) return false;
    if (!content.length) return true;
    const text = [question.stem, question.searchText, question.title, question.source, question.answer,
      question.year, question.region, question.exam, question.number,
      question.note, ...(question.tags || []), ...(question.methods || [])]
      .map(value => value ?? '').join(' ').normalize('NFKC').toLowerCase();
    return content.every(term => text.includes(term.text) ||
      (term.pinyin && match(text, term.text, pinyinOptions) !== null));
  };
}

module.exports = { questionMatcher, ...require('./searchCatalog.cjs') };
