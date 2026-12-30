// «…» marks the first editable part of a template, never saved to a question.
export const latexGroups = [
  { name: '常用', items: [
    ['fraction', '分数', String.raw`\frac{«a»}{b}`],
    ['root', '根式', String.raw`\sqrt{«x»}`],
    ['power', '上标', '«x»^{2}'],
    ['subscript', '下标', '«a»_{n}'],
    ['brackets', '括号', String.raw`\left(«x»\right)`],
    ['absolute', '绝对值', String.raw`\left|«x»\right|`],
    ['inline', '行内公式', '«x»', 'inline'],
    ['display', '独立公式', '«x»', 'display'],
  ] },
  { name: '运算与关系', items: [
    ['times', '× 乘号', String.raw`\times `],
    ['divide', '÷ 除号', String.raw`\div `],
    ['pm', '± 正负号', String.raw`\pm `],
    ['cdot', '· 点乘', String.raw`\cdot `],
    ['le', '≤ 小于等于', String.raw`\le `],
    ['ge', '≥ 大于等于', String.raw`\ge `],
    ['ne', '≠ 不等于', String.raw`\ne `],
    ['approx', '≈ 约等于', String.raw`\approx `],
    ['nthroot', 'n 次根式', String.raw`\sqrt[n]{«x»}`],
    ['cases', '分段函数', String.raw`f(x)=\begin{cases}«x^2»,&x\ge 0\\-x,&x<0\end{cases}`],
  ] },
  { name: '集合与逻辑', items: [
    ['in', '∈ 属于', String.raw`\in `],
    ['notin', '∉ 不属于', String.raw`\notin `],
    ['subset', '⊆ 子集', String.raw`\subseteq `],
    ['intersection', '∩ 交集', String.raw`\cap `],
    ['union', '∪ 并集', String.raw`\cup `],
    ['empty', '∅ 空集', String.raw`\varnothing `],
    ['real', 'ℝ 实数集', String.raw`\mathbb{R}`],
    ['integer', 'ℤ 整数集', String.raw`\mathbb{Z}`],
    ['natural', 'ℕ 自然数集', String.raw`\mathbb{N}`],
    ['set', '集合', String.raw`\{«x»\mid x>0\}`],
    ['implies', '⇒ 推出', String.raw`\Rightarrow `],
    ['iff', '⇔ 充要条件', String.raw`\Leftrightarrow `],
  ] },
  { name: '几何与字母', items: [
    ['vector', '向量', String.raw`\overrightarrow{«AB»}`],
    ['angle', '∠ 角', String.raw`\angle «ABC»`],
    ['degree', '度数', String.raw`«90»^{\circ}`],
    ['parallel', '∥ 平行', String.raw`\parallel `],
    ['perp', '⊥ 垂直', String.raw`\perp `],
    ['triangle', '△ 三角形', String.raw`\triangle «ABC»`],
    ['alpha', 'α', String.raw`\alpha `],
    ['beta', 'β', String.raw`\beta `],
    ['theta', 'θ', String.raw`\theta `],
    ['pi', 'π', String.raw`\pi `],
    ['lambda', 'λ', String.raw`\lambda `],
    ['delta', 'Δ', String.raw`\Delta `],
  ] },
  { name: '函数与数列', items: [
    ['sin', 'sin 正弦', String.raw`\sin «x»`],
    ['cos', 'cos 余弦', String.raw`\cos «x»`],
    ['tan', 'tan 正切', String.raw`\tan «x»`],
    ['log', 'log 对数', String.raw`\log_{a}{«x»}`],
    ['ln', 'ln 自然对数', String.raw`\ln «x»`],
    ['sum', '求和', String.raw`\sum_{n=1}^{N} «a_n»`],
    ['limit', '极限', String.raw`\lim_{x\to 0} «f(x)»`],
    ['integral', '积分', String.raw`\int_{a}^{b} «f(x)»\,\mathrm{d}x`],
    ['infinity', '∞ 无穷', String.raw`\infty `],
    ['dots', '… 省略号', String.raw`\cdots `],
    ['binomial', '组合数', String.raw`\binom{«n»}{m}`],
  ] },
];

function escaped(text, index) {
  let count = 0;
  while (index > 0 && text[--index] === '\\') count++;
  return count % 2 === 1;
}

// Match the four delimiter styles supported by the renderer, including drafts
// with an unfinished closing delimiter.
function mathRanges(text) {
  const ranges = [];
  for (let i = 0; i < text.length; i++) {
    if (escaped(text, i)) continue;
    const open = ['$$', '\\[', '\\(', '$'].find(token => text.startsWith(token, i));
    if (!open) continue;
    const close = open === '\\[' ? '\\]' : open === '\\(' ? '\\)' : open;
    let end = i + open.length;
    while (end < text.length && !(text.startsWith(close, end) && !escaped(text, end))) end++;
    ranges.push({ start: i, contentStart: i + open.length, contentEnd: end, end: Math.min(text.length, end + close.length), open, close });
    i = end + close.length - 1;
  }
  return ranges;
}

export function insertLatex(text, start, end, item) {
  start = Math.max(0, Math.min(start, text.length));
  end = Math.max(start, Math.min(end, text.length));
  const ranges = mathRanges(text);
  const whole = ranges.find(r => r.start === start && r.end === end && end > start && r.contentEnd < r.end);
  const inside = ranges.find(r => start >= r.contentStart && end <= r.contentEnd);
  if (!whole && !inside && ranges.some(r => start < r.end && end > r.start)) {
    return { error: '选区跨过了公式边界，请选中完整公式，或把光标放在公式内。' };
  }
  const selected = whole ? text.slice(whole.contentStart, whole.contentEnd) : text.slice(start, end);
  const [, , template, mode] = item;
  const marker = /«([^»]*)»/.exec(template);
  const replacement = selected || marker?.[1] || '';
  const body = marker ? template.replace(marker[0], () => replacement) : template;
  let before = '', after = '';
  if (!inside) {
    before = mode === 'display' ? '$$' : whole?.open || '$';
    after = mode === 'display' ? '$$' : whole?.close || '$';
  }
  const inserted = before + body + after;
  const selectionStart = start + before.length + (marker ? marker.index : body.length);
  return {
    value: text.slice(0, start) + inserted + text.slice(end),
    selectionStart,
    selectionEnd: selectionStart + (marker ? replacement.length : 0),
  };
}
