// Recognize a complete ordered choice list only; leave other question text intact.
export function splitChoices(value) {
 const text=String(value??'');
 const masked=text.replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$(?:\\.|[^$])*\$/g,m=>'#'.repeat(m.length));
 const marks=[...masked.matchAll(/(?:^|[\s\u3000])(?:([A-D])[.．、]|[（(]([A-D])[）)])\s*/g)];
 if(marks.length!==4 || marks.map(m=>m[1]||m[2]).join('')!=='ABCD') return {stem:text,options:[]};
 const options=marks.map((m,i)=>({label:m[1]||m[2],text:text.slice(m.index+m[0].length,i<3?marks[i+1].index:text.length).trim()}));
 if(options.some(o=>!o.text))return {stem:text,options:[]};
 return {stem:text.slice(0,marks[0].index).trim(),options};
}
// Old image/PDF imports could put recognition notes in evidence. Hide only
// recognizable process sentences, retaining mathematical explanations and the
// original saved text/history. New imports no longer write this field at all.
const recognitionNotes = [
 /^(?:原?图(?:片)?|照片|截图|扫描件)(?:中)?(?:显示|包含|为|是|可见)[\s\S]*(?:第\s*[\d一二三四五六七八九十]+\s*题|选项|题干|小问)/,
 /^(?:[A-HＡ-Ｈ]\s*)?(?:选项|题干|题目|文字|文本|内容)[\s\S]*(?:跨页|拼接|扫描|模糊|缺字|截断|辨认|清晰)/,
 /^(?:原?图(?:片)?|照片|截图|扫描件)[\s\S]*(?:模糊|清晰|缺字|截断|无法识别)/,
 /^(?:(?:已|成功|可以|可|能够|但可)\s*)?(?:识别|转录|拼接|读取|辨认)[\s\S]*(?:成功|完整|完成|清晰|无误)/,
];
export function visibleEvidence(value, imported = false){
 const text = String(value??'').replaceAll('按原题内容初步标注，实际解法及标签需要教师复核。','');
 if (!imported) return text.trim();
 return text.replace(/[^\n。！？；]+[。！？；]?/g, sentence => {
  // A genuine classification or solution may itself refer to the picture.
  if (/(?:考查|考察|利用|运用|解法|定理|公式)/.test(sentence)) return sentence;
  return recognitionNotes.some(pattern => pattern.test(sentence.trim())) ? '' : sentence;
 }).trim();
}
// Hide the legacy review preamble without altering saved solutions or history.
export function visibleConfirmedAnalysis(value){
 return String(value??'').replace(/^\s*AI逐题复核解析(?:（[^）\r\n]*）|\([^\)\r\n]*\))?\s*[:：]\s*/, '');
}
