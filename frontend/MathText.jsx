import {splitChoices} from './questionLayout';
import React,{useMemo,useEffect,useState} from 'react';
import {renderMath} from './math';
export function MathText({text,className='',inlineMath=false}){
 const rendered=useMemo(()=>renderMath(text,{inlineMath}),[text,inlineMath]);
 return <div className={'math-text '+className} dangerouslySetInnerHTML={{__html:rendered.html}}/>;
}
// Compact cards may wrap at top-level math punctuation. Keep the original SVG
// glyphs and their spacing; fractions, roots and grouped expressions stay intact.
function summaryHTML(text) {
 const root=document.createElement('div');
 root.innerHTML=renderMath(text,{inlineMath:true}).html;
 for(const expression of root.querySelectorAll('.math-expression')) {
  const container=expression.firstElementChild,svg=container?.querySelector('svg');
  const math=svg?.querySelector('g[data-mml-node="math"]');
  const viewBox=svg?.getAttribute('viewBox')?.split(/\s+/).map(Number);
  const width=svg?.getAttribute('width')?.match(/^([\d.]+)(.*)$/);
  if(!math || !width || viewBox?.length!==4 || !viewBox.every(Number.isFinite))continue;
  const nodes=[...math.children],cuts=[0];
  // Break after commas and relations, or before binary plus signs. Never split
  // nested formula structures or detach a minus sign from its following number.
  nodes.forEach((node,i)=>{
   if(node.getAttribute('data-mml-node')!=='mo')return;
   const code=node.querySelector('[data-c]')?.getAttribute('data-c');
   if(['2C','3D','3C','3E','2264','2265','2248'].includes(code) && i<nodes.length-1)cuts.push(i+1);
   if(code==='2B' && i>0)cuts.push(i);
  });
  const boundaries=[...new Set([...cuts,nodes.length])].sort((a,b)=>a-b);
  if(boundaries.length<3)continue;
  const positions=nodes.map((node,i)=>{
   const transform=node.getAttribute('transform');
   if(!transform)return i===0 ? 0 : NaN;
   const match=transform.match(/^translate\(([-\d.]+)(?:,|\s)/);
   return match ? Number(match[1]) : NaN;
  });
  positions.push(viewBox[0]+viewBox[2]);
  if(boundaries.some(index=>!Number.isFinite(positions[index])))continue;
  const fragments=[];
  for(let i=0;i<boundaries.length-1;i++) {
   const from=boundaries[i],to=boundaries[i+1],start=positions[from],size=positions[to]-start;
   if(size<=0)break;
   const fragment=container.cloneNode(true),part=fragment.querySelector('svg');
   const fragmentMath=fragment.querySelector('g[data-mml-node="math"]');
   fragmentMath.textContent='';
   nodes.slice(from,to).forEach(node=>fragmentMath.appendChild(node.cloneNode(true)));
   part.setAttribute('viewBox',`${start} ${viewBox[1]} ${size} ${viewBox[3]}`);
   part.setAttribute('width',`${Number(width[1])*size/viewBox[2]}${width[2]}`);
   fragments.push(fragment);
  }
  if(fragments.length!==boundaries.length-1)continue;
  expression.classList.add('math-breakable');
  expression.textContent='';
  fragments.forEach(fragment=>expression.appendChild(fragment));
 }
 return root.innerHTML;
}
export function MathSummary({text, separateChoices=false}) {
 const {stem,options}=useMemo(()=>separateChoices?splitChoices(text):{stem:text,options:[]},[text,separateChoices]);
 const html=useMemo(()=>summaryHTML(stem),[stem]);
 if(!options.length)return <div className="math-text question-summary" dangerouslySetInnerHTML={{__html:html}}/>;
 return <div className="math-text question-summary has-choices">
  <div className="summary-stem" dangerouslySetInnerHTML={{__html:html}}/>
  <div className="summary-choices" role="list" aria-label="选项">
   {options.map(o=><div className="question-choice" role="listitem" key={o.label}><span className="choice-label">{o.label}.</span><MathText className="choice-content" text={o.text}/></div>)}
  </div>
 </div>;
}
export function MathPreview({text}){
 const [value,setValue]=useState(text);
 useEffect(()=>{const id=setTimeout(()=>setValue(text),180);return()=>clearTimeout(id);},[text]);
 return <div className="math-preview"><small>排版预览</small><MathText text={value}/></div>;
}

export function QuestionText({text, children}) {
 const {stem,options}=useMemo(()=>splitChoices(text),[text]);
 return <div className="reading question-typeset">
  <MathText className="question-stem" text={stem}/>
  {children}
  {options.length>0 && <div className="question-choices single-column" role="list" aria-label="选项">
   {options.map(o=><div className="question-choice" role="listitem" key={o.label}><span className="choice-label">{o.label}.</span><MathText className="choice-content" text={o.text}/></div>)}
  </div>}
 </div>;
}
