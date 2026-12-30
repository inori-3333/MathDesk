import { methodPrompt } from './methodTaxonomy.cjs';
// Clear only explicit absence plus a closed vocabulary of completeness notes.
// A mixed sentence such as “无（但图中角度不清晰）” must remain visible.
export function normalizeUncertainty(value) {
  if (typeof value !== 'string') return value;
  if (!value.trim()) return '';
  const clauses = value.trim().split(/[。.!！；;，,（()）\r\n]+/).map(s => s.trim()).filter(Boolean);
  const absent = /^(?:无|无疑点|无问题|无不确定项|无不确定性|没有疑点|没有不确定项|none)$/i;
  const subject = '(?:题目|题意|条件|数据|题目条件|已知条件)';
  const quality = '(?:完整|充分|明确|清晰|清楚)';
  const affirmative = new RegExp(`^(?:${subject}(?:[与和及、]${subject})*(?:均|都)?${quality}(?:[且并]${quality})*|(?:题目)?不依赖(?:配图|图形)|无需(?:配图|图形))$`);
  return clauses.length && absent.test(clauses[0]) && clauses.slice(1).every(s => affirmative.test(s)) ? '' : value;
}

function uniqueTags(items) {
  if (!Array.isArray(items)) return items;
  const entries = new Map();
  for (const item of items) {
    if (!item || typeof item.tag !== 'string' || typeof item.reason !== 'string') continue;
    const tag = item.tag.trim(), reason = item.reason.trim();
    if (!tag) continue;
    if (!entries.has(tag)) entries.set(tag, []);
    const reasons = entries.get(tag);
    if (reason && !reasons.includes(reason)) reasons.push(reason);
  }
  return [...entries].map(([tag, reasons]) => ({ tag, reason: reasons.join('\n') }));
}

// Keep the first tag position and every distinct explanation; never rewrite math.
export function normalizeAIResult(value) {
  return { ...value, knowledge: uniqueTags(value.knowledge), methods: uniqueTags(value.methods),
    uncertainty: normalizeUncertainty(value.uncertainty) };
}

export const aiResultRules = methodPrompt + 'knowledge 和 methods 中同一 tag 只出现一次，多个依据合并到同一 reason。uncertainty 只填写尚未解决的具体疑点；没有疑点必须返回空字符串 ""，不要写“无”“无（题意与条件清晰）”等说明。';
