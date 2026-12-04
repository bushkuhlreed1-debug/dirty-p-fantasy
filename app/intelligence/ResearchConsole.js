"use client";
import {useState,useEffect,useRef,useCallback} from "react";
import Link from "next/link";

import {research} from "../../lib/intelligenceResearch";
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
 const [busy,setBusy]=useState(false),[access,setAccess]=useState("checking"),[accessCode,setAccessCode]=useState(""),[error,setError]=useState("");
 useEffect(()=>{let alive=true;fetch("/api/intelligence",{cache:"no-store"}).then(r=>r.json()).then(r=>{if(alive)setAccess(r.authorized?"ready":r.configured?"locked":"unconfigured");}).catch(()=>{if(alive)setAccess("unavailable");});return()=>{alive=false;};},[]);
 async function unlock(e){
  e.preventDefault();setError("");setBusy(true);
  try{const response=await fetch("/api/intelligence",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({accessCode})});const json=await response.json();if(!response.ok)throw new Error(json.error||"Unable to unlock.");setAccess("ready");setAccessCode("");}catch(e){setError(e.message);}finally{setBusy(false);}
 }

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
 async function ask(question){
  question=String(question||"").trim();if(!question||busy)return;setError("");
  if(access!=="ready"){setError("Unlock AI Intelligence first to ask unrestricted questions.");setQ(question);return;}
  setBusy(true);setQ("");
  try{
   const history=answers.slice(-6).flatMap(a=>[{role:"user",content:a.question},{role:"assistant",content:a.aiText||a.result?.body||""}]);
   const response=await fetch("/api/intelligence",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({question,history})});
   const json=await response.json();
   if(response.status===401)setAccess("locked");
   if(!response.ok)throw new Error(json.error||"AI Intelligence is temporarily unavailable.");
   setAnswers(a=>[...a,{question,aiText:json.answer}].slice(-12));
  }catch(e){setError(e.message);setQ(question);}finally{setBusy(false);}
 }
 function runClassic(){if(!q.trim()||busy)return;const result=research(data,stocks,q,answers.at(-1)?.result?.ctx);setAnswers(a=>[...a,{question:q,result}].slice(-12));setQ("");setError("");}
 return <section className="section-block">
 <div className="dp-panel" style={{padding:16,marginBottom:12}}><p className="eyebrow" style={{margin:"0 0 4px"}}>AI RESEARCH ASSISTANT</p><h2 style={{margin:"0 0 6px",fontSize:20}}>Ask anything about Dirty P</h2><p style={{fontSize:13,lineHeight:1.5,margin:"0 0 10px"}}>Ask in your own words. The AI can interpret follow-ups and reason across recorded league seasons, matchups and GOAT rankings.</p>{access==="locked"&&<form onSubmit={unlock} style={{display:"flex",gap:8}}><input aria-label="Private Intelligence access code" type="password" autoComplete="current-password" value={accessCode} onChange={e=>setAccessCode(e.target.value)} placeholder="Private access code" style={{minWidth:0,flex:1,padding:10,borderRadius:8,border:"1px solid var(--dp-line)",fontSize:16}}/><button disabled={!accessCode||busy} type="submit" style={{padding:"8px 12px",borderRadius:8,background:"#276341",color:"white",border:0}}>Unlock</button></form>}{access==="ready"&&<p style={{fontSize:12,color:"#24743e",margin:0}}>AI enabled · private access · league data connected</p>}{access==="unconfigured"&&<p style={{fontSize:12,margin:0}}>AI access is not configured. The classic stats engine remains available.</p>}{access==="checking"&&<p style={{fontSize:12,margin:0}}>Checking access…</p>}{access==="unavailable"&&<p style={{fontSize:12,margin:0}}>AI access could not be checked.</p>}</div>
 <form onSubmit={e=>{e.preventDefault();ask(q);}} className="dp-panel" style={{padding:16}}><label htmlFor="dp-question" style={{fontWeight:700}}>Ask a question</label><div style={{display:"flex",gap:8,marginTop:8}}><input id="dp-question" value={q} onChange={e=>setQ(e.target.value)} placeholder="Compare owners, eras, records..." style={{minWidth:0,flex:1,padding:12,border:"1px solid var(--dp-line)",borderRadius:8,fontSize:16,color:"inherit",background:"var(--dp-white)"}}/><button type="submit" disabled={!q.trim()||busy||access!=="ready"} style={{padding:"10px 14px",borderRadius:8,border:0,background:"#276341",color:"#fff",fontWeight:700}}>{busy?"Thinking…":"Ask AI"}</button></div><p style={{fontSize:12,color:"var(--dp-muted)"}}>Ask naturally or choose a new research suggestion below.</p>{error&&<p role="alert" style={{fontSize:13,color:"#b74848"}}>{error}</p>}{q.trim()&&<button type="button" onClick={runClassic} disabled={busy} style={{fontSize:12,border:0,background:"transparent",color:"inherit",textDecoration:"underline",padding:0}}>Use classic stats engine instead</button>}<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,margin:"10px 0 8px"}}><strong style={{fontSize:13}}>Discover something new</strong><button type="button" onClick={refreshPrompts} style={{border:"1px solid var(--dp-line)",borderRadius:8,padding:"6px 9px",background:"var(--dp-white)",color:"inherit",cursor:"pointer",fontSize:12}}>Shuffle prompts ↻</button></div><div style={{display:"flex",flexWrap:"wrap",gap:7}}>{!prompts.length&&<span style={{fontSize:12,color:"var(--dp-muted)"}}>Finding research questions…</span>}{prompts.map(p=><button type="button" key={p} disabled={busy} onClick={()=>ask(p)} style={{background:"var(--dp-white)",border:"1px solid var(--dp-line)",color:"inherit",padding:"8px 10px",borderRadius:8,textAlign:"left",cursor:"pointer"}}>{p}</button>)}<button type="button" disabled={!prompts.length||busy} onClick={()=>ask(prompts[Math.floor(Math.random()*prompts.length)])} style={{background:"#276341",color:"white",border:0,padding:"8px 12px",borderRadius:8}}>Surprise me</button></div></form>
 {answers.slice().reverse().map(({question,result},i)=><article key={answers.length-i} className="dp-panel" style={{marginTop:14,padding:16}}><p className="eyebrow">{question}</p>{result?<><h2 style={{fontSize:19}}>{result.title}</h2><p style={{fontSize:14,lineHeight:1.6}}>{result.body}</p>{result.rows.length>0&&<div style={{overflowX:"auto"}}><table style={{borderCollapse:"collapse",width:"100%",fontSize:13,whiteSpace:"nowrap"}}><thead><tr>{result.columns.map(c=><th key={c} style={{textAlign:"left",padding:8,borderBottom:"1px solid var(--dp-line)"}}>{c}</th>)}</tr></thead><tbody>{result.rows.map((r,j)=><tr key={j}>{r.map((v,k)=><td key={k} style={{padding:8,borderBottom:"1px solid var(--dp-line)"}}>{v}</td>)}</tr>)}</tbody></table></div>}</>:<div style={{whiteSpace:"pre-wrap",fontSize:14,lineHeight:1.65,overflowWrap:"anywhere"}}>{answers[answers.length-1-i]?.aiText}</div>}</article>)}
 {answers.length>0&&<button type="button" onClick={()=>setAnswers([])} style={{marginTop:12,padding:8}}>Clear research history</button>}
 <p style={{fontSize:12,color:"var(--dp-muted)"}}>AI answers use archived league data and may make mistakes. The classic engine remains available for verified calculations. <Link href="/goat">See official GOAT rankings →</Link></p></section>;
}
