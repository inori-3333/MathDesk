// Local retrieval is deliberately bounded: AI resolves only the closest
// ambiguous pairs, never a Cartesian product with the whole question bank.
export const MAX_DUPLICATE_CANDIDATES = 12;
const presentational = /\\(?:left|right|displaystyle|textstyle)\b|\\(?:,|;|!|:|quad\b|qquad\b)/g;
const fullwidth = text => text.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
export function duplicateTextKey(stem = '') {
  // Keep case, braces, indices, numbers, negations and option order. In
  // particular, NFKC would turn x² into x2 and is unsafe here. Token boundaries
  // also distinguish TeX \sin x from the different command \sinx.
  const text = fullwidth(String(stem)).replace(/[，、]/g, ',').replace(/。/g, '.')
    .replace(/−/g, '-').replace(/\\[([]|\\[)\]]|\$+/g, '$')
    .replace(presentational, '').replace(/\\(?:dfrac|tfrac)\b/g, '\\frac');
  return JSON.stringify(text.match(/\\(?:text|mathrm|operatorname)\s*\{[^{}]*\}|\\[A-Za-z]+|\\.|[^\s]/gu) || []);
}
const ignored = new Set(['已知', '若有', '则有', '其中', '下列', '正确', '错误', '的是', '可以', '得到', '求出', '证明', '选择', '填空', 'frac', 'sqrt', 'mathbf', 'mathrm', 'text', 'left', 'right', 'displaystyle']);
function features(stem) {
  const text = fullwidth(String(stem || '')).replace(presentational, '');
  const out = new Set();
  for (const run of text.match(/[\u3400-\u9fff]+/g) || []) {
    for (let i = 0; i + 1 < run.length; i++) { const word = run.slice(i, i + 2); if (!ignored.has(word)) out.add('w:' + word); }
  }
  for (const word of text.match(/\\[a-zA-Z]+|[a-zA-Z]{2,}/g) || []) {
    const token = word.replace(/^\\/, ''); if (!ignored.has(token)) out.add('w:' + token);
  }
  for (const number of text.match(/\d+(?:\.\d+)?/g) || []) out.add('n:' + number);
  // Formula neighbourhoods preserve operators while allowing equivalent
  // notation / renamed variables to enter the AI shortlist. They do not
  // establish equality and cannot by themselves mark a duplicate.
  const formulas = [...(text.match(/\$[^$]+\$|\\\([^]*?\\\)|\\\[[^]*?\\\]/g) || []), ...(text.match(/[A-Za-z0-9][A-Za-z0-9=+*/^_<>≤≥≠²³().{}[\]|-]{2,}/g) || [])];
  for (const formula of formulas) {
    const normalized = formula.replace(/\\(?:dfrac|tfrac)\b/g, '\\frac').replace(/\s/g, '');
    const tokens = normalized.match(/\\[a-zA-Z]+|\d+(?:\.\d+)?|[a-zA-Z]|[=+*/^_<>≤≥≠{}()[\]|-]/g) || [];
    for (let i = 0; i + 2 < tokens.length; i++) {
      out.add('f:' + tokens.slice(i, i + 3).join(' '));
      const shape = tokens.slice(i, i + 3).map(t => /^\d/.test(t) ? '#' : /^[a-zA-Z]$/.test(t) ? '@' : t).join(' ');
      if (/[=+*/^_<>≤≥≠-]/.test(shape)) out.add('s:' + shape);
    }
  }
  return out;
}
export function planDuplicateCandidates(questions, bank, { limit = MAX_DUPLICATE_CANDIDATES, signal } = {}) {
  const ids = new Set(questions.map(q => q.id));
  const live = bank.filter(q => !q.deleted && !ids.has(q.id));
  const indexed = [], postings = new Map(), exact = new Map();
  const insert = question => {
    const item = { question, key: duplicateTextKey(question.stem), tokens: features(question.contentMode === 'source-image' ? question.searchText : question.stem), position: indexed.length };
    indexed.push(item);
    if (!exact.has(item.key)) exact.set(item.key, []);
    exact.get(item.key).push(item);
    for (const token of item.tokens) { if (!postings.has(token)) postings.set(token, []); postings.get(token).push(item); }
    return item;
  };
  live.forEach(insert);
  const stats = { possiblePairs: 0, localMatches: 0, locallyResolvedTargets: 0, aiPairs: 0, filteredPairs: 0, cappedTargets: 0, candidateLimit: limit };
  const plans = [];
  for (const question of questions) {
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
    const key = duplicateTextKey(question.stem), tokens = features(question.contentMode === 'source-image' ? question.searchText : question.stem);
    stats.possiblePairs += indexed.length;
    const identical = key !== '[]' ? exact.get(key) || [] : [];
    const matches = identical.filter(item => question.contentMode !== 'source-image' && item.question.contentMode !== 'source-image' && !question.needsDiagram && !item.question.needsDiagram).map(item => item.question);
    let candidates = [];
    if (matches.length) {
      // A deterministic match already settles this target. Show all exact
      // copies for review, without paying AI to rediscover the same result.
      stats.localMatches += matches.length; stats.locallyResolvedTargets++;
    } else {
      const sums = new Map(), weights = new Map(); let total = 0;
      const weight = token => {
        if (!weights.has(token)) weights.set(token, (token.startsWith('n:') ? 0.35 : token.startsWith('s:') ? 0.45 : 1) * (1 + Math.log(1 + indexed.length / (1 + (postings.get(token)?.length || 0)))));
        return weights.get(token);
      };
      for (const token of tokens) {
        const w = weight(token); total += w;
        for (const item of postings.get(token) || []) {
          const old = sums.get(item) || { shared: 0, meaningful: 0 };
          old.shared += w; if (!token.startsWith('n:') && !token.startsWith('s:')) old.meaningful++;
          sums.set(item, old);
        }
      }
      const ranked = [];
      for (const [item, overlap] of sums) {
        const denominator = total + [...item.tokens].reduce((n, token) => n + weight(token), 0);
        const score = denominator ? 2 * overlap.shared / denominator : 0;
        if (overlap.meaningful >= 2 && score >= 0.24) ranked.push({ item, score });
      }
      // Identical text requiring figures must reach visual review, even if it
      // contains too little text for keyword retrieval.
      for (const item of identical) if (!ranked.some(row => row.item === item)) ranked.push({ item, score: 1 });
      ranked.sort((a, b) => b.score - a.score || a.item.position - b.item.position);
      if (ranked.length > limit) stats.cappedTargets++;
      candidates = ranked.slice(0, limit).map(row => row.item.question);
      stats.aiPairs += candidates.length;
    }
    plans.push({ question, matches, candidates });
    insert(question); // Only earlier members of this import may be references.
  }
  stats.filteredPairs = stats.possiblePairs - stats.localMatches - stats.aiPairs;
  return { live, plans, stats };
}
