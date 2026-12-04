"use client";
import {useState,useEffect,useRef,useCallback} from "react";
import Link from "next/link";

const aliases={"reedo":"reed","tman":"tyler","plank":"austin","val":"valentin"};
const words=s=>String(s).toLowerCase().replace(/[^a-z0-9 ]/g," ").split(/\s+/).filter(Boolean);
const rate=r=>r.games?(r.wins+r.ties/2)/r.games:0;
const average=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
const signed=n=>(n>0?"+":"")+n.toFixed(1);
function summarize(data,lo,hi,ids){
 const before=data.timeline.filter(s=>s.year<lo).at(-1),end=data.timeline.filter(s=>s.year<=hi).at(-1);
 return data.owners.filter(o=>!ids.length||ids.includes(o.id)).map(o=>{
  const rows=data.rows.filter(r=>r.ownerId===o.id&&r.year>=lo&&r.year<=hi&&r.wins+r.losses+r.ties>0);
  const sum=k=>rows.reduce((a,r)=>a+(r[k]||0),0);
  const wins=sum("wins"),losses=sum("losses"),ties=sum("ties"),games=wins+losses+ties;
  const goat=(end?.rankings.find(r=>r.ownerId===o.id)?.score||0)-(before?.rankings.find(r=>r.ownerId===o.id)?.score||0);
  const playoffs=rows.filter(r=>r.playoffs||r.finals||r.title).length,finals=rows.filter(r=>r.finals||r.title).length;
  return {...o,wins,losses,ties,games,goat,playoffs,finals,titles:rows.filter(r=>r.title).length,seasons:rows.length,ppg:sum("pf")/Math.max(1,games)};
 }).filter(r=>r.seasons);
}
function research(data,stocks,q,context){
 const raw=q.toLowerCase(), tokens=words(q).map(w=>aliases[w]||w);
 let ids=data.owners.filter(o=>{const [first,last]=words(o.name);return tokens.includes(first)||(last&&tokens.includes(last));}).map(o=>o.id);
 if(!ids.length&&/\b(him|his|them|their|that owner|same owner|what about)\b/.test(raw))ids=context?.ids||[];
 const years=[...q.matchAll(/\b20(?:1[4-9]|2[0-9]|3[0-9])\b/g)].map(x=>Number(x[0]));
 const modern=/modern|since 2020/.test(raw),original=/original|early era/.test(raw);
 let lo=2014,hi=data.year;
 if(years.length>=2){lo=Math.min(...years);hi=Math.max(...years);}else if(years.length===1){if(/since|from|after/.test(raw))lo=years[0]+(/after/.test(raw)?1:0);else if(/before|through|until/.test(raw))hi=years[0]-(/before/.test(raw)?1:0);else lo=hi=years[0];}else if(modern)lo=2020;else if(original)hi=2019;else if(/last (?:3|three) seasons/.test(raw))lo=data.year-2;else if(/last (?:5|five) seasons/.test(raw))lo=data.year-4;else if(/\b(what about|same period)\b/.test(raw)&&context){lo=context.lo;hi=context.hi;}
 hi=Math.min(hi,data.year);lo=Math.max(lo,2014);
 const ctx={ids,lo,hi};const range=lo===hi?String(lo):lo+"–"+hi;
 const response=(title,body,columns=[],rows=[])=>({title,body,columns,rows,ctx});
 const selected=summarize(data,lo,hi,ids);
 if(!selected.length)return response("No matching season data","Try an owner or year with archived results.");
 if(/stock|momentum|franchise trends?|\brising\b|\bfalling\b|\bsurging\b/.test(raw)){
  const rows=stocks.filter(s=>ids.length?ids.includes(s.id):s.active).filter(s=>/rising|surging/.test(raw)?s.direction>0:/falling/.test(raw)?s.direction<0:true);
  return response("Franchise trends","Recent win rate compared with up to three preceding played seasons. Scoring and playoff history provide context, not a numerical stock rating.",["Owner","Trend","Why"],rows.map(s=>[s.name,s.status,s.reason]));
 }
 if(/\b(head.to.head|against|rivalry|versus|vs)\b/.test(raw)&&ids.length===2){
  const [a,b]=ids, games=data.games.filter(g=>g.year>=lo&&g.year<=hi&&((g.home===a&&g.away===b)||(g.home===b&&g.away===a)));
  const names=ids.map(id=>data.owners.find(o=>o.id===id).name),w=games.filter(g=>g.winner===a).length,l=games.filter(g=>g.winner===b).length;
  return response(names.join(" vs. "),range+" completed regular-season meetings: "+w+"–"+l+" with "+(games.length-w-l)+" ties.",["Season","Matchup","Score"],games.slice(-20).reverse().map(g=>[g.year,g.week,(g.home===a?g.hs:g.as).toFixed(2)+" – "+(g.home===a?g.as:g.hs).toFixed(2)]));
 }
 if(/turnaround|improv|declin|downfall|era comparison|regress|reversal|comeback|resurgence|collapse/.test(raw)){
  const decline=/declin|downfall|regress|collapse/.test(raw);
  const seasonComplete=data.rows.some(r=>r.year===data.year&&r.title);
  const cutoff=Math.min(hi,seasonComplete?data.year:data.year-1);
  const requestedLength=raw.match(/\b(2|3|4|5|6|7|two|three|four|five|six|seven)[ -](?:year|season)/);
  const lengths=requestedLength?[Number(requestedLength[1])||({two:2,three:3,four:4,five:5,six:6,seven:7})[requestedLength[1]]]:[2,3,4,5,6];
  const results=[];
  for(const o of selected){
   const history=new Map(data.rows.filter(r=>r.ownerId===o.id&&r.year>=lo&&r.year<=cutoff&&r.wins+r.losses+r.ties>0).map(r=>[r.year,r]));
   const window=(start,len)=>{
    const rows=Array.from({length:len},(_,i)=>history.get(start+i));
    if(rows.some(r=>!r))return null;
    const wins=rows.reduce((a,r)=>a+r.wins+r.ties/2,0),games=rows.reduce((a,r)=>a+r.wins+r.losses+r.ties,0);
    if(games<Math.max(16,len*8))return null;
    return {start,end:start+len-1,games,pct:100*wins/games};
   };
   let best=null;
   for(const len of lengths){
    for(let split=lo+len;split+len-1<=cutoff;split++){
     const a=window(split-len,len),b=window(split,len);
     if(!a||!b)continue;
     const change=b.pct-a.pct,score=decline?-change:change;
     if(score<=0)continue;
     if(!best||score>best.score+1e-8||(Math.abs(score-best.score)<1e-8&&len>best.len))best={name:o.name,a,b,change,score,len};
    }
   }
   if(best)results.push(best);
  }
  results.sort((a,b)=>b.score-a.score||b.len-a.len||a.name.localeCompare(b.name));
  return response(decline?"Biggest sustained franchise declines":"Biggest sustained franchise turnarounds","Automatically searches each owner's history for the largest "+(decline?"drop":"increase")+" in regular-season win rate between adjacent, equally long periods of "+(requestedLength?lengths[0]:"2–6")+" completed consecutive seasons. Each side must have at least 16 games and average at least eight games per season. No preset era boundaries or single-season swings; former owners are eligible for their historical results. This measures win-rate change, not GOAT points. "+(seasonComplete?"":"The ongoing season is excluded."),["Owner","Before","After","Win-rate change","Games"],results.map(r=>[r.name,r.a.start+"–"+r.a.end+": "+r.a.pct.toFixed(1)+"%",r.b.start+"–"+r.b.end+": "+r.b.pct.toFixed(1)+"%",signed(r.change)+" pp",r.a.games+" / "+r.b.games]));
 }
 if(/\b(three|3|five|5).{0,15}(year|season).{0,18}(run|stretch|peak)|peak|dynasty/.test(raw)){
  const length=/five|\b5\b/.test(raw)?5:3;const candidates=[];
  for(let y=lo;y+length-1<=Math.min(hi,data.year-1);y++){
   for(const r of summarize(data,y,y+length-1,ids))if(r.seasons===length)candidates.push({...r,start:y,end:y+length-1});
  }
  candidates.sort((a,b)=>b.goat-a.goat||rate(b)-rate(a));const seen=new Set(),rows=candidates.filter(r=>{if(seen.has(r.id))return false;seen.add(r.id);return true;});
  return response("Best "+length+"-season stretches","Ranked by GOAT points earned across consecutive completed seasons; the ongoing season is excluded.",["Owner","Era","GOAT","Win %"],rows.map(r=>[r.name,r.start+"–"+r.end,r.goat,(rate(r)*100).toFixed(1)+"%"]));
 }
 if(/luck|unluck|highest scor.*loss|close games/.test(raw)){
  const perOwner=selected.map(o=>{const games=data.games.filter(g=>g.year>=lo&&g.year<=hi&&(g.home===o.id||g.away===o.id));const weeks=new Map();for(const g of data.games){if(g.year<lo||g.year>hi)continue;const k=g.year+":"+g.week;const m=weeks.get(k)||new Map();m.set(g.home,g.hs);m.set(g.away,g.as);weeks.set(k,m);}
   let expected=0,actual=0,count=0;for(const g of games){const own=g.home===o.id?g.hs:g.as;const m=weeks.get(g.year+":"+g.week);const others=[...m].filter(([id])=>id!==o.id).map(([,s])=>s);if(!others.length)continue;expected+=others.reduce((a,s)=>a+(own>s?1:own===s?.5:0),0)/others.length;actual+=g.winner===o.id?1:g.winner===null?.5:0;count++;}
   return {...o,actual,expected,d:actual-expected,count};}).filter(o=>o.count>0).sort((a,b)=>a.d-b.d);
  return response("Schedule luck · "+range,"Expected wins compare each completed weekly score against all recorded opponents that week; negative values indicate fewer actual wins than all-play expectation. Not a causal measure.",["Owner","Actual","Expected","Difference"],perOwner.map(r=>[r.name,r.actual.toFixed(1),r.expected.toFixed(1),signed(r.d)]));
 }
 if(/drought|last championship|last title|last playoff|last final/.test(raw)){
  const field=/final|championship appearance|title game appearance/.test(raw)?"finals":/playoff|postseason/.test(raw)?"playoffs":"title";
  const label={playoffs:"playoff appearance",finals:"championship appearance",title:"championship title"}[field];
  const active=new Set(stocks.filter(s=>s.active).map(s=>s.id));
  const includeFormer=/former|inactive|retired|all owners|including everyone/.test(raw);
  const seasonComplete=data.rows.some(r=>r.year===data.year&&r.title);
  const achieved=r=>field==="playoffs"?(r.playoffs||r.finals||r.title):field==="finals"?(r.finals||r.title):r.title;
  const played=r=>r.wins+r.losses+r.ties>0;
  const pool=selected.filter(o=>ids.length||includeFormer||(hi===data.year?active.has(o.id):data.rows.some(r=>r.ownerId===o.id&&r.year===hi&&played(r))));
  const rows=pool.map(o=>{
    const history=data.rows.filter(r=>r.ownerId===o.id&&r.year<=hi&&played(r)).sort((a,b)=>a.year-b.year);
    const isActive=hi===data.year?active.has(o.id):history.at(-1)?.year===hi;
    const last=history.filter(achieved).at(-1)?.year??null;
    const seasons=new Set(history.filter(r=>r.year>=lo&&(last===null||r.year>last)&&(r.year<data.year||seasonComplete)).map(r=>r.year)).size;
    return {name:o.name,last,seasons,status:isActive?"Active at cutoff":"Former / ended"};
  }).sort((a,b)=>b.seasons-a.seasons||a.name.localeCompare(b.name));
  return response(label.charAt(0).toUpperCase()+label.slice(1)+" droughts · "+range,"Counts seasons actually played without a "+label+", not calendar years. "+(ids.length||includeFormer?"Former owners' droughts stop at their last played season. ":"Only owners active at the selected cutoff are ranked. ")+"The ongoing season does not add a missed year until the championship is decided; an already recorded achievement resets the drought. Never means no recorded achievement through the cutoff.",["Owner","Last achieved","Missed seasons","Status"],rows.map(r=>[r.name,r.last??"Never",r.seasons,r.status]));
 }
 if(!/best|worst|rank|goat|win|record|champion|title|playoff|final|compare|owner|scor|point|career|era|season|how many|what about/.test(raw)&&!ids.length)return response("Try a supported research question","This first version uses a statistical query engine, not an unrestricted AI model. Try one of the example questions or include an owner, year and metric.");
 const metric=/conversion|pressure|playoff efficiency/.test(raw)?"conversion":/win percentage|win rate|winning percentage|winningest|regular.season/.test(raw)?"rate":/championship|titles/.test(raw)&&!/goat/.test(raw)?"titles":/playoff/.test(raw)&&!/goat/.test(raw)?"playoffs":/scoring|points per game/.test(raw)?"ppg":"goat";
 const value=r=>metric==="conversion"?(r.playoffs?r.finals/r.playoffs:0):metric==="rate"?rate(r):r[metric];
 selected.sort((a,b)=>(/worst|least|lowest/.test(raw)?value(a)-value(b):value(b)-value(a))||b.goat-a.goat);
 const label={goat:"GOAT points",rate:"Win percentage",titles:"Titles",playoffs:"Playoff appearances",ppg:"Points per game (unadjusted)",conversion:"Finals conversion"}[metric];
 return response(label+" · "+range,"Ranked by "+label.toLowerCase()+". GOAT points are earned within the selected years using the existing scoring timeline; current-season figures reflect recorded results.",["Owner","Record","Win %","GOAT","Titles","Playoffs",...(metric==="conversion"?["Finals %"]:metric==="ppg"?["PPG"]:[])],selected.map(r=>[r.name,r.wins+"-"+r.losses+(r.ties?"-"+r.ties:""),(rate(r)*100).toFixed(1)+"%",r.goat,r.titles,r.playoffs,...(metric==="conversion"?[r.playoffs?(100*r.finals/r.playoffs).toFixed(1)+"%":"—"]:metric==="ppg"?[r.ppg.toFixed(2)]:[])]));
}
const PROMPT_KEY="dirty-p-intel-prompts-v1";
function promptPool(data,stocks){
 const pool=new Map();
 const add=(group,q)=>pool.set(q,{group,q});
 const seasons=data.rows.filter(r=>r.wins+r.losses+r.ties>0);
 const years=[...new Set(seasons.map(r=>r.year))].sort((a,b)=>a-b);
 const completeYear=data.rows.some(r=>r.year===data.year&&r.title)?data.year:data.year-1;
 const names=new Map(data.owners.map(o=>[o.id,o.name]));
 add("trajectory","Who had the biggest sustained franchise turnaround?");
 add("trajectory","Which owner experienced the biggest franchise decline?");
 add("peak","Who had the greatest three-year stretch?");
 add("peak","Who had the greatest five-year stretch?");
 add("luck","Who has been the unluckiest owner?");
 add("drought","Who has the longest active playoff drought?");
 add("drought","Who has the longest active championship appearance drought?");
 add("drought","Who has the longest active championship title drought?");
 add("conversion","Which owner has the best playoff conversion rate?");
 add("stock","Which franchises are rising?");
 add("stock","Which franchises are falling?");
 for(const y of years){
  if(y>completeYear)continue;
  const teams=seasons.filter(r=>r.year===y);
  if(teams.length>=2){
   add("luck","Who was the unluckiest owner in "+y+"?");
   add("era","Who had the best winning percentage in "+y+"?");
  }
  if(y+2<=completeYear&&years.includes(y+2)){
   add("era","Who earned the most GOAT points from "+y+" to "+(y+2)+"?");
   add("era","Who had the best win percentage from "+y+" to "+(y+2)+"?");
   add("luck","Who was the unluckiest owner from "+y+" to "+(y+2)+"?");
   add("conversion","Who had the best playoff conversion from "+y+" to "+(y+2)+"?");
  }
 }
 for(const owner of data.owners){
  const rows=seasons.filter(r=>r.ownerId===owner.id&&r.year<=completeYear);
  if(!rows.length)continue;
  const yrs=new Set(rows.map(r=>r.year));
  const streak=len=>[...yrs].some(y=>Array.from({length:len},(_,i)=>yrs.has(y+i)).every(Boolean));
  if(streak(4)){
   add("trajectory","What was "+owner.name+"'s biggest sustained turnaround?");
   add("trajectory","What was "+owner.name+"'s biggest sustained decline?");
  }
  if(streak(3))add("peak","What was "+owner.name+"'s best three-year stretch?");
  if(streak(5))add("peak","What was "+owner.name+"'s best five-year stretch?");
  if(data.games.some(g=>g.home===owner.id||g.away===owner.id))add("luck","How much schedule luck has "+owner.name+" had?");
  if(rows.some(r=>r.playoffs||r.finals||r.title))add("conversion","What is "+owner.name+"'s career playoff conversion rate?");
  if(rows.length>=2)add("drought","What is "+owner.name+"'s championship appearance drought?");
  if(stocks.some(s=>s.id===owner.id))add("stock","What is "+owner.name+"'s current franchise trend?");
 }
 const pairs=new Map();
 for(const g of data.games){
  if(g.home===g.away||!names.has(g.home)||!names.has(g.away))continue;
  const ids=[g.home,g.away].sort((a,b)=>a-b),key=ids.join(":");
  const pair=pairs.get(key)||{ids,count:0,years:new Set()};pair.count++;pair.years.add(g.year);pairs.set(key,pair);
 }
 for(const p of pairs.values()){
  if(p.count<3)continue;
  const [a,b]=p.ids.map(id=>names.get(id));
  add("rivalry",a+" vs "+b+" head to head");
  if(p.years.size>=3)add("compare","Compare "+a+" and "+b+" in career GOAT points");
 }
 return [...pool.values()];
}
function shuffled(values){
 const copy=[...values];
 for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}
 return copy;
}
function selectPrompts(data,stocks,recent=[],count=8){
 const pool=promptPool(data,stocks);
 const ordered=shuffled(pool.filter(p=>!recent.includes(p.q))).concat(shuffled(pool.filter(p=>recent.includes(p.q))));
 const chosen=[],groups=new Set(),checked=new Set();
 const tryAdd=p=>{
  if(checked.has(p.q))return false;
  checked.add(p.q);
  // Only surface questions for which the current statistical engine has actual results.
  if(!research(data,stocks,p.q,null).rows.length)return false;
  chosen.push(p.q);groups.add(p.group);return true;
 };
 for(const p of ordered){
  if(chosen.length>=count)break;
  if(!groups.has(p.group)&&!recent.includes(p.q))tryAdd(p);
 }
 for(const p of ordered){if(chosen.length>=count)break;tryAdd(p);}
 return chosen;
}
export default function ResearchConsole({data,stocks}){
 const [q,setQ]=useState(""),[answers,setAnswers]=useState([]);
 const [prompts,setPrompts]=useState([]);
 const promptMemory=useRef(null),lastRotation=useRef(0);
 const latest=useRef({data,stocks});latest.current={data,stocks};
 const refreshPrompts=useCallback(()=>{
  let recent=promptMemory.current;
  if(!recent){try{const saved=JSON.parse(localStorage.getItem(PROMPT_KEY)||"[]");recent=Array.isArray(saved)?saved:[];}catch{recent=[];}}
  const {data,stocks}=latest.current;
  const next=selectPrompts(data,stocks,recent);
  const history=[...new Set([...next,...recent])].slice(0,64);
  promptMemory.current=history;
  try{localStorage.setItem(PROMPT_KEY,JSON.stringify(history));}catch{}
  lastRotation.current=Date.now();
  setPrompts(next);
 },[]);
 useEffect(()=>{
  if(!lastRotation.current)refreshPrompts();
  const reopen=()=>{if(document.visibilityState==="visible"&&Date.now()-lastRotation.current>300)refreshPrompts();};
  const restore=e=>{if(e.persisted)reopen();};
  document.addEventListener("visibilitychange",reopen);window.addEventListener("pageshow",restore);
  return()=>{document.removeEventListener("visibilitychange",reopen);window.removeEventListener("pageshow",restore);};
 },[refreshPrompts]);
 function ask(question){if(!question.trim())return;const result=research(data,stocks,question,answers.at(-1)?.result.ctx);setAnswers(a=>[...a,{question,result}].slice(-12));setQ("");}
 return <section className="section-block"><form onSubmit={e=>{e.preventDefault();ask(q);}} className="dp-panel" style={{padding:16}}><label htmlFor="dp-question" style={{fontWeight:700}}>Ask a question</label><div style={{display:"flex",gap:8,marginTop:8}}><input id="dp-question" value={q} onChange={e=>setQ(e.target.value)} placeholder="Compare owners, eras, records..." style={{minWidth:0,flex:1,padding:12,border:"1px solid var(--dp-line)",borderRadius:8,fontSize:16,color:"inherit",background:"var(--dp-white)"}}/><button type="submit" disabled={!q.trim()} style={{padding:"10px 14px",borderRadius:8,border:0,background:"#276341",color:"#fff",fontWeight:700}}>Ask</button></div><p style={{fontSize:12,color:"var(--dp-muted)"}}>Statistical research · actual league data · supported question types below</p><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,margin:"10px 0 8px"}}><strong style={{fontSize:13}}>Discover something new</strong><button type="button" onClick={refreshPrompts} style={{border:"1px solid var(--dp-line)",borderRadius:8,padding:"6px 9px",background:"var(--dp-white)",color:"inherit",cursor:"pointer",fontSize:12}}>Shuffle prompts ↻</button></div><div style={{display:"flex",flexWrap:"wrap",gap:7}}>{!prompts.length&&<span style={{fontSize:12,color:"var(--dp-muted)"}}>Finding research questions…</span>}{prompts.map(p=><button type="button" key={p} onClick={()=>ask(p)} style={{background:"var(--dp-white)",border:"1px solid var(--dp-line)",color:"inherit",padding:"8px 10px",borderRadius:8,textAlign:"left",cursor:"pointer"}}>{p}</button>)}<button type="button" disabled={!prompts.length} onClick={()=>ask(prompts[Math.floor(Math.random()*prompts.length)])} style={{background:"#276341",color:"white",border:0,padding:"8px 12px",borderRadius:8}}>Surprise me</button></div></form>
 {answers.slice().reverse().map(({question,result},i)=><article key={answers.length-i} className="dp-panel" style={{marginTop:14,padding:16}}><p className="eyebrow">{question}</p><h2 style={{fontSize:19}}>{result.title}</h2><p style={{fontSize:14,lineHeight:1.6}}>{result.body}</p>{result.rows.length>0&&<div style={{overflowX:"auto"}}><table style={{borderCollapse:"collapse",width:"100%",fontSize:13,whiteSpace:"nowrap"}}><thead><tr>{result.columns.map(c=><th key={c} style={{textAlign:"left",padding:8,borderBottom:"1px solid var(--dp-line)"}}>{c}</th>)}</tr></thead><tbody>{result.rows.map((r,j)=><tr key={j}>{r.map((v,k)=><td key={k} style={{padding:8,borderBottom:"1px solid var(--dp-line)"}}>{v}</td>)}</tr>)}</tbody></table></div>}</article>)}
 {answers.length>0&&<button type="button" onClick={()=>setAnswers([])} style={{marginTop:12,padding:8}}>Clear research history</button>}
 <p style={{fontSize:12,color:"var(--dp-muted)"}}>Questions are matched to supported statistical calculations. Unrestricted AI conversation is not enabled. <Link href="/goat">See official GOAT rankings →</Link></p></section>;
}
