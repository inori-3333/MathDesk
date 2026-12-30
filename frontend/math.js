import {mathjax} from 'mathjax-full/js/mathjax.js';
import {TeX} from 'mathjax-full/js/input/tex.js';
import {SVG} from 'mathjax-full/js/output/svg.js';
import {liteAdaptor} from 'mathjax-full/js/adaptors/liteAdaptor.js';
import {RegisterHTMLHandler} from 'mathjax-full/js/handlers/html.js';
import {AllPackages} from 'mathjax-full/js/input/tex/AllPackages.js';
import {STATE} from 'mathjax-full/js/core/MathItem.js';
import {TEXCLASS} from 'mathjax-full/js/core/MmlTree/MmlNode.js';
const adaptor=liteAdaptor(); RegisterHTMLHandler(adaptor);
// All fonts and approved extensions are bundled. No loader, HTML or URL commands.
const packages=AllPackages.filter(x=>!['autoload','require','html','noerrors','noundefined','configmacros','tagformat'].includes(x));
const tex=new TeX({packages,maxBuffer:20000,maxMacros:1000,formatError:(_jax,error)=>{throw error;}});
const doc=mathjax.document('',{InputJax:tex,OutputJax:new SVG({fontCache:'none'})});
export const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cache=new Map();
const mathMetrics = {em: 16, ex: 8, containerWidth: 640};

function convertFormula(source, display, end = STATE.LAST) {
 if(source.length>20000)throw Error('公式过长，请拆分');
 if(/\\(?:href|url|style|class|cssId|require|includegraphics|html\w*)\b/.test(source))throw Error('公式包含不支持的外部资源或网页命令');
 tex.reset();
 return doc.convert(source, {...mathMetrics, display, end});
}

function checkedSVG(node) {
 const html=adaptor.outerHTML(node);
 if(/data-mjx-error|data-mml-node="merror"/.test(html))throw Error('公式语法有误');
 if(/data-mjx-unknown/.test(html))throw Error('公式含未覆盖的字形，请核对原题');
 return html;
}

export function formula(source,display=false){
 const key=display+'|'+source;if(cache.has(key))return cache.get(key);
 const html=checkedSVG(convertFormula(source,display));
 if(cache.size>=300)cache.delete(cache.keys().next().value);cache.set(key,html);return html;
}

// Break only between outer math atoms. Fractions, scripts, fenced groups and
// environments have their own subtrees and are kept intact.
function mathBreaks(nodes) {
 const breaks = [];
 const fences = [];
 for (const [index, node] of nodes.entries()) {
  if (!node.isEmbellished) continue;
  const operator = node.coreMO();
  const symbol = operator.getText();
  const kind = node.texClass;
  // Plain parentheses and absolute-value bars are siblings in MathJax's tree.
  if (kind === TEXCLASS.OPEN) fences.push('paired');
  else if (kind === TEXCLASS.CLOSE) {
   if (fences[fences.length - 1] !== 'paired') return [];
   fences.pop();
  }
  else if (symbol === '|' || symbol === '‖') {
   if (fences[fences.length - 1] === symbol) fences.pop();
   else fences.push(symbol);
  } else if (index > 0 && !fences.length && (kind === TEXCLASS.REL || kind === TEXCLASS.BIN)) {
   breaks.push({index, relation: kind === TEXCLASS.REL});
  }
 }
 return fences.length ? [] : breaks;
}

export function wrapFormula(source, display, widthEx, heightEx) {
 const root = convertFormula(source, display, STATE.COMPILED);
 const nodes = root.childNodes[0].childNodes;
 root.setTeXclass(null);
 const breaks = mathBreaks(nodes);
 if (!breaks.length) return null;
 breaks.push({index: nodes.length});

 const output = doc.outputJax;
 const xHeight = output.font.params.x_height;
 const maxWidth = widthEx * xHeight;
 const maxHeight = heightEx * xHeight;
 const item = new doc.options.MathItem(source, tex, display);
 item.setMetrics(mathMetrics.em, mathMetrics.ex, mathMetrics.containerWidth, 1000000, 1);
 const {factory} = root;
 const attributes = root.attributes.getAllAttributes();
 const displaystyle = root.attributes.get('displaystyle');
 const indent = '0.75em';
 const rowSpacing = 0.35;
 const rows = [];
 let start = 0, nextBreak = 0, height = 0;
 while (start < nodes.length) {
  let lastFit, lastRelation;
  for (let i = nextBreak; i < breaks.length; i++) {
   const point = breaks[i];
   const children = nodes.slice(start, point.index).map(node => node.copy());
   if (start) children.unshift(factory.create('mspace', {width: indent}));
   item.root = factory.create('math', attributes, children);
   item.root.setInheritedAttributes();
   const box = output.getBBox(item, doc);
   if (box.w > maxWidth) break;
   lastFit = {i, children, box};
   if (point.relation && box.w >= maxWidth / 2) lastRelation = lastFit;
  }
  if (!lastFit) return null;
  const {i, children, box} = lastFit.i === breaks.length - 1 ? lastFit : lastRelation || lastFit;
  height += box.h + box.d + (rows.length ? rowSpacing : 0);
  if (height > maxHeight) return null;
  rows.push(factory.create('mtr', {}, [factory.create('mtd', {}, children)]));
  start = breaks[i].index;
  nextBreak = i + 1;
 }
 if (rows.length < 2) return null;

 const table = factory.create('mtable', {columnalign: 'left', rowspacing: `${rowSpacing}em`, displaystyle}, rows);
 item.root = factory.create('math', attributes, [table]);
 item.root.setInheritedAttributes();
 return checkedSVG(output.typeset(item, doc));
}

export function splitMath(value){
 const text=String(value??''),parts=[];let pos=0,plain='';
 const flush=()=>{if(plain){parts.push({text:plain});plain='';}};
 while(pos<text.length){
  if(text.startsWith('\\$',pos)){plain+='$';pos+=2;continue;}
  const open=text.startsWith('$$',pos)?'$$':text.startsWith('\\[',pos)?'\\[':text.startsWith('\\(',pos)?'\\(':text[pos]==='$'?'$':null;
  if(!open){plain+=text[pos++];continue;}
  const close=open==='\\['?'\\]':open==='\\('?'\\)':open;
  let end=pos+open.length;
  while((end=text.indexOf(close,end))>=0){let bs=0;for(let j=end-1;j>=0&&text[j]==='\\';j--)bs++;if(bs%2===0)break;end+=close.length;}
  flush();
  if(end<0){parts.push({text:text.slice(pos),error:'公式定界符未闭合'});break;}
  parts.push({math:text.slice(pos+open.length,end),display:open==='$$'||open==='\\['});pos=end+close.length;
 }
 flush();return parts;
}
export function renderMath(value,{inlineMath=false}={}){
 let errors=[];
 // Protect whole math runs before scanning tables: absolute-value bars and
 // multiline matrices belong to formulas, never to table cell boundaries.
 let prefix='\uE000';while(String(value??'').includes(prefix))prefix+='\uE000';
 const runs=[];
 const protectedText=splitMath(value).map(p=>{
  if(p.math===undefined&&!p.error)return p.text;
  let html;
  try{if(p.error)throw Error(p.error);const display=p.display&&!inlineMath;html=`<span class="math-expression${display?' math-display':''}" role="math" aria-label="${escapeHTML(p.math)}">${formula(p.math,display)}</span>`;}
  catch(e){errors.push(e.message);html=`<span class="math-error" role="alert">公式待修正：${escapeHTML(e.message)}<code>${escapeHTML(p.math??p.text)}</code></span>`;}
  return prefix+(runs.push(html)-1)+'\uE001';
 }).join('');
 const renderText=text=>escapeHTML(text).replace(new RegExp(prefix+'(\\d+)\uE001','g'),(_,index)=>runs[Number(index)]);
 const row=line=>{
  const text=line.trim();if(!text.startsWith('|')||!text.endsWith('|'))return null;
  const cells=[''];for(let i=0;i<text.length;i++){
   if(text[i]==='\\'&&text[i+1]==='|'){cells[cells.length-1]+='|';i++;}
   else if(text[i]==='|')cells.push('');else cells[cells.length-1]+=text[i];
  }
  if(cells[0].trim()||cells[cells.length-1].trim())return null;
  return cells.slice(1,-1).map(cell=>cell.trim());
 };
 const lines=protectedText.split('\n'),output=[];let plain=[];
 for(let i=0;i<lines.length;){
  const header=row(lines[i]);let end=i+1,rows=header?[header]:[];
  if(header?.length>=2)while(end<lines.length){const next=row(lines[end]);if(!next)break;rows.push(next);end++;}
  const separator=!!rows[1]&&rows[1].length===header?.length&&rows[1].every(cell=>/^:?-{3,}:?$/.test(cell));
  const implicit=header?.some(cell=>/[\u3400-\u9fff]/.test(cell)||cell.includes(prefix));
  if(header?.length>=2&&rows.length>=(separator?3:2)&&(separator||implicit)&&rows.every(cells=>cells.length===header.length)){
   if(plain.length){output.push(renderText(plain.join('\n')+'\n'));plain=[];}
   const body=rows.slice(separator?2:1);
   output.push('<div class="math-table-wrap" role="region" aria-label="可横向滚动的表格" tabindex="0"><table class="math-table"><thead><tr>'+header.map(cell=>'<th scope="col">'+renderText(cell)+'</th>').join('')+'</tr></thead><tbody>'+body.map(cells=>'<tr>'+cells.map(cell=>'<td>'+renderText(cell)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(end<lines.length?'\n':''));
   i=end;
  }else if(header?.length>=2&&rows.length>=2){plain.push(...lines.slice(i,end));i=end;}
  else{plain.push(lines[i]);i++;}
 }
 if(plain.length)output.push(renderText(plain.join('\n')));
 return {html:output.join(''),errors};
}
export const mathCSS=`.math-text{white-space:pre-wrap;overflow-wrap:anywhere;min-width:0;line-height:1.9}.math-table-wrap{max-width:100%;overflow-x:auto;overscroll-behavior-x:contain;margin:8px 0;white-space:normal}.math-table{border-collapse:collapse;min-width:100%;width:max-content;line-height:1.6}.math-table th,.math-table td{border:1px solid #ccd3df;padding:7px 10px;text-align:center;vertical-align:middle;min-width:3em}.math-table th{font-weight:600;background:#f3f6fa;max-width:8em;white-space:normal}.math-table td{white-space:nowrap}.math-table .math-expression{max-width:none}.math-table-wrap:focus-visible{outline:2px solid #2b66ce;outline-offset:2px}.math-expression{display:inline-block;max-width:100%;overflow-x:auto;overflow-y:hidden;vertical-align:middle;padding:3px 1px}.math-expression mjx-container{display:inline-block;margin:0!important;white-space:normal}.math-expression svg{max-width:none;height:auto;overflow:visible}.math-display{display:block;padding:8px 0;text-align:center}.math-error{display:block;color:#a52619;background:#fff2ee;padding:8px;border:1px solid #e9b4a9;white-space:normal}.math-error code{display:block;white-space:pre-wrap}.math-preview{padding:12px;background:#f7f9fc;border:1px solid #dce3ed;border-radius:8px;margin:8px 0 16px}`;
