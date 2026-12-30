import { exportFonts } from './fontSettings';
import {formula, splitMath, wrapFormula, escapeHTML as esc} from './math';
import {exportImagePaths, answerImagePaths, analysisImagePaths} from './diagrams';

// The same physical measurements drive HTML and the Android DOCX writer.
export const exportLayout = Object.freeze({width: 174 * 96 / 25.4, line: 24, imageHeight: 190 * 96 / 25.4, diagramHeight: 85 * 96 / 25.4});
const sectionTitles = ['题目', '集中答案', '解析'];
const legacyTitles = ['一、题目', '二、集中答案', '三、题目与解析'];
const sectionKeys = ['questions', 'answers', 'analysis'];

export function selectedExportContent(content) {
  if (Array.isArray(content)) return sectionKeys.filter(key => content.includes(key));
  if (content === 'questions') return ['questions'];
  if (content === 'answers') return ['questions', 'answers'];
  return [...sectionKeys];
}

function exportSections(content) {
  const legacy = !Array.isArray(content);
  return selectedExportContent(content).map(key => {
    const section = sectionKeys.indexOf(key);
    return {
      title: (legacy ? legacyTitles : sectionTitles)[section],
      stem: section === 0 || (legacy && section === 2),
      answer: section === 1 || (legacy && section === 2),
      analysis: section === 2,
      blank: section === 0,
    };
  });
}
const fields = ['stem', 'answer', 'analysis', 'confirmedAnalysis'];
const normalize = value => String(value ?? '').replace(/\r\n?/g, '\n');
// Older transcriptions can contain literal newline escapes in prose.
const proseNewlines = text => text.replace(/(?<!\\)((?:\\\\)*)\\(?:r\\)?n/g, '$1\n');
const spacing = value => Math.max(0, Math.min(10, Math.floor(Number(value) || 0)));
const keepTogether = q => fields.reduce((n, key) => n + normalize(q[key]).length, 0) < 1800 && exportImagePaths(q).length + answerImagePaths(q).length + analysisImagePaths(q).length <= 1;
const exportStem = q => q.contentMode === 'source-image' && !q.showTranscription ? '' : q.stem;
// Protect complete formulas before recognizing option/subquestion labels.
// Keep the original delimiters and source text for editable Markdown exports.
export function formatExportStem(value, markdown = false) {
  const source = normalize(value).trim(), formulas = [];
  let token = '\uE000';
  while (source.includes(token)) token += '\uE000';
  let text = '', pos = 0;
  while (pos < source.length) {
    if (source.startsWith('\\$', pos)) { text += source.slice(pos, pos + 2); pos += 2; continue; }
    const open = ['$$', '\\[', '\\(', '$'].find(mark => source.startsWith(mark, pos));
    if (!open) { text += source[pos++]; continue; }
    const close = open === '\\[' ? '\\]' : open === '\\(' ? '\\)' : open;
    let end = pos + open.length;
    while ((end = source.indexOf(close, end)) >= 0) {
      let slashes = 0;
      for (let j = end - 1; j >= 0 && source[j] === '\\'; j--) slashes++;
      if (slashes % 2 === 0) break;
      end += close.length;
    }
    if (end < 0) { text += source.slice(pos); break; }
    text += token + formulas.push(source.slice(pos, end + close.length)) + '\uE001';
    pos = end + close.length;
  }
  if (!markdown) text = proseNewlines(text);
  const separate = (pattern, first) => {
    const labels = [...text.matchAll(pattern)];
    const start = labels.findIndex(m => (m[1] || m[2]) === first);
    if (start < 0) return;
    const sequence = [labels[start]];
    for (const m of labels.slice(start + 1)) {
      if ((m[1] || m[2]).charCodeAt(0) !== first.charCodeAt(0) + sequence.length) break;
      sequence.push(m);
    }
    if (sequence.length < 2) return;
    for (const m of sequence.reverse()) {
      const before = text.slice(0, m.index).replace(/[ \t\u3000]+$/, '');
      text = before + (before && !before.endsWith('\n') ? '\n' : '') + text.slice(m.index);
    }
  };
  separate(/(?<![A-Za-z])(?:[（(]([A-H])[）)]|([A-H])[.．、])/g, 'A');
  separate(/[（(]([1-9])[）)]/g, '1');
  if (markdown) text = text.replace(/([^\n])\n(?=[^\n])/g, '$1  \n');
  return text.replace(new RegExp(token + '(\\d+)\uE001', 'g'), (_, n) => formulas[Number(n) - 1]);
}
function imageData(path) {
  const data = globalThis.Native?.dataImage(path);
  if (!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(data)) throw Error('题目或答案图片读取失败，无法导出');
  return data;
}
function solutionHTML(paths, label) {
  return paths.map(path => `<div class="question-image"><img src="${imageData(path)}" alt="${label}"></div>`).join('');
}

function measureMathSVG(html, pixelsPerEx) {
  // Stretchy delimiters contain nested SVGs; a non-greedy regex truncates them.
  const start = html.indexOf('<svg '), end = html.lastIndexOf('</svg>');
  const svg = start >= 0 && end > start ? html.slice(start, end + 6) : '';
  if (!svg) throw Error('公式无法生成，请检查公式内容');
  const width = Number(svg.match(/\bwidth="([\d.]+)ex"/)?.[1]) * pixelsPerEx;
  const height = Number(svg.match(/\bheight="([\d.]+)ex"/)?.[1]) * pixelsPerEx;
  const depth = Math.max(0, -Number(svg.match(/vertical-align:\s*([\d.-]+)ex/)?.[1] || 0) * pixelsPerEx);
  if (![width, height].every(n => Number.isFinite(n) && n > 0)) throw Error('公式尺寸无效');
  return {svg, width, height, depth};
}

// Both print formats use the same wrapped SVG and keep the original LaTeX.
function mathAsset(source, display, fontSize) {
  const pixelsPerEx = 8 * fontSize / 12;
  let {svg, width, height, depth} = measureMathSVG(formula(source, display), pixelsPerEx);
  const ownLine = width > exportLayout.width;
  let wrapped = false;
  if (ownLine) {
    const candidate = wrapFormula(source, display, exportLayout.width / pixelsPerEx, exportLayout.imageHeight / pixelsPerEx);
    if (candidate) {
      const measured = measureMathSVG(candidate, pixelsPerEx);
      if (measured.width <= exportLayout.width && measured.height <= exportLayout.imageHeight) {
        ({svg, width, height, depth} = measured);
        wrapped = true;
      }
    }
  }
  const scale = Math.min(1, exportLayout.width / width);
  if (scale < 2 / 3) throw Error('公式过宽，无法自动换行并在 A4 中清晰显示，请调整公式排版后重试');
  if (height * scale > exportLayout.imageHeight) throw Error('公式过高，请拆分后导出');
  const w = width * scale, h = height * scale, d = depth * scale;
  svg = svg.replace(/\bwidth="[^"]*"/, `width="${w}px"`).replace(/\bheight="[^"]*"/, `height="${h}px"`)
    .replace(/\sstyle="[^"]*"/, '').replace('<svg ', `<svg style="vertical-align:-${d}px;color:#000;overflow:visible" `);
  return {svg, width:w, height:h, depth:d, source, display: display || ownLine, ownLine, wrapped};
}

function parts(value) {
  const result = splitMath(normalize(value));
  if (result.some(p => p.error)) throw Error('导出中止：公式定界符未闭合');
  for (const part of result) {
    if (part.text !== undefined) part.text = proseNewlines(part.text);
  }
  return result;
}

// Explicit input newlines become paragraphs; display math gets its own centered
// block, without the spurious blank lines caused by HTML <p> auto-closing.
function richHTML(value, prefix = '', fontSize = 12) {
  const blocks = [];
  let inline = esc(prefix);
  const flush = (empty = false) => {
    if (inline || empty) blocks.push({html: `<p class="text-line">${inline || '<br>'}</p>`, text: Boolean(inline.trim())});
    inline = '';
  };
  const parsed = parts(value);
  let previousDisplay = false;
  for (let i = 0; i < parsed.length; i++) {
    const part = parsed[i];
    if (part.math !== undefined) {
      const a = mathAsset(part.math, part.display, fontSize);
      const punctuation = !a.display ? (parsed[i + 1]?.text || '').match(/^[，。；：、！？）\],.;:!?]+/)?.[0] || '' : '';
      if (punctuation) parsed[i + 1].text = parsed[i + 1].text.slice(punctuation.length);
      const content = `<span class="math-expression" role="math" aria-label="${esc(a.source)}">${a.svg}${esc(punctuation)}</span>`;
      if (a.display && !a.ownLine && i === 0 && prefix) { inline += content; flush(); }
      else if (a.display) {
        flush();
        const formulaBlock = `<div class="display-math">${content}</div>`;
        if (a.ownLine && blocks[blocks.length - 1]?.text) {
          const lead = blocks.pop().html;
          blocks.push({html: `<div class="keep-formula">${lead}${formulaBlock}</div>`});
        } else blocks.push({html: formulaBlock});
      } else inline += content;
      previousDisplay = a.display;
    } else {
      // A newline adjacent to display math already has a block boundary.
      let value = part.text;
      if (previousDisplay) value = value.replace(/^\n/, '');
      if (parsed[i + 1]?.display) value = value.replace(/\n$/, '');
      value.split('\n').forEach((line, index) => { if (index) flush(true); inline += esc(line); });
      previousDisplay = false;
    }
  }
  flush();
  let output = blocks.map(block => block.html).join('');
  if (prefix && (output.match(/<p /g) || []).length > 1) output = output.replace('class="text-line"', 'class="text-line lead-line"');
  return output;
}

// Keep LaTeX source editable and embed image data so the .md file is portable.
export function paperMarkdown(paper) {
  const images = new Map();
  const figures = (paths, label) => paths.map(path => {
      if (!images.has(path)) {
        const data = imageData(path);
        images.set(path, { id: `mathdesk-image-${images.size + 1}`, data });
      }
      return `![${label}][${images.get(path).id}]`;
    });
  const body = q => [formatExportStem(exportStem(q), true), ...figures(exportImagePaths(q), '题目配图')].filter(Boolean).join('\n\n');
  const sections = exportSections(paper.exportContent).map(({ title, stem, answer, analysis }) => {
    const questions = paper.questions.map((q, i) => {
      const content = [];
      if (stem) content.push(body(q));
      if (answer) content.push(`答案：${normalize(q.answer) || (answerImagePaths(q).length ? '' : '无')}`, ...figures(answerImagePaths(q), '原卷答案'));
      if (analysis) {
        content.push(`原解析：${normalize(q.analysis) || (analysisImagePaths(q).length ? '' : '无')}`, ...figures(analysisImagePaths(q), '原卷解析'));
        if (q.confirmedAnalysis) content.push(`核验解析：${normalize(q.confirmedAnalysis)}`);
      }
      // Indented continuation blocks keep each question a single list item;
      // hard line breaks make options visible in Markdown readers too.
      const value = content.filter(Boolean).join('\n\n');
      const number = `${i + 1}. `;
      return number + value.replace(/\n/g, '\n' + ' '.repeat(Math.max(4, number.length)));
    });
    return [`## ${title}`, ...questions].join('\n\n');
  });
  const refs = [...images.values()].map(({ id, data }) => `[${id}]: ${data}`);
  return [`# ${normalize(paper.title).replace(/\n/g, ' ')}`, ...sections, ...refs].join('\n\n') + '\n';
}

export function paperHTML(paper) {
  const { exportTitleFont: titleFont, exportBodyFont: bodyFont, exportAnswerFont: answerFont } = exportFonts(paper);
  const sections = exportSections(paper.exportContent).map(({ title, stem, answer, analysis, blank }) => {
    const questions = paper.questions.map((q, i) => {
      let body = '';
      let prefix = `${i + 1}. `;
      if (stem) {
        const text = formatExportStem(exportStem(q));
        body += '<div class="question-body">' + (text ? richHTML(text, prefix, bodyFont) : '');
        if (text) prefix = '';
        const paths = exportImagePaths(q);
        body += paths.map(path => {
          const data = imageData(path);
          const number = prefix ? `<span class="image-number">${prefix}</span>` : '';
          prefix = '';
          return `<div class="question-image${number ? ' numbered-image' : ''}${q.contentMode !== 'source-image' && text ? ' diagram' : ''}">${number}<img src="${data}" alt="题目配图"></div>`;
        }).join('');
        if (prefix) { body += richHTML('', prefix, bodyFont); prefix = ''; }
        body += '</div>';
      }
      if (blank) body += `<div class="answer-space" style="height:${spacing(paper.spacing) * exportLayout.line}px"></div>`;
      if (answer) { body += '<div class="answer-content">' + richHTML(q.answer || (answerImagePaths(q).length ? '' : '无'), prefix + '答案：', answerFont) + solutionHTML(answerImagePaths(q), '原卷答案') + '</div>'; prefix = ''; }
      if (analysis) {
        body += '<div class="answer-content">' + richHTML(q.analysis || (analysisImagePaths(q).length ? '' : '无'), prefix + '原解析：', answerFont) + solutionHTML(analysisImagePaths(q), '原卷解析');
        if (q.confirmedAnalysis) body += richHTML(q.confirmedAnalysis, '核验解析：', answerFont);
        body += '</div>';
      }
      return `<article${keepTogether(q) ? ' class="keep-question"' : ''}>${body}</article>`;
    }).join('');
    return `<section><h1>${esc(paper.title)}</h1><h2>${title}</h2>${questions}</section>`;
  }).join('');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
@page{size:A4;margin:18mm}*{box-sizing:border-box}html,body{margin:0;padding:0}body{font:${bodyFont}pt/1.5 "Times New Roman","Songti SC","SimSun","Noto Serif CJK SC",serif;color:#000;width:174mm}h1,h2,h3,p{margin:0}h1{font-size:${titleFont}pt;line-height:1.3;margin-bottom:12pt}h2{font-size:${titleFont * 0.8}pt;line-height:1.3;margin-bottom:12pt}h3{font-size:${bodyFont}pt;line-height:1.5;margin:0 0 6pt}h1,h2,h3{break-after:avoid-page;page-break-after:avoid}section+section{break-before:page}article{margin:0 0 12pt}.keep-question{break-inside:avoid-page;page-break-inside:avoid}.question-body{break-inside:avoid-page;page-break-inside:avoid}.lead-line{break-after:avoid-page;page-break-after:avoid}.text-line{white-space:pre-wrap;overflow-wrap:break-word;orphans:2;widows:2}.math-expression{display:inline-block;vertical-align:baseline;white-space:nowrap;break-inside:avoid;max-width:100%}.math-expression svg{display:inline;max-width:100%;overflow:visible}.display-math{text-align:center;margin:6pt 0;break-inside:avoid;line-height:1}.question-image{margin:6pt 0;break-inside:avoid;line-height:0}.question-image img{width:auto;height:auto;max-width:174mm;max-height:190mm;object-fit:contain}.question-image.diagram img{max-height:85mm}.answer-space{break-inside:auto}.answer-content{font-size:${answerFont}pt}
.numbered-image{display:flex;align-items:flex-start;gap:6px}.image-number{flex:0 0 26px;line-height:1.5}.numbered-image img{max-width:calc(100% - 32px);min-width:0}
.keep-formula{break-inside:avoid-page;page-break-inside:avoid}.keep-formula>.text-line{break-after:avoid-page;page-break-after:avoid}
</style></head><body>${sections}</body></html>`;
}

// Text stays editable; formula paths remain vector SVG in supporting Word
// versions, with a 4x PNG for older Word/WPS readers. No lossy JPEG conversion.
export async function prepareDocx(paper) {
  const out = JSON.parse(JSON.stringify(paper)), memo = new Map();
  Object.assign(out, exportFonts(out));
  out.exportLayout = exportLayout;
  out.spacing = spacing(out.spacing);
  async function render(source, display, fontSize) {
    const key = fontSize + '|' + display + '|' + source;
    if (memo.has(key)) return memo.get(key);
    const result = mathAsset(source, display, fontSize);
    const image = new window.Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(result.svg);
    try { await image.decode(); } catch { throw Error('公式图片无法生成：' + source); }
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(result.width * 4); canvas.height = Math.ceil(result.height * 4);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('公式图片生成失败');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    result.png = canvas.toDataURL('image/png').split(',')[1];
    memo.set(key, result);
    return result;
  }
  const sections = exportSections(out.exportContent);
  const included = {
    stem: sections.some(section => section.stem),
    answer: sections.some(section => section.answer),
    analysis: sections.some(section => section.analysis),
    confirmedAnalysis: sections.some(section => section.analysis),
  };
  for (const q of out.questions) {
    q.exportImages = included.stem ? exportImagePaths(q) : [];
    q.exportAnswerImages = included.answer ? answerImagePaths(q) : [];
    q.exportAnalysisImages = included.analysis ? analysisImagePaths(q) : [];
    q.exportKeepTogether = keepTogether(q);
    q.stem = exportStem(q);
    q.mathRuns = {};
    for (const key of fields.filter(key => included[key])) {
      const runs = [];
      for (const part of parts(key === 'stem' ? formatExportStem(q[key]) : q[key])) runs.push(part.math !== undefined ? await render(part.math, part.display, key === 'stem' ? out.exportBodyFont : out.exportAnswerFont) : {text:part.text});
      q.mathRuns[key] = runs;
    }
  }
  return out;
}
