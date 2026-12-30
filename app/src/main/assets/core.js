(function(root){
const Methods=typeof module!=='undefined'&&module.exports?require('./method-taxonomy.js'):root.MethodTaxonomy;
const Search=typeof module!=='undefined'&&module.exports?require('./search.js'):root.QuestionSearch;
const validateDiagrams=q=>{
 if(q.diagrams===undefined)return;
 if(!Array.isArray(q.diagrams)||q.diagrams.length>8)throw Error("配图结构无效，最多 8 张");
 const image=p=>typeof p==='string'&&/^(local|questions)\/[A-Za-z0-9][A-Za-z0-9_.-]*\.(jpg|png)$/.test(p);
 for(const d of q.diagrams){const b=d?.bounds;if(!d||!image(d.path)||!image(d.source)||!Array.isArray(b)||b.length!==4||b.some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0||n>1000)||b[2]-b[0]<5||b[3]-b[1]<5)throw Error("配图路径或裁剪范围无效");}
};
const HandoutMistakes=typeof module!=='undefined'&&module.exports?require('./handout-mistakes.js'):root.HandoutMistakes;
const C={
 validateState:s=>{if(s.schema!==1||!Array.isArray(s.questions)||!Array.isArray(s.papers)||!Array.isArray(s.basket)||!Array.isArray(s.sources))throw Error("题库格式无效");const path=p=>{if(typeof p!=="string"||! /^(questions|sources|local)\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(p))throw Error("附件路径无效")};const qcheck=q=>{if(!/^[A-Za-z0-9_-]+$/.test(q.id)||!Array.isArray(q.tags)||!Array.isArray(q.methods)||!Array.isArray(q.images)||typeof q.stem!=="string")throw Error("题目结构无效");q.images.forEach(path);["answerImages","analysisImages"].forEach(key=>{if(q[key]!==undefined){if(!Array.isArray(q[key]))throw Error("答案图片结构无效");q[key].forEach(p=>{path(p);if(!/^(local|questions)\/[A-Za-z0-9][A-Za-z0-9_.-]*\.(jpg|png)$/.test(p))throw Error("答案解析图片路径无效")})}});if(q.sourceContextImages!==undefined){if(!Array.isArray(q.sourceContextImages))throw Error("参考图片结构无效");q.sourceContextImages.forEach(path)}validateDiagrams(q);if(q.sourcePath)path(q.sourcePath);if(q.answerSourcePath)path(q.answerSourcePath);(q.history||[]).forEach(h=>qcheck(h.value));};s.questions.forEach(qcheck);if(s.stagedQuestions!==undefined){if(!Array.isArray(s.stagedQuestions))throw Error("暂存区格式无效");s.stagedQuestions.forEach(qcheck);}s.papers.forEach(p=>p.questions.forEach(qcheck));HandoutMistakes.validateHandoutMistakes(s.handoutMistakes,qcheck);s.sources.forEach(x=>{if(!/^[A-Za-z0-9_-]+$/.test(x.id))throw Error("资料编号无效");path(x.path)});return s},
 reviewStatus:q=>q?.reviewUpdateAvailable?'pending':q?.review?.status==='issue'?'issue':q?.review?.status==='error'?'error':q?.review?.status==='passed'?'passed':'pending',
 reviewWarning:qs=>qs.map((q,i)=>({status:C.reviewStatus(q),number:i+1})).filter(q=>['issue','error'].includes(q.status)).map(q=>`第 ${q.number} 题（${q.status==='issue'?'存疑':'错误'}）`).join('、'),
 paperDate:(date=new Date())=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-'),
 nextPaperNumber:(s,date=new Date())=>{const day=C.paperDate(date);return Math.max(s.paperCounters?.[day]||0,...s.papers.filter(p=>C.paperDate(new Date(p.at))===day).map(p=>p.dailyNumber||Number(p.title?.match(new RegExp('^'+day+'-(\\d+)$'))?.[1])||0),s.papers.filter(p=>C.paperDate(new Date(p.at))===day).length)+1},
 nextPaperTitle:(s,date=new Date())=>(typeof s.settings?.defaultPaperTitle==='string'&&s.settings.defaultPaperTitle.trim())||C.paperDate(date)+'-'+C.nextPaperNumber(s,date),
 uid:()=>Date.now().toString(36)+Math.random().toString(36).slice(2,9),
 tags:s=>[...new Set(String(s||'').split(/[,，;；\n]/).map(x=>x.trim()).filter(Boolean))],
 specialNumber:Search.specialNumber,
 filter:(qs,f={},settings={})=>{const query=String(f.query||'').trim();const matches=f.aiSearch&&query?q=>f.aiMatch?.query===query&&Search.matchesCatalog(q,f.aiMatch.criteria):Search.questionMatcher(query,qs);return qs.filter(q=>!q.deleted&&(!settings.hideSpecialNumbers||f.includeSpecialNumbers===true||!C.specialNumber(q))&&(!f.kind||q.kind===f.kind)&&(!f.year||String(q.year)===String(f.year))&&(!f.region||q.region===f.region)&&(!f.exam||q.exam===f.exam)&&(!f.type||q.type===f.type)&&(!f.tag||(q.tags||[]).includes(f.tag))&&(!f.method||Methods.matchesMethod(q,f.method))&&(!f.status||(f.status==='已确认'?q.verified:f.status==='待校对'?!q.verified:C.reviewStatus(q)===({'已通过':'passed','未核验':'pending','存疑':'issue','有错误':'error','已核验通过':'passed','未核验或核验后存疑':'pending','核验发现有错误':'error'}[f.status]||f.status)))&&matches(q))},
 sample:(qs,n,exclude=[])=>{let a=qs.filter(q=>!exclude.includes(q.id));if(!Number.isInteger(n)||n<1||n>a.length)throw Error('候选题不足，或抽题数量无效');for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a.slice(0,n)},
 stats:qs=>{
   const active=qs.filter(q=>!q.deleted), counts=new Map(), years=new Map();
   let confirmed=0, untagged=0;
   for(const q of active){
     const year=String(q.year??'').trim();
     if(!years.has(year)) years.set(year,{year,total:0,confirmed:0});
     const group=years.get(year);group.total++;
     const tags=[...new Set((q.tags||[]).map(t=>String(t).trim()).filter(Boolean))];
     if(!tags.length) untagged++;
     if(q.verified){
       confirmed++;group.confirmed++;
       tags.forEach(t=>counts.set(t,(counts.get(t)||0)+1));
     }
   }
   return {total:active.length,confirmed,pending:active.length-confirmed,untagged,
     rows:[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'zh-CN')),
     years:[...years.values()].sort((a,b)=>b.year.localeCompare(a.year,'zh-CN',{numeric:true}))};
 },
 snapshot:qs=>JSON.parse(JSON.stringify(qs)),
 validate:q=>{validateDiagrams(q);if(q.score!==undefined&&q.score!==null&&String(q.score).trim()!==''&&(!['string','number'].includes(typeof q.score)||!/^\d+(?:\.\d+)?$/.test(String(q.score).trim())||!Number.isFinite(Number(q.score))||Number(q.score)<=0||Number(q.score)>150))throw Error('本题分值须大于 0 且不超过 150');if(!q.stem?.trim()&&!q.images?.length)throw Error('请填写题干或添加题图');if(q.verified&&!(q.tags||[]).length)throw Error('确认分类前请至少添加一个知识点');return q},
 aiParse:text=>{let s=text.trim().replace(/^```(?:json)?\s*/,'').replace(/```$/,'').trim();let o=JSON.parse(s);if(typeof o!=='object'||!Array.isArray(o.knowledge))throw Error('模型返回格式不完整，请按候选文本人工检查');return o;}
};root.Core=C;if(typeof module!=='undefined')module.exports=C;
})(typeof window==='undefined'?globalThis:window);
