import { inspectWordMetafile } from './wordSymbols';
import { loadCropImage } from './diagrams';

// Answer keys often put several blanks in a single formula image, separated
// only by whitespace. Re-read those images individually after transcription.
export function wordAnswerReferences(pages) {
  const references = new Set();
  let answers = false, fill = false;
  for (const page of pages) for (const line of page.text.split('\n')) {
    if (/参考答案|答案[与及和]解析|答案[与及和]评分|参考解答/.test(line)) answers = true;
    if (!answers) continue;
    if (/填空题/.test(line)) fill = true;
    if (/解答题|选择题/.test(line)) fill = false;
    if (fill) for (const match of line.matchAll(/\[题图\s+(local\/[\w-]+\.(?:emf|wmf|jpg|jpeg|png))\]/g)) references.add(match[1]);
  }
  return references;
}

// Dense MathType documents can have dozens of inline formulas in one paragraph.
// Labelled sheets preserve each reference while keeping image count bounded.
export async function sheetWordImages(pages, { signal, native, load = loadCropImage }) {
  const output = [];
  for (const [index, part] of pages.entries()) {
    if (part.images.length <= 8) { output.push(part); continue; }
    const images = [], labels = new Map();
    let canvas, ctx, x, y, rowHeight;
    const begin = () => {
      canvas = document.createElement('canvas'); canvas.width = 1600; canvas.height = 2200;
      ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1600, 2200);
      x = 0; y = 0; rowHeight = 0;
    };
    const finish = () => {
      if (!y && !rowHeight) return;
      const trimmed = document.createElement('canvas'); trimmed.width = 1600; trimmed.height = y + rowHeight;
      trimmed.getContext('2d').drawImage(canvas, 0, 0);
      const path = native.storeCropped(trimmed.toDataURL('image/jpeg', 0.96).split(',')[1]);
      if (!/^local\/[\w-]+\.jpg$/.test(path)) throw Error('Word 公式图集保存失败');
      images.push(path);
    };
    begin();
    for (const [i, path] of part.images.entries()) {
      if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
      const image = await load(path, signal);
      const cellWidth = image.naturalWidth > 760 || image.naturalHeight > 420 ? 1600 : 800;
      const scale = Math.min(1.5, (cellWidth - 40) / image.naturalWidth, 1900 / image.naturalHeight);
      const w = Math.ceil(image.naturalWidth * scale), h = Math.ceil(image.naturalHeight * scale), height = h + 64;
      if (x + cellWidth > 1600) { y += rowHeight; x = 0; rowHeight = 0; }
      if (y + height > 2200) { finish(); begin(); }
      const label = `图 ${index + 1}-${i + 1}`; labels.set(path, label);
      ctx.fillStyle = '#1456b8'; ctx.font = 'bold 26px sans-serif'; ctx.fillText(label, x + 20, y + 30);
      ctx.drawImage(image, x + 20, y + 44, w, h);
      x += cellWidth; rowHeight = Math.max(rowHeight, height);
    }
    finish();
    if (images.length > 8) throw Error('Word 单段题图过多，请拆分后导入');
    const text = [...labels].reduce((s, [from, to]) => s.split(from).join(to), part.text);
    output.push({ ...part, text: '以下图号对应附图中的蓝色标签；标签不是原题内容。\n' + text, images,
      ...(part.signChecks ? { signChecks: part.signChecks.map(s => ({ ...s, reference: labels.get(s.path) || s.reference })) } : {}) });
  }
  return output;
}

// Convert stored OLE equation previews locally before supplying them to a vision API.
export async function prepareWordMedia(doc, { signal, native = window.Native, onProgress = () => {}, read = async path => {
  const response = await fetch(path, { signal });
  if (!response.ok) throw Error('无法读取 Word 公式预览');
  return response.arrayBuffer();
}, convert = inspectWordMetafile } = {}) {
  if (!['doc', 'docx'].includes(doc?.format)) return doc;
  const check = () => { if (signal?.aborted) throw new DOMException('已取消', 'AbortError'); };
  const paths = [...new Set(doc.pages.flatMap(p => p.images))];
  const answerReferences = wordAnswerReferences(doc.pages);
  const map = new Map(), glyphNotes = new Map(), glyphEvidence = new Map(), signChecks = new Map();
  for (const path of paths) {
    check();
    if (!/^local\/[\w-]+\.(emf|wmf)$/.test(path)) continue;
    onProgress('正在转换 Word 公式与矢量题图…');
    const bytes = await read(path);
    if (bytes.byteLength > 8 * 1024 * 1024) throw Error('Word 矢量题图过大');
    const converted = await convert(bytes, { maxWidth: 2200, maxHeight: 2200, maxCanvasDimension: 2200, dpiScale: 3, maxRecords: 100000, quality: 0.95 });
    const image = typeof converted === 'string' ? converted : converted?.image;
    check();
    if (!image?.startsWith('data:image/jpeg;base64,')) throw Error('无法转换此 Word 公式预览，请检查原件中的公式');
    const saved = native.storeCropped(image.split(',')[1]);
    if (!/^local\/[\w-]+\.jpg$/.test(saved)) throw Error('Word 公式预览保存失败');
    map.set(path, saved);
    if (Array.isArray(converted?.glyphs)) {
      const glyphs = JSON.stringify(converted.glyphs.join('').replace(/[\uE000-\uF8FF]/g, ''));
      if (glyphs.length <= 600) glyphEvidence.set(path, glyphs);
      if (converted.glyphs.length && glyphs.length <= 600) glyphNotes.set(path, `[矢量图 ${saved} 的原始字形绘制片段（不是阅读顺序）：${glyphs}]`);
      const signedCoordinate = /[A-Z]/.test(glyphs) && /[,，]/.test(glyphs) && /[-−]/.test(glyphs);
      const absoluteInequality = /[|∣]/.test(glyphs) && /[<>≤≥]/.test(glyphs);
      // Dense equality chains often juxtapose a small fractional coefficient
      // and a larger fraction. Packed sheets can make their scopes ambiguous.
      const denseEquality = (glyphs.match(/=/g) || []).length >= 2 && (glyphs.match(/\d/g) || []).length >= 8;
      const comparisonChain = (glyphs.match(/[<>≤≥]/g) || []).length >= 2;
      if (glyphs.length <= 600 && (signedCoordinate || absoluteInequality || denseEquality || comparisonChain || converted.scriptLayout)) signChecks.set(path, { path: saved, reference: saved, glyphs,
        context: [denseEquality && '连续等式；逐根分数线核对作用范围，并排分式可能是整个分式的乘积，不能把外侧系数并入后一分式的分子首项', comparisonChain && '连锁不等式；逐个核对比较符号是否含等号，≤、≥不能漏读成<、>，相邻公式的端点开闭不能互相套用', converted.scriptLayout && '多层上下标；依据每个字形的高度和字号区分主行、上标、下标及下标的下标。主行的加减项不能移入下标，上标不能移到下标内部；保留原图加减号，不得参照相邻公式或证明结论改成更合理的下标'].filter(Boolean).join('；') });
    }
    if (converted?.sourceWarnings?.length) {
      const sourceWarning = converted.sourceWarnings.join(' ');
      glyphNotes.set(path, (glyphNotes.get(path) || '') + `\n[原卷字形缺损 ${saved}：${sourceWarning} 必须在对应题目的 uncertainty 中保留此疑点。]`);
      signChecks.set(path, { path: saved, reference: saved, glyphs: JSON.stringify(converted.glyphs.join('')).slice(0, 600), sourceWarning, context: sourceWarning });
    }
  }
  for (const path of answerReferences) if (!signChecks.has(path)) {
    const saved = map.get(path) || path;
    signChecks.set(path, { path: saved, reference: saved, glyphs: glyphEvidence.get(path) || '', context: '填空题参考答案；注意同图内可能有多个以空白分隔的答案，分数左侧的短横线可能是负号，不能漏掉' });
  }
  check();
  const pages = doc.pages.map(p => {
    let text = [...map].reduce((text, [from,to]) => text.split(from).join(to), p.text);
    for (const path of new Set(p.images)) {
      const note = glyphNotes.get(path);
      if (note && text.length + note.length + 1 <= 24000) text += '\n' + note;
    }
    return { ...p, images: p.images.map(path => map.get(path) || path), text,
      signChecks: [...new Set(p.images)].filter(path => signChecks.has(path)).map(path => signChecks.get(path)) };
  });
  return { ...doc, pages: await sheetWordImages(pages, { signal, native }) };
}
