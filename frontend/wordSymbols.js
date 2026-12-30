import { convertMetafileToSvgTree, svgTreeToString } from 'emf-converter';
import maps from './wordSymbols/mapping.json';
import font from './wordSymbols/font.json';
import privateGlyphs from './wordSymbols/private-glyphs.json';
import varsubsetneqqPath from './wordSymbols/varsubsetneqq.json';
const supportedPrivate = new Set(privateGlyphs);

// Legacy Symbol / MathType glyph codes are not Unicode. Android has no such
// fonts: drawing those bytes with its fallback font silently changes the math.
const cp1252 = new Map([...new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 32 }, (_, i) => i + 128))].map((c, i) => [c.codePointAt(0), i + 128]));
// MathType builds long accents from positioned pieces. These few MT Extra
// private glyphs have no OpenSymbol equivalent; retain their geometry as paths.
function extraPiece(node) {
  const shapes = {
    '1': 'M0 -.3 Q0 -.125 .25 -.125 L1 -.125',
    '2': 'M0 -.125 L.3 -.125 Q.5 -.125 .5 0 Q.5 -.125 .7 -.125 L1 -.125',
    '3': 'M0 -.125 L.75 -.125 Q1 -.125 1 -.3',
    '4': 'M0 -.125 L1 -.125',
    u: 'M0 0 L.42 0',
    r: 'M0 0 L.55 0 M.3 -.16 L.55 0 L.3 .16',
    '»': 'M0 -.25 Q.625 -.75 1.25 -.25',
    '¼': 'M0 -.25 Q.85 -.85 1.7 -.25',
  };
  const d = shapes[node.text]; if (!d) return false;
  const { x = '0', y = '0', 'font-size': size = '16', fill = '#000', transform = '' } = node.attrs;
  node.tag = 'path'; node.attrs = { d, transform: `${transform} translate(${x} ${y}) scale(${size})`, fill: 'none', stroke: fill, 'stroke-width': '.045', 'stroke-linecap': 'round' }; delete node.text;
  return true;
}
export function normalizeWordSymbols(tree, sourceWarnings = []) {
  const visit = (node, inherited = '') => {
    const family = (node.attrs?.['font-family'] || inherited).replace(/["']/g, '').trim().toLowerCase();
    // Euclid Math Two DE is MTCode EA46 (varsubsetneqq), as confirmed
    // by the source equation's MTEF. Preserve its variant glyph geometry.
    if (family === 'euclid math two' && /^[Þ\uF0DE]$/.test(node.text || '')) {
      const { x = '0', y = '0', 'font-size': size = '16', fill = '#000', transform = '' } = node.attrs;
      node.tag = 'path'; node.attrs = { d: varsubsetneqqPath, transform: `${transform} translate(${x} ${y}) scale(${Number(size) / 1000} ${-Number(size) / 1000})`, fill };
      delete node.text; return;
    }
    const table = /^(symbol|euclid symbol|symbol tiger(?: expert)?)$/.test(family) ? maps.symbol : /^(mt extra|euclid extra)$/.test(family) ? maps.extra : family === 'euclid math one' ? { 240: 0x2201 } : null;
    // Symbol's arrowhorizex is a joining bar, not the Unicode fraction ¾.
    // Preserve its baseline/advance as a geometric stroke; fallback fonts lack it.
    if (/^(symbol|euclid symbol|symbol tiger(?: expert)?)$/.test(family) && /^[¾\uF0BE]+$/.test(node.text || '')) {
      const { x = '0', y = '0', 'font-size': size = '16', fill = '#000', transform = '' } = node.attrs;
      const length = [...node.text].length;
      node.tag = 'path'; node.attrs = { d: `M-.06 -.303 H${length + .06}`, transform: `${transform} translate(${x} ${y}) scale(${size})`, fill: 'none', stroke: fill, 'stroke-width': '.056' };
      delete node.text; return;
    }
    if (/^(mt extra|euclid extra)$/.test(family) && extraPiece(node)) return;
    if (node.text && table) {
      node.text = [...node.text].map(c => {
        const code = c.codePointAt(0), byte = code >= 0xf000 && code <= 0xf0ff ? code - 0xf000 : cp1252.get(code) ?? code;
        const mapped = table[byte];
        // The legacy medium-dot operator maps to PUA U+E98F, absent from
        // OpenSymbol. Its Unicode bullet operator keeps the original centred
        // dot; leaving byte 0x67 as Latin g would change vector products.
        if (/^(mt extra|euclid extra)$/.test(family) && byte === 0x67 && mapped === 0xe98f) return '\u2219';
        // MT Extra 0x6e is its authored missing-character marker (MTCode
        // U+FFFD), not Latin n or an underbrace. Preserve it visibly and carry
        // the source defect into the question instead of guessing a symbol.
        if (/^(mt extra|euclid extra)$/.test(family) && byte === 0x6e && mapped === 0xfffd) {
          sourceWarnings.push('原卷公式含缺失字符标记 �（MT Extra 6e）；保留标记所在位置，不得根据上下文猜成字母、运算符或括号。');
          return '\uFFFD';
        }
        if (mapped && (mapped < 0xe000 || supportedPrivate.has(mapped))) return String.fromCodePoint(mapped);
        if (/\s/.test(c) || byte > 255 && code < 0xe000) return c;
        throw Error(`Word 公式包含尚不支持的 ${family} 符号（${byte.toString(16)}），请使用 PDF 导入`);
      }).join('');
      node.attrs = { ...node.attrs, 'font-family': 'MathDeskSymbols' };
    }
    for (const child of node.children || []) visit(child, family);
  };
  visit(tree);
  return tree;
}

export async function inspectWordMetafile(bytes, options) {
  const tree = await convertMetafileToSvgTree(bytes, options);
  if (!tree) return null;
  const sourceWarnings = [];
  normalizeWordSymbols(tree, sourceWarnings);
  // Keep the original glyph runs as auxiliary evidence. Their paint order is
  // not reading order, but case, signs and subscripts must not be guessed from
  // a mathematically plausible neighbouring equation.
  const glyphs = [], runs = [];
  const collect = node => {
    if (node.tag === 'text' && node.text) {
      glyphs.push(node.text);
      const { x, y, 'font-size': size } = node.attrs || {};
      if ([x, y, size].every(v => Number.isFinite(Number(v)))) runs.push({ text: node.text, x: Number(x), y: Number(y), size: Number(size) });
    }
    for (const child of node.children || []) collect(child);
  };
  collect(tree);
  tree.children.unshift({ tag: 'style', attrs: {}, text: `@font-face{font-family:MathDeskSymbols;src:url(${font}) format('truetype');}` });
  const image = new Image(); image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgTreeToString(tree)); await image.decode();
  const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0);
  // Use source geometry only to select risky formulas for an independent read,
  // never to infer their mathematics. Mixed super/subscripts and two subscript
  // levels are easily flattened or "corrected" using neighbouring formulas.
  const scriptLayout = runs.some(main => /[A-Za-z]/.test(main.text) && runs.some(sub =>
    /[A-Za-z]/.test(sub.text) && sub.size < main.size * .85 && sub.x > main.x && sub.y > main.y + main.size * .08 &&
    runs.some(other => other.x >= sub.x && other.size <= sub.size * 1.05 &&
      (other.y < main.y - main.size * .15 || other.size < sub.size * .85 && other.y > sub.y + main.size * .05))));
  return { image: canvas.toDataURL('image/jpeg', options.quality || 0.95), glyphs, scriptLayout, sourceWarnings: [...new Set(sourceWarnings)] };
}

export async function renderWordMetafile(bytes, options) {
  return (await inspectWordMetafile(bytes, options))?.image || null;
}
